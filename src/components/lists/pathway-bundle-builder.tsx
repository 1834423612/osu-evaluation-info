"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { text, type Locale } from "@/lib/i18n";
import { bundleCourse, resolveBundle } from "@/lib/lists/pathway-bundles";
import { selectionKey } from "@/lib/lists/pathway-schedule";
import type {
  BundleCatalog,
  SubstitutionResult,
} from "@/lib/lists/substitution-types";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { SearchField } from "@/components/ui/search-field";
import {
  SheetClose,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { SubjectMark } from "@/components/planning/semester-visuals";
import { shortTerm } from "./pathway-option";
import { useBundleCatalog } from "./use-bundle-catalog";

type Props = {
  slot: SubstitutionResult;
  locale: Locale;
  occupied: Set<string>;
  initial: string[];
  back: () => void;
  choose: (original: string, key: string) => void;
};

export function BundleBuilder(props: Props) {
  const { slot, locale, back } = props;
  const directory = useBundleCatalog(slot.release);
  const t = (en: string, zh: string) => text(locale, en, zh);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <>
      <SheetHeader className="gap-0 pt-1 pb-2 max-[600px]:pt-0">
        <button
          ref={ref}
          type="button"
          className="inline-flex min-h-10 w-fit items-center gap-1 text-meta font-medium text-muted-foreground hover:text-primary"
          onClick={back}
        >
          <Iconify iconify="lucide:arrow-left" size={16} />
          {t("All alternatives", "全部备选课")}
        </button>
        <SheetTitle className="text-section-title">
          {t("Build a bundle", "自选拼好课")}
        </SheetTitle>
        <SheetDescription>
          {slot.course} · {slot.requiredCredits}{" "}
          {t("cr target · Pick 2 or 3 courses", "学分目标 · 任选 2 或 3 门")}
        </SheetDescription>
      </SheetHeader>
      {directory.catalog ? (
        <Picker {...props} catalog={directory.catalog} />
      ) : (
        <div
          className="flex items-center gap-2 px-4 py-8 text-control"
          role="status"
        >
          {directory.failed ? (
            <>
              {t("Couldn’t load the course directory.", "课程目录加载失败。")}
              <Button variant="outline" onClick={directory.retry}>
                {t("Retry", "重试")}
              </Button>
            </>
          ) : (
            t("Loading courses…", "正在加载课程…")
          )}
        </div>
      )}
    </>
  );
}

