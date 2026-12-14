"use client";
import { useMemo, useState } from "react";
import { text, type Locale } from "@/lib/i18n";
import { minimums } from "@/lib/planning/reference-plan";
import type { RefNode, RefTree } from "@/lib/planning/reference-model";
import { normalizeLocalSearchText } from "@/lib/search/local-text";
import { SearchField } from "@/components/ui/search-field";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";

function summary(n: RefNode, locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { all, optional, children, courses, credits, grade, review } =
    minimums(n);
  const condition = [
    n.check ? t("Additional check", "附加核查") : null,
    n.concentration ? t("Concentration", "专业方向") : null,
    all
      ? t("All subrequirements", "全部子项")
      : optional
        ? t("If needed", "视情况适用")
        : children
          ? t("Choose at least " + children, "至少选 " + children + " 项")
          : null,
    courses
      ? t(
          "Min. " + courses + (courses === 1 ? " course" : " courses"),
          "至少 " + courses + " 门课",
        )
      : null,
    credits
      ? t("Min. " + credits + " credits", "至少 " + credits + " 学分")
      : null,
    grade ? t("Grade ≥ ", "成绩 ≥ ") + grade : null,
    n.priority !== null
      ? t("Audit priority ", "审核优先级 ") + n.priority
      : null,
    review && !n.check ? t("Review conditions", "复核条件") : null,
  ].filter(Boolean);
  return condition.join(" · ");
}

