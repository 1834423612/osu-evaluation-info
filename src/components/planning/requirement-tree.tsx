"use client";
import { useId, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Iconify } from "@/components/ui/icons";
import type { Locale } from "@/lib/i18n";
import { normalizeLocalSearchText } from "@/lib/search/local-text";
import {
  filterRequirementTree,
  indexRequirementTree,
  initialBranches,
  type CourseOption,
  type CourseRef,
  type RuleView,
  type Status,
  type TreeBranch,
  type RuleFilter,
} from "@/lib/planning/requirement-outline";

type ExplorerProps = {
  rules: RuleView[];
  locale: Locale;
  remainingOnly?: boolean;
  targetLabel?: string;
  addCourse: (course: CourseRef, ruleId: string) => void;
  inspectCourse?: (course: CourseRef) => void;
  onReview: () => void;
  renderChoices: (rule: RuleView) => ReactNode;
};
const stateText: Record<Status, [string, string]> = {
  completed: ["Completed", "已完成"],
  "in-progress": ["In progress", "修读中"],
  planned: ["Planned", "已规划"],
  remaining: ["Remaining", "待完成"],
  unknown: ["Needs review", "待核对"],
};
const stateIcon: Record<Status, string> = {
  completed: "circle-check",
  "in-progress": "clock3",
  planned: "calendar-days",
  remaining: "circle",
  unknown: "circle-help",
};
function Glyph({ name, size = 16 }: { name: string; size?: number }) {
  return (
    <Iconify
      iconify={`lucide:${name}`}
      size={size}
      aria-hidden="true"
      className="shrink-0"
    />
  );
}

function StatusLabel({
  state,
  locale,
  reportLabel = false,
}: {
  state: Status;
  locale: Locale;
  reportLabel?: boolean;
}) {
  return (
    <span
      data-status={state}
      className="inline-flex shrink-0 items-center gap-1.5 text-meta whitespace-nowrap text-muted-foreground data-[status=completed]:text-success data-[status=in-progress]:text-warning data-[status=planned]:text-sky-700"
    >
      <Glyph name={stateIcon[state]} size={14} />
      {reportLabel ? "BDP " : ""}
      {stateText[state][locale === "zh" ? 1 : 0]}
    </span>
  );
}

// Keep the complete imported name in the details, including its audit prefix.
function shortGroupName(title: string) {
  return title.replace(/^Required Non-major Coursework:\s*/i, "") || title;
}

function boardLabel(course: CourseOption, zh: boolean) {
  switch (course.boardState) {
    case "completed":
      return zh ? "已完成" : "Completed";
    case "in-progress":
      return zh ? "正在修读" : "In progress";
    case "planned":
      return zh ? "已在计划" : "In plan";
    default:
      return "";
  }
}

