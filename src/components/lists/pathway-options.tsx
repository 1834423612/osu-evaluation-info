"use client";
import { useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import {
  Sheet,
  SheetTrigger,
  SheetHeader,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetClose,
} from "@/components/ui/sheet";
import { SearchField } from "@/components/ui/search-field";
import { SubjectMark } from "@/components/planning/semester-visuals";
import { text, type Locale } from "@/lib/i18n";
import {
  bestOffering,
  selectionKey,
  surveyPair,
  type Variant,
  type Pathway,
  type PathwayItem,
  type PathwayTerm,
} from "@/lib/lists/pathway-schedule";
import { shortTerm } from "./pathway-option";
import { BundleBuilder } from "./pathway-bundle-builder";

type Props = {
  data: Pathway;
  variant: Variant;
  period: string;
  item: PathwayItem;
  terms: PathwayTerm[];
  locale: Locale;
  choose: (a: string, b: string) => void;
};
export function Alternatives(props: Props) {
  const { locale, data, item, period, terms, choose } = props;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { original, options } = item;
  const pool = data.substitutions?.results[original];
  const [query, search] = useState("");
  const [mode, filter] = useState("all");
  const [limit, more] = useState(20);
  const [open, setOpen] = useState(false);
  const [building, setBuilding] = useState(false);
  const builder = useRef<HTMLButtonElement>(null);
  const canBuild =
    !!pool?.bundle && !!data.release && pool.release === data.release;
  const candidates = pool?.options ?? [];
  const count = new Set([
    ...options,
    ...candidates.map((o) => selectionKey(o.codes)),
  ]).size;
  if ((!count && !canBuild) || item.transfer || item.secondary) return null;
  const hasBundles = candidates.some((o) => o.codes.length > 1);
  const hasOfficial = candidates.some((o) => o.status === "official");
  const survey = item.survey;
  const direct =
    !survey &&
    count === 1 &&
    hasOfficial &&
    !hasBundles &&
    item.code === original
      ? candidates[0]
      : undefined;
  const label = t("Alternatives for " + original, original + " 的备选课");
  const choices = () => {
    const all = terms.flatMap((t) => t.items);
    const pair = surveyPair(data, props.variant).filter((c) => c !== original);
    const active = selectionKey(
      all.filter((i) => i.original === original).map((i) => i.code),
    );
    const occupied = new Set(
      all
        .filter((i) => i.original !== original && !pair.includes(i.code))
        .map((i) => i.code),
    );
    if (building && canBuild && pool) {
      const assigned = props.variant.schedule ?? {
        ...data.base,
        ...props.variant.changes,
      };
      const initial = all
        .filter((i) => i.group === original)
        .map((i) => i.code);
      return (
        <BundleBuilder
          slot={pool}
          locale={locale}
          initial={initial}
          occupied={new Set([...occupied, ...Object.keys(assigned)])}
          choose={choose}
          back={() => {
            setBuilding(false);
            requestAnimationFrame(() => builder.current?.focus());
          }}
        />
      );
    }
    const rows = new Map(candidates.map((o) => [selectionKey(o.codes), o]));
    const keys = [...new Set([original, ...options, ...rows.keys()])];
    const needle = query.toLowerCase().replaceAll(/\s+/g, "");
    const current = bestOffering(data.catalog[original], period);
    const shown = keys.flatMap((key) => {
      const option = rows.get(key);
      const codes =
        option?.codes ?? (key === original ? [key, ...pair] : [key]);
      const records = codes.map((code, i) => {
        const matched = option?.referenceTerms[i] ?? period;
        const course = bestOffering(
          option ? pool?.catalog[code] : data.catalog[code],
          matched,
        );
        return {
          code,
          course,
          campus: option?.referenceCampuses[i] ?? data.meta.campus,
        };
      });
      if (
        needle &&
        !records.some(({ code, course }) =>
          (code + " " + course?.title)
            .toLowerCase()
            .replaceAll(/\s+/g, "")
            .includes(needle),
        )
      )
        return [];
      if (
        (mode === "bundle" && codes.length < 2) ||
        (mode === "official" && option?.status !== "official") ||
        (mode === "observed" && !option?.observed)
      )
        return [];
      return [
        { key, records, option, disabled: codes.some((c) => occupied.has(c)) },
      ];
    });
    const filters = [
      ["all", t("All", "全部")],
      ...(hasBundles ? [["bundle", t("Bundles", "拼好课")]] : []),
      ...(hasOfficial ? [["official", t("Listed options", "规则允许")]] : []),
      ...(candidates.some((o) => o.observed)
        ? [["observed", t("This term", "当期开课")]]
        : []),
    ];
    return (
      <>
        <SheetHeader className="gap-1 pb-2 max-[600px]:pt-0">
          <SheetTitle className="text-section-title">{label}</SheetTitle>
          <SheetDescription className="text-pretty">
            {survey
              ? t(
                  "Pick a Survey for this plan. Check college and student restrictions.",
                  "选择一门 Survey 即可填入规划，选课前核对学院和身份限制。",
                )
              : data.authorPlan && pool
                ? t(
                    "Planning suggestions from the linked sample. Check credits, prerequisites and eligibility with your college.",
                    "备选来自绑定的专业参考版，仅用于规划。请向学院核实学分、先修和适用条件。",
                  )
                : hasBundles && canBuild
                  ? t(
                      "Use a listed bundle or build your own. Verify degree requirements.",
                      "可用下方组合或自选拼课，毕业认定须核实。",
                    )
                  : data.authorPlan
                    ? t(
                        "Author suggestions. Verify with your college.",
                        "作者提供的备选，请向学院核实。",
                      )
                    : t(
                        "Check eligibility, prerequisites and restrictions.",
                        "课号可替换，选课前请核对先修和限制。",
                      )}
          </SheetDescription>
          {canBuild && pool && (
            <button
              ref={builder}
              type="button"
              className="mt-1 inline-flex min-h-11 w-full flex-wrap items-center gap-x-2 rounded-xl bg-violet-50 px-3 py-2 text-left text-control font-semibold text-[#584193] hover:bg-violet-100"
              onClick={() => setBuilding(true)}
            >
              <Iconify iconify="lucide:layers" size={17} />
              {t("Build a bundle", "自选拼好课")}
              <span className="ml-auto text-meta font-medium tabular-nums">
                {pool.requiredCredits === 4
                  ? "2 + 2 · 3 + 2"
                  : t("2–3 courses", "2–3 门")}
              </span>
              <Iconify iconify="lucide:chevron-right" size={16} />
            </button>
          )}
          {count > 6 && (
            <SearchField
              appearance="field"
              className="mt-1"
              value={query}
              onValueChange={(s) => {
                search(s);
                more(20);
              }}
              placeholder={t("Code or course title", "搜索课号或名称")}
              aria-label={t("Find an alternative", "搜索备选课")}
            />
          )}
          {filters.length > 1 && (
            <div
              className="mt-1 flex flex-wrap gap-x-3"
              role="group"
              aria-label={t("Filter choices", "筛选方案")}
            >
              {filters.map(([id, name]) => (
                <button
                  key={id}
                  type="button"
                  className="min-h-9 border-b-2 border-transparent px-1 text-meta font-medium text-muted-foreground hover:text-primary aria-pressed:border-primary aria-pressed:text-primary"
                  aria-pressed={id === mode}
                  onClick={() => {
                    filter(id);
                    more(20);
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
        </SheetHeader>
        <div className="min-h-0 space-y-2 overflow-y-auto overscroll-contain px-4 pt-1 pb-6">
          {!shown.length && (
            <p role="status" className="py-6 text-center text-muted-foreground">
              {t("No matches. Try another filter.", "没有匹配，试试其他筛选。")}
            </p>
          )}
          {shown.slice(0, limit).map(({ key, option, records, disabled }) => {
            const picked = key === active;
            const hours =
              option?.credits ??
              records.reduce((n, r) => n + (r.course?.credits ?? 0), 0);
            const delta =
              hours -
              (survey && pool
                ? pool.requiredCredits
                : (current?.credits ?? hours));
            return (
              <SheetClose key={key} asChild>
                <button
                  type="button"
                  aria-pressed={picked}
                  disabled={disabled}
                  data-option-size={records.length}
                  data-option-kind={option?.status}
                  onClick={() => choose(original, key)}
                  className="grid w-full min-w-0 gap-2 rounded-xl border border-border bg-white px-3 py-3 text-left text-meta transition-colors hover:border-primary disabled:opacity-55 aria-pressed:border-teal-700 aria-pressed:bg-teal-50"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <strong
                      className={
                        option?.status === "planning"
                          ? "text-amber-900"
                          : "text-teal-800"
                      }
                    >
                      {key === original
                        ? t("Original", "原方案")
                        : records.length > 1
                          ? option?.status === "official"
                            ? t("Listed bundle", "拼好课 · 规则允许")
                            : t("Bundle", "拼好课")
                          : option?.status === "official"
                            ? t("Listed alternative", "规则允许")
                            : survey
                              ? "Survey"
                              : t("Alternative", "备选课")}
                    </strong>
                    {option?.status === "planning" && (
                      <span className="text-amber-900">
                        {option.planningOnly
                          ? t("Planning only", "仅规划")
                          : t("Check eligibility", "待核实")}
                      </span>
                    )}
                    {option?.minimumGrade && (
                      <span>
                        {t("Min.", "最低")} {option.minimumGrade}
                      </span>
                    )}
                    <span className="ml-auto font-semibold tabular-nums">
                      {hours} {t("cr", "学分")}
                      {!!delta && " (" + (delta > 0 ? "+" : "") + delta + ")"}
                    </span>
                    {picked && (
                      <Iconify
                        iconify="lucide:circle-check"
                        className="text-teal-800"
                      />
                    )}
                  </span>
                  {records.map(({ course, code, campus }) => (
                    <span key={code} className="flex min-w-0 items-start gap-2">
                      <SubjectMark subject={code.split(" ")[0]} size={30} />
                      <span className="grid min-w-0 flex-1 gap-0.5 wrap-anywhere">
                        <b className="text-control">{code}</b>
                        <span className="text-slate-700">{course?.title}</span>
                        <span className="text-meta text-muted-foreground">
                          {course?.observed
                            ? campus +
                              " · " +
                              shortTerm(course.observed, locale)
                            : t("Check availability", "班次待查")}
                          {course?.observed &&
                            course.observed !== period &&
                            t(" · prior record", " · 参考记录")}
                        </span>
                      </span>
                      {records.length > 1 && (
                        <span className="font-medium tabular-nums">
                          {course?.credits} {t("cr", "学分")}
                        </span>
                      )}
                    </span>
                  ))}
                  {disabled ? (
                    <span>{t("Already scheduled", "已在课单中")}</span>
                  ) : (
                    option && (
                      <span className="text-pretty text-muted-foreground">
                        {t(option.reason, option.reasonZh)}
                      </span>
                    )
                  )}
                </button>
              </SheetClose>
            );
          })}
          {shown.length > limit && (
            <button
              className="min-h-11 w-full text-control font-medium text-primary"
              onClick={() => more(limit + 30)}
            >
              {t("Show more", "显示更多")} · {shown.length - limit}
            </button>
          )}
          {pool?.sources.map((s) => (
            <a
              className="flex min-h-9 items-center gap-1 text-meta text-primary underline"
              key={s.url}
              href={s.url}
              target="_blank"
              rel="noreferrer"
            >
              {s.title}
              <Iconify size={14} iconify="lucide:external-link" />
            </a>
          ))}
        </div>
      </>
    );
  };
  return (
    <Sheet
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) {
          setBuilding(false);
          search("");
          filter("all");
          more(20);
        }
      }}
    >
      <SheetTrigger asChild>
        <button
          type="button"
          className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-1 text-meta font-semibold text-[#584193] hover:bg-violet-50"
          aria-label={label}
        >
          <Iconify iconify="lucide:arrow-left-right" size={15} />
          {direct ? (
            <span>
              {t("Or ", "可换 ")}
              {direct.codes[0]}
              {direct.minimumGrade && (
                <span className="ml-1.5 text-slate-600">
                  {t("Min. ", "最低 ")}
                  {direct.minimumGrade}
                </span>
              )}
            </span>
          ) : survey ? (
            t("Change Survey", "换 Survey")
          ) : hasBundles || canBuild ? (
            t("Swap or bundle", "换课 / 拼好课")
          ) : hasOfficial ? (
            t("Alternatives", "可替换")
          ) : (
            t("Swap", "备选")
          )}{" "}
          {!direct && count > 0 && (
            <span className="rounded-md bg-violet-50 px-1.5 tabular-nums">
              {count}
            </span>
          )}
        </button>
      </SheetTrigger>
      <SheetContent className="w-full max-w-lg gap-0 bg-white">
        {open && choices()}
      </SheetContent>
    </Sheet>
  );
}