function Picker({
  slot,
  locale,
  occupied,
  initial,
  choose,
  catalog,
}: Props & { catalog: BundleCatalog }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [codes, setCodes] = useState(initial);
  const [query, search] = useState("");
  const [limit, more] = useState(18);
  const [pattern, setPattern] = useState<number[]>([]);
  const [rated, sortRated] = useState(false);
  const summary = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const candidates = useMemo(() => {
    const matches = new Set([
      ...slot.options.flatMap((o) => o.codes),
      ...slot.bundle!.pools.flatMap((p) => p.codes),
    ]);
    return Object.keys(catalog.courses)
      .flatMap((code) => {
        if (occupied.has(code) || code === slot.course) return [];
        const row = bundleCourse(catalog, slot, code);
        if (!row) return [];
        const score =
          (row.campus === slot.campus ? 16 : 0) +
          (row.observed === slot.term ? 8 : 0) +
          (matches.has(code) ? 4 : 0) +
          (row.observed.at(-1) === slot.term.at(-1) ? 2 : 0) +
          (row.credits < slot.requiredCredits ? 1 : 0);
        const peer =
          row.campus === "COL" ? catalog.metrics[code]?.peer : undefined;
        return [
          {
            code,
            row,
            score,
            peer,
            key: (code + " " + row.title).toLowerCase().replaceAll(/\s+/g, ""),
          },
        ];
      })
      .sort((a, b) => b.score - a.score || a.code.localeCompare(b.code));
  }, [catalog, slot, occupied]);
  const byCode = new Map(candidates.map((r) => [r.code, r]));
  function reference(
    row: (typeof candidates)[number]["row"],
    peer: (typeof candidates)[number]["peer"],
  ) {
    return [
      row.campus,
      shortTerm(row.observed, locale),
      ...(row.observed !== slot.term || row.campus !== slot.campus
        ? [t("reference", "参考")]
        : []),
      ...(peer ? ["RMP " + peer.difficulty + "/5 (" + peer.reports + ")"] : []),
    ].join(" · ");
  }
  const selected = codes.flatMap((code) => byCode.get(code) ?? []);
  const credits = selected.map((r) => r.row.credits);
  const total = credits.reduce((n, c) => n + c, 0);
  const delta = total - slot.requiredCredits;
  const choice = resolveBundle(catalog, slot, codes, occupied)?.choice;
  const remaining = [...pattern];
  for (const n of credits) {
    const i = remaining.indexOf(n);
    if (i >= 0) remaining.splice(i, 1);
  }
  const next = remaining[0];
  const needle = query.toLowerCase().replaceAll(/\s+/g, "");
  const shown = candidates.filter(
    ({ code, row, peer, key }) =>
      !codes.includes(code) &&
      (!row.eq || !selected.some((x) => x.row.eq === row.eq)) &&
      (!next || row.credits === next) &&
      (!rated || peer) &&
      key.includes(needle),
  );
  if (rated) shown.sort((a, b) => a.peer!.difficulty - b.peer!.difficulty);
  function resetList() {
    more(18);
    if (list.current) list.current.scrollTop = 0;
  }
  function update(next: string[]) {
    setCodes(next);
    search("");
    resetList();
    summary.current?.focus({ preventScroll: true });
  }
  const ready = !!choice;
  const status = choice?.planningOnly
    ? t("Planning only", "仅规划")
    : choice?.status === "official"
      ? t("Listed option", "规则允许")
      : t("Verify eligibility", "待核实");
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
        <div className="px-4 pb-2">
          <div
            ref={summary}
            tabIndex={-1}
            aria-live="polite"
            className="rounded-xl bg-violet-50 px-3 py-2 text-[#49387a] outline-none"
          >
            <div
              className="flex flex-wrap items-center justify-between gap-x-2 text-control font-semibold tabular-nums"
              data-bundle-total={total}
            >
              <span>
                {credits.length > 1 ? credits.join(" + ") + " = " : ""}
                {total} {t("cr", "学分")}
              </span>
              <span className="text-meta">
                {delta > 0
                  ? t("+" + delta + " extra", "超出 " + delta + " 学分")
                  : delta < 0
                    ? t(-delta + " cr to go", "还差 " + -delta + " 学分")
                    : t("Exact total", "学分相符")}
              </span>
            </div>
            {!!codes.length && (
              <div className="mt-1 flex flex-wrap gap-1.5">
                {selected.map(({ code }) => (
                  <button
                    key={code}
                    type="button"
                    aria-label={t("Remove " + code, "移除 " + code)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-white px-2 text-meta font-semibold hover:text-primary"
                    onClick={() => update(codes.filter((c) => c !== code))}
                  >
                    {code}
                    <Iconify iconify="lucide:x" size={14} />
                  </button>
                ))}
              </div>
            )}
          </div>
          {slot.requiredCredits === 4 && (
            <div
              className="mt-2 flex flex-wrap gap-1"
              role="group"
              aria-label={t("Credit pattern", "学分组合")}
            >
              {[[], [2, 2], [3, 2]].map((p) => (
                <button
                  key={p.join()}
                  type="button"
                  className="min-h-9 rounded-lg px-3 text-meta font-semibold text-slate-700 tabular-nums hover:bg-slate-100 aria-pressed:bg-[#584193] aria-pressed:text-white"
                  aria-pressed={pattern.join() === p.join()}
                  onClick={() => {
                    if (p.length) {
                      const open = [...p];
                      setCodes(
                        selected
                          .filter(({ row }) => {
                            const i = open.indexOf(row.credits);
                            if (i < 0) return false;
                            open.splice(i, 1);
                            return true;
                          })
                          .map((s) => s.code),
                      );
                    }
                    setPattern(p);
                    search("");
                    resetList();
                  }}
                >
                  {p.length ? p.join(" + ") : t("Custom", "自由组合")}
                </button>
              ))}
            </div>
          )}
        </div>
        {codes.length < (pattern.length || 3) ? (
          <>
            <div className="px-4">
              <SearchField
                appearance="field"
                value={query}
                onValueChange={(q) => {
                  search(q);
                  resetList();
                }}
                placeholder={t("Course code or title", "搜索课号或名称")}
                aria-label={t("Find a course to add", "搜索要加入的课程")}
              />
              <div className="flex flex-wrap items-center justify-between gap-x-2 text-meta text-muted-foreground">
                <span role="status">
                  {next
                    ? t("Pick " + next + " cr", "选 " + next + " 学分课") +
                      " · "
                    : ""}
                  {shown.length} {t("courses", "门课")}
                </span>
                <button
                  type="button"
                  className="inline-flex min-h-10 items-center gap-1 font-medium hover:text-primary aria-pressed:text-primary aria-pressed:underline"
                  aria-pressed={rated}
                  title={t(
                    "Show rated courses, lowest reported difficulty first",
                    "只看有 RMP 评价的课，难度由低到高",
                  )}
                  onClick={() => {
                    sortRated(!rated);
                    resetList();
                  }}
                >
                  {t("RMP difficulty", "RMP 难度")}
                  <Iconify size={14} iconify="lucide:arrow-up" />
                </button>
              </div>
            </div>
            <div
              ref={list}
              className="min-h-32 flex-1 divide-y divide-border overflow-y-auto overscroll-contain border-t border-border"
            >
              {shown.slice(0, limit).map(({ code, row, peer }) => (
                <button
                  type="button"
                  key={code}
                  data-bundle-course={code}
                  className="flex w-full items-center gap-2.5 px-4 py-3 text-left hover:bg-violet-50 focus-visible:-outline-offset-2"
                  onClick={() => update([...codes, code])}
                >
                  <SubjectMark subject={code.split(" ")[0]} size={32} />
                  <span className="grid min-w-0 flex-1 gap-0.5 text-meta wrap-anywhere">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-1.5">
                      <strong className="text-control">{code}</strong>
                      <span className="font-semibold text-[#584193] tabular-nums">
                        {row.credits} {t("cr", "学分")}
                      </span>
                    </span>
                    <span className="text-slate-700">{row.title}</span>
                    <span className="text-muted-foreground">
                      {reference(row, peer)}
                    </span>
                  </span>
                  <Iconify
                    iconify="lucide:plus"
                    size={19}
                    className="shrink-0 text-[#584193]"
                  />
                </button>
              ))}
              {!shown.length && (
                <div className="grid justify-items-center gap-2 px-4 py-4 text-center text-meta">
                  {t(
                    "No matches with these filters.",
                    "当前条件下没有匹配的课程。",
                  )}
                  <Button
                    variant="outline"
                    onClick={() => {
                      search("");
                      setPattern([]);
                      sortRated(false);
                      resetList();
                    }}
                  >
                    {t("Clear filters", "清空筛选")}
                  </Button>
                </div>
              )}
              {shown.length > limit && (
                <Button
                  variant="ghost"
                  className="min-h-11 w-full"
                  onClick={() => more(limit + 30)}
                >
                  {t("Show more", "显示更多")}
                </Button>
              )}
            </div>
          </>
        ) : (
          <div className="divide-y divide-border px-4">
            {selected.map(({ code, row, peer }) => (
              <div className="grid gap-1 py-3 text-meta" key={code}>
                <span className="flex justify-between gap-2">
                  <strong>{code}</strong>
                  {row.credits} {t("cr", "学分")}
                </span>
                {row.title}
                <span className="text-muted-foreground">
                  {reference(row, peer)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="grid shrink-0 gap-2 border-t border-border bg-white px-4 py-3">
        <p className="text-meta text-pretty text-slate-700" role="status">
          {choice ? (
            <>
              <strong
                className={
                  choice.status === "official"
                    ? "text-teal-800"
                    : "text-amber-900"
                }
              >
                {status} ·{" "}
              </strong>
              {t(choice.reason, choice.reasonZh)}
              {choice.minimumGrade &&
                t(" Minimum grade ", " 最低成绩 ") + choice.minimumGrade}
            </>
          ) : codes.length === 3 ? (
            t(
              "Remove a course to try a different combination.",
              "移除一门课，再试其他组合。",
            )
          ) : (
            t(
              "Credits affect your workload. Your college decides what counts toward graduation.",
              "学分计入课单负荷，毕业认定以学院审核为准。",
            )
          )}
        </p>
        <SheetClose asChild>
          <Button
            className="min-h-11 w-full"
            disabled={!ready}
            onClick={() => {
              if (choice) choose(slot.course, selectionKey(choice.codes));
            }}
          >
            {t("Apply bundle", "应用组合")}
          </Button>
        </SheetClose>
      </div>
    </>
  );
}