export function RequirementTree(view: ExplorerProps) {
  const zh = view.locale === "zh";
  const t = (en: string, cn: string) => (zh ? cn : en);
  const searchId = useId();
  const prefix = useId();
  const defaultFilter = view.remainingOnly ? "unfinished" : "all";
  const [filter, setFilter] = useState<RuleFilter>(defaultFilter);
  const [query, setQuery] = useState("");
  const [legendOpen, setLegendOpen] = useState(false);
  const [manual, setManual] = useState<Map<string, boolean>>(() => new Map());
  const [searchOverrides, setSearchOverrides] = useState<Map<string, boolean>>(
    () => new Map(),
  );
  const term = normalizeLocalSearchText(query);
  const filtering =
    Boolean(term) || (filter !== "all" && filter !== "unfinished");
  const index = useMemo(() => indexRequirementTree(view.rules), [view.rules]);
  const { nodes, direct, autoOpen, groups } = useMemo(
    () => filterRequirementTree(index, term, filter),
    [index, term, filter],
  );
  const defaults = useMemo(() => initialBranches(nodes), [nodes]);
  const openIds = new Set(filtering ? autoOpen : defaults);
  for (const [id, open] of filtering ? searchOverrides : manual) {
    if (open) openIds.add(id);
    else openIds.delete(id);
  }
  const setOverrides = filtering ? setSearchOverrides : setManual;
  function toggle(id: string) {
    setOverrides((previous) => new Map(previous).set(id, !openIds.has(id)));
  }
  const anyExpanded = nodes.some((node) => openIds.has(node.rule.id));
  function toggleGroups() {
    setOverrides(
      new Map(
        view.rules.map((rule) => [
          rule.id,
          !anyExpanded && groups.has(rule.id),
        ]),
      ),
    );
  }
  function search(value: string) {
    setQuery(value);
    setSearchOverrides(new Map());
  }
  function pickFilter(value: string) {
    setFilter(value as RuleFilter);
    setSearchOverrides(new Map());
  }
  const distribution = (Object.keys(stateText) as Status[])
    .map((state) => ({ state, count: index.counts[state] }))
    .filter((part) => part.count > 0);
  const selectLabel = t("Filter requirements by status", "按要求状态筛选");
  return (
    <div className="grid min-w-0">
      <div className="grid min-w-0 border-b border-border bg-muted/35 px-4 pb-3 @min-[640px]:px-5">
        {index.leafCount > 0 && (
          <div className="grid gap-2">
            <div
              aria-hidden="true"
              className="flex h-1.5 overflow-hidden rounded-full bg-muted"
            >
              {distribution.map(({ state, count }) => (
                <span
                  key={state}
                  data-status={state}
                  style={{ flexGrow: count }}
                  className="h-full basis-0 bg-muted-foreground data-[status=completed]:bg-success data-[status=in-progress]:bg-amber-500 data-[status=planned]:bg-sky-600 data-[status=remaining]:bg-slate-300 data-[status=unknown]:bg-slate-500"
                />
              ))}
            </div>
            <button
              type="button"
              aria-expanded={legendOpen}
              aria-controls={prefix + "-legend"}
              onClick={() => setLegendOpen(!legendOpen)}
              className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-md text-meta text-muted-foreground @min-[640px]:hidden"
            >
              {t("Status breakdown", "状态分布")} · {index.leafCount}{" "}
              {t("items", "项")}
              <Glyph
                name={legendOpen ? "chevron-up" : "chevron-down"}
                size={14}
              />
            </button>
            <div
              id={prefix + "-legend"}
              role="group"
              aria-label={t(
                "Leaf requirement counts and filters",
                "按末级要求状态筛选",
              )}
              className={
                legendOpen
                  ? "flex flex-wrap items-center gap-x-3 gap-y-1"
                  : "hidden flex-wrap items-center gap-x-3 gap-y-1 @min-[640px]:flex"
              }
            >
              <span className="text-meta text-muted-foreground">
                {t("Individual requirements", "分项要求")} {index.leafCount}
              </span>
              {distribution.map(({ state, count }) => (
                <button
                  type="button"
                  key={state}
                  aria-pressed={state === filter}
                  className="inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-meta hover:bg-muted aria-pressed:bg-accent aria-pressed:font-semibold"
                  onClick={() => {
                    search("");
                    pickFilter(filter === state ? defaultFilter : state);
                  }}
                >
                  <StatusLabel state={state} locale={view.locale} />
                  <b className="tabular-nums">{count}</b>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2 border-b border-border bg-muted/30 px-3 py-3 @min-[540px]:px-5">
        <label
          htmlFor={searchId}
          className="flex min-h-11 min-w-0 flex-[1_1_9rem] items-center gap-2 rounded-md border border-input bg-card px-3 text-muted-foreground focus-within:border-ring"
        >
          <Glyph name="search" size={16} />
          <input
            id={searchId}
            aria-label={t("Find a requirement or course", "查找要求或课程")}
            placeholder={t("Course or requirement", "课号或要求名称")}
            type="search"
            value={query}
            onChange={(event) => search(event.target.value)}
            className="min-h-11 w-full min-w-0 border-0 bg-transparent p-0 text-control text-foreground"
          />
        </label>
        <ChoiceSelect
          aria-label={selectLabel}
          value={filter}
          onValueChange={pickFilter}
          className="min-h-11 max-w-full text-control"
        >
          <option value="all">{t("All statuses", "全部状态")}</option>
          <option value="unfinished">
            {t("Hide completed", "隐藏已完成")}
          </option>
          {(Object.keys(stateText) as Status[]).map((state) => (
            <option key={state} value={state}>
              {stateText[state][zh ? 1 : 0]} ({index.counts[state]})
            </option>
          ))}
        </ChoiceSelect>
      </div>
      {filtering && (
        <div
          aria-live="polite"
          className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 pt-2 text-meta text-muted-foreground @min-[540px]:px-5"
        >
          <span>
            {zh ? `匹配 ${direct.size} 项` : `${direct.size} matches`}
          </span>
          <Button
            size="sm"
            variant="ghost"
            type="button"
            className="min-h-11"
            onClick={() => {
              search("");
              pickFilter(view.remainingOnly ? "unfinished" : "all");
            }}
          >
            {t("Clear filters", "清除筛选")}
          </Button>
        </div>
      )}
      {nodes.length ? (
        <div className="grid min-w-0 gap-2 px-2 pt-2 pb-4 @min-[540px]:px-5 @min-[540px]:pb-6">
          <div className="flex min-w-0 items-center justify-between gap-2 px-1">
            <h3 className="m-0 inline-flex min-w-0 items-center gap-2 text-card-title font-semibold">
              <Glyph name="list-tree" size={16} />
              {t("Requirement tree", "要求目录")}
            </h3>
            {(groups.size > 0 || anyExpanded) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11 shrink-0 gap-1.5 px-2 text-meta text-muted-foreground"
                onClick={toggleGroups}
              >
                <Glyph
                  name={anyExpanded ? "chevron-up" : "chevron-down"}
                  size={14}
                />
                {anyExpanded
                  ? t("Collapse all", "收起全部")
                  : t("Expand groups", "展开分组")}
              </Button>
            )}
          </div>
          <RuleForest
            nodes={nodes}
            view={view}
            openIds={openIds}
            toggle={toggle}
            matchingIds={filtering ? direct : null}
            filtering={filtering}
          />
        </div>
      ) : (
        <div
          role="status"
          className="grid min-w-0 justify-items-start gap-2 p-5"
        >
          <strong className="text-card-title">
            {view.rules.length
              ? t("No matching requirements", "没有符合条件的要求")
              : t("No requirements in this report", "这份报告尚无要求")}
          </strong>
          {view.rules.length ? (
            <Button
              variant="outline"
              size="sm"
              type="button"
              className="min-h-11"
              onClick={() => {
                search("");
                pickFilter("all");
              }}
            >
              {t("Show all requirements", "显示全部要求")}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              type="button"
              className="min-h-11"
              onClick={view.onReview}
            >
              {t("Review reports", "查看报告")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

type RuleForestProps = {
  nodes: TreeBranch[];
  view: ExplorerProps;
  openIds: Set<string>;
  toggle: (id: string) => void;
  matchingIds: Set<string> | null;
  filtering: boolean;
};

function ForestJoint({ last, depth }: { last: boolean; depth: number }) {
  if (!depth) return null;
  const width =
    depth < 3
      ? "w-[12px] @min-[560px]:w-5"
      : depth < 5
        ? "w-[6px] @min-[560px]:w-4"
        : "w-[6px]";
  return (
    <>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-0 left-0 w-px bg-border ${last ? "h-6" : "bottom-0"}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-6 left-0 h-px bg-border ${width}`}
      />
    </>
  );
}

function forestGutter(depth: number) {
  if (!depth) return "";
  if (depth < 3) return "pl-[12px] @min-[560px]:pl-5";
  if (depth < 5) return "pl-[6px] @min-[560px]:pl-4";
  return "pl-0";
}

function ForestCourse({
  course,
  rule,
  view,
}: {
  course: CourseOption;
  rule: RuleView;
  view: ExplorerProps;
}) {
  const zh = view.locale === "zh";
  const code = `${course.subject} ${course.number}`;
  const placed = boardLabel(course, zh);
  const titleId = useId();
  const courseContent = (
    <>
      <span className="inline-flex shrink-0 items-center justify-center text-muted-foreground">
        <Glyph name="book-open" size={15} />
      </span>
      <span className="min-w-0">
        <span className="flex min-w-0 flex-wrap items-center gap-1 text-control leading-snug font-semibold wrap-anywhere text-foreground">
          {code}
          {view.inspectCourse && <Glyph name="arrow-up-right" size={13} />}
        </span>
        {course.title && (
          <span
            id={titleId}
            className="mt-0.5 block text-control leading-snug wrap-anywhere text-muted-foreground"
          >
            {course.title}
          </span>
        )}
      </span>
    </>
  );
  return (
    <div className="grid min-w-0 grid-cols-1 gap-1 rounded-md bg-muted/40 px-2.5 py-2 @min-[560px]:grid-cols-[minmax(0,1fr)_auto] @min-[560px]:items-center @min-[560px]:gap-3 @min-[560px]:px-3">
      {view.inspectCourse ? (
        <button
          type="button"
          data-tree-nav=""
          aria-label={code}
          aria-describedby={course.title ? titleId : undefined}
          className="inline-flex min-h-11 w-full min-w-0 items-center gap-2 rounded-sm py-1 text-left hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => view.inspectCourse?.(course)}
        >
          {courseContent}
        </button>
      ) : (
        <div className="flex min-h-11 min-w-0 items-center gap-2 py-1 text-left">
          {courseContent}
        </div>
      )}
      {placed ? (
        <span className="inline-flex max-w-full min-w-0 items-baseline gap-1.5 pl-6 text-meta leading-snug text-muted-foreground @min-[560px]:pl-0">
          <Glyph
            name={
              course.boardState === "completed"
                ? "circle-check"
                : "calendar-days"
            }
            size={13}
          />
          <span className="min-w-0 wrap-anywhere">
            {[placed, course.term].filter(Boolean).join(" · ")}
          </span>
        </span>
      ) : (
        rule.status !== "completed" && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 max-w-full min-w-0 justify-self-start text-left text-control wrap-anywhere whitespace-normal"
            aria-label={[zh ? "加入" : "Add to plan", code, view.targetLabel]
              .filter(Boolean)
              .join(" ")}
            onClick={() => view.addCourse(course, rule.id)}
          >
            <Glyph name="plus" size={14} />
            {view.targetLabel
              ? (zh ? "加入 " : "Add to ") + view.targetLabel
              : zh
                ? "加入计划"
                : "Add to plan"}
          </Button>
        )
      )}
    </div>
  );
}

function RuleForest({
  nodes,
  view,
  openIds,
  toggle,
  matchingIds,
  filtering,
}: RuleForestProps) {
  const zh = view.locale === "zh";
  const prefix = useId();
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const item of view.rules) {
      if (item.parentId !== null)
        result.set(item.parentId, (result.get(item.parentId) ?? 0) + 1);
    }
    return result;
  }, [view.rules]);

  function moveFocus(event: import("react").KeyboardEvent<HTMLUListElement>) {
    if (
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      !(event.target instanceof HTMLElement)
    )
      return;
    const nav = "button[data-tree-nav]";
    const button = event.target.closest<HTMLButtonElement>(nav);
    const list = event.currentTarget;
    if (!button || !list.contains(button)) return;
    const controls = Array.from(list.querySelectorAll<HTMLButtonElement>(nav));
    const index = controls.indexOf(button);
    const expanded = button.getAttribute("aria-expanded");
    const nodeId = button.dataset.ruleId;
    let target: HTMLButtonElement | undefined | null;
    switch (event.key) {
      case "ArrowDown":
        target = controls[index + 1];
        break;
      case "ArrowUp":
        target = controls[index - 1];
        break;
      case "Home":
        target = controls[0];
        break;
      case "End":
        target = controls[controls.length - 1];
        break;
      case "ArrowRight":
        if (expanded === "false" && nodeId) toggle(nodeId);
        else if (expanded === "true")
          target = button.ownerDocument
            .getElementById(button.getAttribute("aria-controls") ?? "")
            ?.querySelector<HTMLButtonElement>(nav);
        else return;
        break;
      case "ArrowLeft":
        if (expanded === "true" && nodeId) toggle(nodeId);
        else
          target = button
            .closest("li")
            ?.parentElement?.closest("li")
            ?.querySelector<HTMLButtonElement>(nav);
        break;
      default:
        return;
    }
    event.preventDefault();
    target?.focus();
  }

  function renderBranch(
    { rule, children }: TreeBranch,
    depth: number,
    last: boolean,
  ): ReactNode {
    const root = !depth;
    const expanded = openIds.has(rule.id);
    const active = filtering && Boolean(matchingIds?.has(rule.id));
    const childCount = counts.get(rule.id) ?? 0;
    const courses = rule.constraint ? [] : rule.courses;
    const name = shortGroupName(rule.title);
    const detailId = prefix + "-panel-" + rule.id;
    const headerId = prefix + "-button-" + rule.id;
    const countLabel =
      childCount > 0
        ? zh
          ? `${childCount} 项子要求`
          : `${childCount} subrequirement${childCount === 1 ? "" : "s"}`
        : courses.length > 1 || (courses.length === 1 && !rule.condition)
          ? zh
            ? `${courses.length} 门候选课`
            : `${courses.length} course option${courses.length === 1 ? "" : "s"}`
          : "";
    // A report may still say "remaining" after the student adds a course locally.
    const scheduled =
      !expanded && !childCount
        ? courses.filter((item) => boardLabel(item, zh))
        : [];
    const distinguishReport =
      rule.source === "report" &&
      courses.some(
        (item) => boardLabel(item, zh) && item.boardState !== rule.status,
      );
    const firstPlacement = scheduled[0];
    const placementLabel = firstPlacement
      ? [
          courses.length > 1
            ? firstPlacement.subject + " " + firstPlacement.number
            : "",
          boardLabel(firstPlacement, zh),
          firstPlacement.term,
          scheduled.length > 1
            ? zh
              ? `另有 ${scheduled.length - 1} 门`
              : `+${scheduled.length - 1} more`
            : "",
        ]
          .filter(Boolean)
          .join(" · ")
      : "";
    const showLookup =
      !rule.constraint &&
      !childCount &&
      !courses.length &&
      rule.status !== "completed";
    const railInset = root
      ? "ml-[24px] @min-[560px]:ml-8"
      : depth < 3
        ? "ml-[16px] @min-[560px]:ml-5"
        : "ml-0";
    const conditions = [
      rule.condition,
      rule.placeholder ? (zh ? "占位要求" : "Placeholder") : "",
      rule.constraint ? (zh ? "毕业条件" : "Constraint") : "",
    ].filter(Boolean);
    const reportNotes = rule.evidence;
    const showProvenance =
      reportNotes.length > 0 ||
      rule.assigned > 0 ||
      rule.source === "estimate" ||
      name !== rule.title ||
      (!childCount && !courses.length);
    const source =
      rule.source === "report"
        ? zh
          ? "BDP 报告"
          : "BDP report"
        : zh
          ? "本站推算"
          : "Local estimate";
    const rowColor = root
      ? expanded
        ? "border border-primary/25 bg-accent/60"
        : "border border-border bg-card"
      : active
        ? "bg-accent/60"
        : "bg-transparent";
    return (
      <li
        key={rule.id}
        data-tree-node={rule.id}
        className={`relative m-0 min-w-0 list-none ${forestGutter(depth)} ${root ? "pb-2" : "pb-1"}`}
      >
        <ForestJoint last={last} depth={depth} />
        <button
          type="button"
          id={headerId}
          data-tree-nav=""
          data-rule-id={rule.id}
          aria-expanded={expanded}
          aria-controls={detailId}
          onClick={() => toggle(rule.id)}
          className={`flex min-h-11 w-full min-w-0 items-start gap-2 rounded-lg px-2 py-2.5 text-left text-foreground transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring @min-[560px]:items-center @min-[560px]:gap-3 @min-[560px]:px-3 ${rowColor}`}
        >
          {root ? (
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
              <Glyph name={expanded ? "folder-open" : "folder"} size={18} />
            </span>
          ) : (
            <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center text-muted-foreground @min-[560px]:mt-0">
              <Glyph
                name={
                  childCount
                    ? expanded
                      ? "folder-open"
                      : "folder"
                    : rule.constraint
                      ? "list-checks"
                      : "git-branch"
                }
                size={15}
              />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span
              className={`block wrap-anywhere ${root ? "text-card-title leading-snug font-semibold" : "text-control leading-snug font-semibold"}`}
            >
              {name}
            </span>
            <span
              className={`mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-meta leading-snug text-muted-foreground ${countLabel || conditions.length || placementLabel ? "" : "@min-[560px]:hidden"}`}
            >
              {conditions.length > 0 && (
                <span className="wrap-anywhere">{conditions.join(" · ")}</span>
              )}
              {countLabel && <span>{countLabel}</span>}
              {placementLabel && (
                <span className="inline-flex min-w-0 items-center gap-1 wrap-anywhere">
                  <Glyph name="calendar-days" size={13} />
                  {placementLabel}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 @min-[560px]:hidden">
                <StatusLabel
                  state={rule.status}
                  locale={view.locale}
                  reportLabel={distinguishReport}
                />
                {rule.source === "estimate" && (
                  <span>{zh ? "推算" : "Est."}</span>
                )}
              </span>
            </span>
          </span>
          <span className="hidden items-center gap-1.5 @min-[560px]:inline-flex">
            <StatusLabel
              state={rule.status}
              locale={view.locale}
              reportLabel={distinguishReport}
            />
            {rule.source === "estimate" && (
              <span className="text-meta text-muted-foreground">
                {zh ? "推算" : "Est."}
              </span>
            )}
          </span>
          <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center text-muted-foreground @min-[560px]:mt-0">
            <Glyph
              name={expanded ? "chevron-down" : "chevron-right"}
              size={16}
            />
          </span>
        </button>

        <div id={detailId} hidden={!expanded}>
          {expanded && (
            <>
              {(children.length > 0 || courses.length > 0) && (
                <ul
                  aria-labelledby={headerId}
                  className={`m-0 min-w-0 list-none p-0 ${railInset}`}
                >
                  {children.map((branch, i) =>
                    renderBranch(
                      branch,
                      depth + 1,
                      i === children.length - 1 && courses.length === 0,
                    ),
                  )}
                  {courses.map((course, i) => (
                    <li
                      key={`course-${course.subject}-${course.number}-${i}`}
                      className={`relative m-0 min-w-0 list-none pt-1 pb-1 ${forestGutter(depth + 1)}`}
                    >
                      <ForestJoint
                        last={i === courses.length - 1}
                        depth={depth + 1}
                      />
                      <ForestCourse course={course} rule={rule} view={view} />
                    </li>
                  ))}
                </ul>
              )}
              {showProvenance && (
                <details
                  className={`min-w-0 px-2 text-meta leading-snug text-muted-foreground ${railInset}`}
                >
                  <summary className="min-h-11 cursor-pointer rounded-sm py-3 text-left focus-visible:ring-2 focus-visible:ring-ring">
                    {source}
                    {rule.assigned > 0 &&
                      (zh
                        ? ` · 已关联 ${rule.assigned}`
                        : ` · ${rule.assigned} assigned`)}
                  </summary>
                  <div className="grid min-w-0 gap-1.5 border-l border-border pb-2 pl-3">
                    {name !== rule.title && (
                      <p className="m-0 wrap-anywhere">{rule.title}</p>
                    )}
                    {reportNotes.map((note, i) => (
                      <p key={i} className="m-0 wrap-anywhere">
                        {note}
                      </p>
                    ))}
                    {!reportNotes.length && name === rule.title && (
                      <p className="m-0 wrap-anywhere">
                        {rule.source === "estimate"
                          ? zh
                            ? "状态依据本站规划数据推算。"
                            : "Status is estimated from this plan."
                          : zh
                            ? "状态来自已导入的 BDP 报告。"
                            : "Status comes from the imported BDP report."}
                      </p>
                    )}
                  </div>
                </details>
              )}
              {(rule.constraint || showLookup) && (
                <div className={`min-w-0 pt-1 pb-2 ${railInset}`}>
                  {showLookup ? (
                    view.renderChoices(rule)
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11"
                      onClick={view.onReview}
                    >
                      <Glyph name="file-text" size={14} />
                      {zh ? "查看报告" : "View report"}
                    </Button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </li>
    );
  }
  return (
    <ul
      onKeyDown={moveFocus}
      aria-label={zh ? "学位要求目录" : "Degree requirement outline"}
      className="m-0 min-w-0 list-none p-0"
    >
      {nodes.map((node, index) =>
        renderBranch(node, 0, index === nodes.length - 1),
      )}
    </ul>
  );
}
