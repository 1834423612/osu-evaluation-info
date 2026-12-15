"use client";
import { useMemo, useState } from "react";
import { text, type Locale } from "@/lib/i18n";
import { minimums } from "@/lib/planning/reference-plan";
import type { RefNode, RefTree } from "@/lib/planning/reference-model";
import { normalizeLocalSearchText } from "@/lib/search/local-text";
import {
  branchTitle,
  OutlineBranch,
  OutlineEvidence,
  OutlineSearch,
  RequirementOutline,
} from "./requirement-outline";
import { Button } from "@/components/ui/button";

function summary(n: RefNode, locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const {
    all,
    optional,
    children,
    courses,
    credits,
    grade,
    review,
    exactChildren,
    exactCourses,
    exactCredits,
  } = minimums(n);
  const condition = [
    n.check ? t("Additional check", "附加核查") : null,
    n.concentration ? t("Concentration", "专业方向") : null,
    all
      ? t("All subrequirements", "全部子项")
      : optional
        ? t("If needed", "视情况适用")
        : children
          ? exactChildren
            ? t("Choose exactly " + children, "恰好选 " + children + " 项")
            : t("Choose at least " + children, "至少选 " + children + " 项")
          : null,
    courses
      ? t(
          (exactCourses ? "Exactly " : "Min. ") +
            courses +
            (courses === 1 ? " course" : " courses"),
          (exactCourses ? "恰好 " : "至少 ") + courses + " 门课",
        )
      : null,
    credits
      ? t(
          (exactCredits ? "Exactly " : "Min. ") +
            credits +
            (credits === 1 ? " credit" : " credits"),
          (exactCredits ? "恰好 " : "至少 ") + credits + " 学分",
        )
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
  const [overrides, setOverrides] = useState<Map<string, boolean>>(
    () => new Map(),
  );
  const index = useMemo(() => {
    const byParent = new Map<string | null, RefNode[]>();
    const fields = new Map<string, string>();
    const brief = new Map<string, string>();
    for (const node of tree.nodes) {
      if (!byParent.has(node.parent)) byParent.set(node.parent, []);
      byParent.get(node.parent)!.push(node);
      const listed = normalizeLocalSearchText(
        [
          node.title,
          summary(node, locale),
          ...node.options,
          ...node.unresolved,
          ...node.excluded,
        ].join(" "),
      );
      brief.set(node.path, listed);
      fields.set(
        node.path,
        listed +
          " " +
          normalizeLocalSearchText(node.rules.map((r) => r.wording).join(" ")),
      );
    }
    return { byParent, fields, brief };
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
  function line(
    n: RefNode,
    depth: number,
    parentTitle?: string,
  ): React.ReactNode {
    if (!show.has(n.path)) return null;
    const children = index.byParent.get(n.path) ?? [];
    const visible = children.filter((c) => show.has(c.path));
    const details = n.rules.filter((r) => r.wording);
    const notes = tree.examples.filter((x) => x.path === n.path);
    const label = summary(n, locale);
    const title =
      n.path === "0"
        ? t("Full requirement tree", "完整规则树")
        : branchTitle(n.title, parentTitle, [...n.options, ...n.unresolved]);
    const sourceTitle = depth > 0 && title !== n.title ? n.title : null;
    // A single course can be the whole title. Keep its source and caveats
    // accessible without repeating the same option underneath the title.
    const options =
      n.options.length === 1 && title === n.options[0] ? [] : n.options;
    const hasSource = Boolean(sourceTitle || details.length);
    const hasDetails = Boolean(
      options.length ||
      n.unresolved.length ||
      n.excluded.length ||
      notes.length,
    );
    const sourceMatch =
      matches.has(n.path) &&
      words.some((word) => !index.brief.get(n.path)?.includes(word));
    const canExpand = hasSource || hasDetails || visible.length > 0;
    const isOpen = filtered
      ? (overrides.get(n.path) ?? (visible.length > 0 || matches.has(n.path)))
      : open.has(n.path);
    const showCount = !isOpen && visible.length > (label ? 1 : 0);
    function toggle() {
      if (filtered) setOverrides((prev) => new Map(prev).set(n.path, !isOpen));
      else
        expand((prev) => {
          const next = new Set(prev);
          if (isOpen) next.delete(n.path);
          else next.add(n.path);
          return next;
        });
    }
    return (
      <OutlineBranch
        key={n.path}
        nodeId={n.path}
        depth={depth}
        title={title}
        metadata={
          (label || showCount) && (
            <>
              {label && <span>{label}</span>}
              {showCount && (
                <span className="tabular-nums">
                  {t(
                    visible.length +
                      (visible.length === 1
                        ? " subrequirement"
                        : " subrequirements"),
                    visible.length + " 项子要求",
                  )}
                </span>
              )}
            </>
          )
        }
        match={words.length > 0 && matches.has(n.path)}
        expanded={canExpand ? isOpen : undefined}
        onToggle={canExpand ? toggle : undefined}
        evidence={
          isOpen &&
          hasSource && (
            <OutlineEvidence
              label={t("Original BDP wording", "BDP 原文")}
              title={title}
              open={sourceMatch}
            >
              <strong>{t("Original BDP wording", "BDP 原文")}</strong>
              {sourceTitle && (
                <p className="my-1 wrap-anywhere">{sourceTitle}</p>
              )}
              {!!details.length && (
                <ol className="my-1 grid max-h-80 list-decimal gap-2 overflow-auto pl-5 leading-relaxed">
                  {details.map((r) => (
                    <li
                      key={r.no}
                      className="wrap-anywhere whitespace-pre-line"
                    >
                      {r.wording}
                      {(r.variable || r.manual || r.review !== "observed") && (
                        <strong className="block font-medium text-amber-800">
                          {t("Check with an advisor", "请与学业顾问确认")}
                        </strong>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </OutlineEvidence>
          )
        }
        details={
          isOpen &&
          hasDetails && (
            <div className="grid min-w-0 gap-2 px-2 py-2 text-control @min-[540px]/outline:ps-8">
              {!!options.length && (
                <div className="flex min-w-0 flex-wrap gap-1.5">
                  {options.map((code) => (
                    <span
                      key={code}
                      className="max-w-full rounded-sm border border-border bg-card px-2 py-1 text-meta font-medium wrap-anywhere text-foreground"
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
                <div className="min-w-0 wrap-anywhere">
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
            </div>
          )
        }
      >
        {isOpen &&
          visible.length > 0 &&
          visible.map((c) => line(c, depth + 1, title))}
      </OutlineBranch>
    );
  }
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <OutlineSearch
          label={t("Search rules and courses", "搜索规则与课程")}
          placeholder={t(
            "Course number, group or condition",
            "输入课号、分组或条件",
          )}
          value={q}
          onChange={(value) => {
            search(value);
            setOverrides(new Map());
          }}
        />
        <label className="flex min-h-10 items-center gap-2 text-control">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={review}
            onChange={(e) => {
              filter(e.target.checked);
              setOverrides(new Map());
            }}
          />
          {t("Checks and restrictions", "仅看核查与限制")}
        </label>
        {filtered ? (
          <Button
            variant="link"
            onClick={() => {
              search("");
              filter(false);
              setOverrides(new Map());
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
        <RequirementOutline label={t("Program rules", "项目规则目录")}>
          {index.byParent.get(null)?.map((n) => line(n, 0))}
        </RequirementOutline>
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