export function ReferenceRules({
  tree,
  locale,
}: {
  tree: RefTree;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [q, search] = useState("");
  const [review, filter] = useState(false);
  const [open, expand] = useState<Set<string>>(() => new Set(["0"]));
  const index = useMemo(() => {
    const byParent = new Map<string | null, RefNode[]>();
    const fields = new Map<string, string>();
    for (const node of tree.nodes) {
      if (!byParent.has(node.parent)) byParent.set(node.parent, []);
      byParent.get(node.parent)!.push(node);
      fields.set(
        node.path,
        normalizeLocalSearchText(
          [
            node.title,
            summary(node, locale),
            ...node.options,
            ...node.unresolved,
            ...node.excluded,
            ...node.rules.map((r) => r.wording),
          ].join(" "),
        ),
      );
    }
    return { byParent, fields };
  }, [tree, locale]);
  const words = normalizeLocalSearchText(q).split(" ").filter(Boolean);
  const filtered = review || words.length > 0;
  const matches = new Set(
    tree.nodes
      .filter(
        (node) =>
          (!review ||
            node.check ||
            minimums(node).review ||
            !!node.unresolved.length) &&
          words.every((word) => index.fields.get(node.path)?.includes(word)),
      )
      .map((n) => n.path),
  );
  const show = new Set(matches);
  for (const n of [...tree.nodes].reverse())
    if (n.parent && show.has(n.path)) show.add(n.parent);
  const total = new Set(tree.nodes.flatMap((n) => n.options)).size;
  const seen = tree.version.observedAt?.slice(0, 10);
  function line(n: RefNode, depth: number): React.ReactNode {
    if (!show.has(n.path)) return null;
    const children = index.byParent.get(n.path) ?? [];
    const visible = children.filter((c) => show.has(c.path));
    const details = n.rules.filter((r) => r.wording && r.kind !== "anyxof");
    const notes = tree.examples.filter((x) => x.path === n.path);
    const isOpen = open.has(n.path) || (filtered && !!visible.length);
    const label = summary(n, locale);
    const leaf =
      n.options.length === 1 &&
      n.title === n.options[0] &&
      !details.length &&
      !n.unresolved.length &&
      !n.excluded.length &&
      !children.length;
    const heading = (
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="text-control font-medium wrap-anywhere">
          {n.path === "0" ? t("Full requirement tree", "完整规则树") : n.title}
        </span>
        {label && (
          <span className="text-meta font-normal wrap-anywhere text-muted-foreground">
            {label}
          </span>
        )}
      </span>
    );
    return (
      <li key={n.path} className="min-w-0">
        {leaf ? (
          <div className="flex min-h-10 items-center gap-2 py-1.5 ps-4 pe-3">
            <Iconify
              iconify="lucide:book-open"
              className="shrink-0 text-muted-foreground"
              size={15}
            />
            {heading}
          </div>
        ) : (
          <button
            type="button"
            disabled={filtered && !!visible.length}
            aria-expanded={isOpen}
            onClick={() =>
              expand((prev) => {
                const next = new Set(prev);
                if (isOpen) next.delete(n.path);
                else next.add(n.path);
                return next;
              })
            }
            className="group flex min-h-12 w-full min-w-0 items-center gap-2 px-3 py-2 text-start hover:bg-[var(--subtle-surface)] aria-expanded:bg-[#f3f7f4]"
          >
            <Iconify
              iconify="lucide:chevron-right"
              className="shrink-0 text-muted-foreground group-aria-expanded:rotate-90"
              size={16}
            />
            {heading}
            {!!visible.length && (
              <span className="shrink-0 text-meta text-muted-foreground tabular-nums">
                {visible.length}
              </span>
            )}
          </button>
        )}
        {!leaf && isOpen && (
          <>
            {(!!details.length ||
              !!n.options.length ||
              !!n.unresolved.length ||
              !!n.excluded.length ||
              !!notes.length) && (
              <div className="grid min-w-0 gap-2 py-3 ps-5 pe-3 text-control @min-[640px]/ref:ps-9">
                {!!n.options.length && (
                  <div className="flex flex-wrap gap-1.5">
                    {n.options.map((code) => (
                      <span
                        key={code}
                        className="rounded border border-[#c8dcd1] bg-[#f2f8f4] px-2 py-0.5 text-meta font-medium text-[#235b4e]"
                      >
                        {code}
                      </span>
                    ))}
                  </div>
                )}
                {!!n.unresolved.length && (
                  <p className="m-0 text-meta wrap-anywhere text-amber-800">
                    {t("Needs confirmation", "待确认")} ·{" "}
                    {n.unresolved.join(", ")}
                  </p>
                )}
                {!!n.excluded.length && (
                  <p className="m-0 text-meta wrap-anywhere text-muted-foreground">
                    {t("Restricted or excluded", "受限或排除")} ·{" "}
                    {n.excluded.join(", ")}
                  </p>
                )}
                {!!notes.length && (
                  <div className="border-l-2 border-primary/30 ps-3">
                    <strong>
                      {t(
                        "Illustrations only. The school confirms eligibility.",
                        "课程举例，能否计入须经学校确认。",
                      )}
                    </strong>
                    {notes.map((note) => (
                      <p
                        key={note.code}
                        className="my-1.5 text-meta wrap-anywhere"
                      >
                        {note.url ? (
                          <a
                            href={note.url}
                            className="font-medium text-primary underline"
                            target="_blank"
                            rel="noreferrer"
                          >
                            {note.code}
                          </a>
                        ) : (
                          note.code
                        )}{" "}
                        · {note.title} {locale === "zh" && note.description}
                      </p>
                    ))}
                  </div>
                )}
                {!!details.length && (
                  <details
                    className="min-w-0 text-meta text-muted-foreground"
                    open={!!words.length && matches.has(n.path)}
                  >
                    <summary className="w-fit cursor-pointer py-1.5 font-medium text-foreground">
                      {t("Original BDP conditions", "BDP 条件原文")} ·{" "}
                      {details.length}
                    </summary>
                    <ol className="my-1 grid max-h-80 list-decimal gap-2 overflow-auto pl-5 leading-relaxed">
                      {details.map((r) => (
                        <li
                          key={r.no}
                          className="wrap-anywhere whitespace-pre-line"
                        >
                          {r.wording}
                          {(r.variable ||
                            r.manual ||
                            r.review !== "observed") && (
                            <strong className="block font-medium text-amber-800">
                              {t("Check with an advisor", "请与学业顾问确认")}
                            </strong>
                          )}
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
              </div>
            )}
            {!!visible.length && (
              <ul
                className={
                  depth < 4
                    ? "m-0 ms-2 grid list-none divide-y divide-border border-l border-border ps-0 @min-[640px]/ref:ms-5"
                    : "m-0 grid list-none divide-y divide-border border-l border-border ps-0"
                }
              >
                {visible.map((c) => line(c, depth + 1))}
              </ul>
            )}
          </>
        )}
      </li>
    );
  }
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <SearchField
          className="h-11 min-w-0 flex-[1_1_16rem] text-control"
          appearance="field"
          aria-label={t("Search rules and courses", "搜索规则与课程")}
          placeholder={t(
            "Course number, group or condition",
            "输入课号、分组或条件",
          )}
          value={q}
          onValueChange={search}
        />
        <label className="flex min-h-10 items-center gap-2 text-control">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={review}
            onChange={(e) => filter(e.target.checked)}
          />
          {t("Checks and restrictions", "仅看核查与限制")}
        </label>
        {filtered ? (
          <Button
            variant="link"
            onClick={() => {
              search("");
              filter(false);
            }}
          >
            {t("Clear", "清除")}
          </Button>
        ) : (
          <Button
            variant="outline"
            onClick={() =>
              expand(
                new Set(open.size > 1 ? ["0"] : tree.nodes.map((n) => n.path)),
              )
            }
          >
            {open.size > 1
              ? t("Collapse groups", "收起分组")
              : t("Expand groups", "展开分组")}
          </Button>
        )}
      </div>
      <p className="m-0 text-meta text-muted-foreground" role="status">
        {filtered
          ? t(matches.size + " matches", "匹配 " + matches.size + " 项")
          : t(
              total + " distinct course options",
              total + " 门明确列出的可选课程",
            )}
        {seen && " · " + t("Observed ", "采集于 ") + seen}
        {!!tree.omitted &&
          " · " +
            t(
              tree.omitted + " conditional entries hidden",
              tree.omitted + " 个条件显示项已隐藏",
            )}
      </p>
      {matches.size > 0 && (
        <ul className="m-0 min-w-0 list-none overflow-hidden rounded-lg border border-border bg-card p-0">
          {index.byParent.get(null)?.map((n) => line(n, 0))}
        </ul>
      )}
      <p className="m-0 text-meta text-muted-foreground">
        {t(
          "This view describes program rules. It contains no personal course completions.",
          "此处显示项目通用规则，不包含个人修课结果。",
        )}
      </p>
    </div>
  );
}
