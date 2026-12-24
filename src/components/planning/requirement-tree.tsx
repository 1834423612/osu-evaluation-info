"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import type { Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { cva } from "class-variance-authority";
import {
  branchTitle,
  OutlineBranch,
  OutlineEvidence,
  OutlineItem,
  OutlineSearch,
  RequirementOutline,
} from "./requirement-outline";
import { ChoiceSelect } from "@/components/ui/choice-select";

import { inStudyTrack } from "@/lib/planning/requirement-outline";
import {
  createLocalTextMatcher,
  normalizeLocalSearchText,
} from "@/lib/search/local-text";
import type {
  AuditMode,
  CourseRef,
  CourseOption,
  RuleView,
  Status,
} from "@/lib/planning/requirement-outline";

export type ProgramView = {
  id: string;
  title: string;
  mode: AuditMode;
  metadata: string[];
  rules: RuleView[];
};

export type StatusControls = {
  filter: RuleFilter;
  chooseStatus: (status: Status) => void;
};
type ExplorerProps = {
  renderHeader: (controls: StatusControls) => ReactNode;
  locale: Locale;
  compact?: boolean;
  remainingOnly?: boolean;
  targetLabel?: string;
  addCourse: (course: CourseRef, ruleId: string) => void;
  inspectCourse?: (course: CourseRef, ruleId: string) => void;
  onReview: () => void;
  renderChoices?: (rule: RuleView, program: ProgramView) => ReactNode;
};

export const stateText: Record<Status, [string, string]> = {
  completed: ["Completed", "已完成"],
  "in-progress": ["In progress", "修读中"],
  planned: ["Planned", "已规划"],
  remaining: ["Remaining", "待完成"],
  unknown: ["Needs review", "待核对"],
};
export function Glyph({
  name,
  size = 16,
  className = "",
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  return (
    <Iconify
      iconify={`lucide:${name}`}
      size={size}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    />
  );
}

export function StatusLabel({
  state,
  locale,
  reportLabel = false,
  linkedStudy,
}: {
  state: Status;
  locale: Locale;
  reportLabel?: boolean;
  linkedStudy?: "completed" | "in-progress";
}) {
  return (
    <>
      <StatusMark state={state} />
      <span
        className={`text-meta font-medium text-(--state-ink) ${statusTone({ state })}`}
      >
        {reportLabel ? "BDP " : ""}
        {linkedStudy === "completed"
          ? locale === "zh"
            ? "已修 · 已关联"
            : "Taken · Linked"
          : linkedStudy === "in-progress"
            ? locale === "zh"
              ? "在修 · 已关联"
              : "In progress · Linked"
            : stateText[state][locale === "zh" ? 1 : 0]}
      </span>
    </>
  );
}

// Keep the complete imported name in the details, including its audit prefix.
function shortGroupName(title: string) {
  return title.replace(/^Required Non-major Coursework:\s*/i, "") || title;
}

function boardLabel(course: CourseOption, zh: boolean) {
  if (course.review) return zh ? "核对记录" : "Check record";
  if (course.registered) return zh ? "已注册" : "Registered";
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

type RuleFilter = "all" | "unfinished" | Status;

type MatchText = ((value: string) => boolean) | null;
function optionText(course: CourseOption) {
  return [course.subject, course.number, course.title].join(" ");
}

/** Build the imported parent relationships once. Preserve report order and expose orphaned rows. */
function buildForest(rules: RuleView[]) {
  const known = new Map<string, RuleView>();
  for (const rule of rules) if (!known.has(rule.id)) known.set(rule.id, rule);
  const byParent = new Map<string, RuleView[]>();
  const roots: RuleView[] = [];
  for (const rule of known.values()) {
    if (!rule.parentId || !known.has(rule.parentId)) roots.push(rule);
    else {
      const siblings = byParent.get(rule.parentId) ?? [];
      siblings.push(rule);
      byParent.set(rule.parentId, siblings);
    }
  }
  const forest: TreeBranch[] = [];
  const seen = new Set<string>();
  function attach(start: RuleView) {
    const pending = [{ rule: start, siblings: forest }];
    while (pending.length) {
      const { rule, siblings } = pending.pop()!;
      if (seen.has(rule.id)) continue;
      seen.add(rule.id);
      const branch: TreeBranch = { rule, children: [] };
      siblings.push(branch);
      const children = byParent.get(rule.id) ?? [];
      for (let i = children.length - 1; i >= 0; i--)
        pending.push({ rule: children[i], siblings: branch.children });
    }
  }
  roots.forEach(attach);
  for (const rule of known.values()) if (!seen.has(rule.id)) attach(rule);
  return forest;
}

function walkBranches(forest: TreeBranch[]) {
  const pending = [...forest].reverse();
  const nodes: TreeBranch[] = [];
  while (pending.length) {
    const branch = pending.pop()!;
    nodes.push(branch);
    for (let i = branch.children.length - 1; i >= 0; i--)
      pending.push(branch.children[i]);
  }
  return nodes;
}

function pruneForest(
  forest: TreeBranch[],
  ordered: TreeBranch[],
  match: MatchText,
  filter: RuleFilter,
) {
  const visible = new Map<string, TreeBranch>();
  const direct = new Set<string>();
  const autoOpen = new Set<string>();
  // A search for a folder keeps its contents browsable. Do not count inherited matches.
  const insideMatchedGroup = new Set<string>();
  const matchingGroups = new Set<string>();
  if (match) {
    for (const { rule, children } of ordered) {
      if (!children.length) continue;
      const groupHit = match(rule.title);
      if (groupHit) matchingGroups.add(rule.id);
      if (groupHit || insideMatchedGroup.has(rule.id)) {
        for (const child of children) insideMatchedGroup.add(child.rule.id);
      }
    }
  }
  for (let i = ordered.length - 1; i >= 0; i--) {
    const { rule, children } = ordered[i];
    if (filter !== "all" && !inStudyTrack(rule)) continue;
    const retained = children
      .map((branch) => visible.get(branch.rule.id))
      .filter((child): child is TreeBranch => Boolean(child));
    const titleHit = !match || match(rule.title);
    const courseHit = match && rule.courses.some((c) => match(optionText(c)));
    // A status refers to an individual requirement. Preserve its full ancestry in the result.
    const acceptsState =
      filter === "all" ||
      (!rule.section &&
        (filter === "unfinished"
          ? rule.status !== "completed"
          : rule.status === filter &&
            (children.length === 0 ||
              rule.courses.length > 0 ||
              rule.constraint)));
    const inheritedStatusHit =
      filter !== "all" &&
      filter !== "unfinished" &&
      insideMatchedGroup.has(rule.id);
    if (acceptsState && (titleHit || courseHit || inheritedStatusHit))
      direct.add(rule.id);
    if (
      !direct.has(rule.id) &&
      !retained.length &&
      !(acceptsState && insideMatchedGroup.has(rule.id))
    )
      continue;
    visible.set(rule.id, { rule, children: retained });
    if (
      courseHit ||
      matchingGroups.has(rule.id) ||
      retained.some(
        (child) => direct.has(child.rule.id) || autoOpen.has(child.rule.id),
      )
    ) {
      autoOpen.add(rule.id);
    }
  }
  return {
    nodes: forest.flatMap((branch) => visible.get(branch.rule.id) ?? []),
    direct,
    autoOpen,
  };
}

function initialBranches(forest: TreeBranch[]) {
  const expanded = new Set<string>();
  // Unfold one useful path on first visit. Other groups stay visible as independent peers.
  let branch: TreeBranch | undefined =
    forest.find((node) => node.children.length) ?? forest[0];
  while (branch) {
    expanded.add(branch.rule.id);
    if (!branch.children.length) break;
    branch =
      branch.children.find((node) => node.rule.courses.length > 1) ??
      branch.children.find((node) => node.children.length > 0) ??
      branch.children[0];
  }
  return expanded;
}

export function ProgramTree({
  program,
  view,
}: {
  program: ProgramView;
  view: ExplorerProps;
}) {
  const zh = view.locale === "zh";
  const t = (en: string, cn: string) => (zh ? cn : en);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<RuleFilter>(
    view.remainingOnly ? "unfinished" : "all",
  );
  const [manual, setManual] = useState<Map<string, boolean>>(() => new Map());
  const [searchOverrides, setSearchOverrides] = useState<Map<string, boolean>>(
    () => new Map(),
  );
  const term = normalizeLocalSearchText(query);
  const subjects = useMemo(
    () =>
      new Set(
        program.rules.flatMap((rule) =>
          rule.courses.map((course) => course.subject.toUpperCase()),
        ),
      ),
    [program.rules],
  );
  const match = useMemo(
    () => (term ? createLocalTextMatcher(term, subjects) : null),
    [term, subjects],
  );
  const filtering =
    Boolean(term) || (filter !== "all" && filter !== "unfinished");
  const forest = useMemo(() => buildForest(program.rules), [program.rules]);
  const ordered = useMemo(() => walkBranches(forest), [forest]);
  const { nodes, direct, autoOpen } = useMemo(
    () => pruneForest(forest, ordered, match, filter),
    [forest, ordered, match, filter],
  );
  const available = useMemo(() => walkBranches(nodes), [nodes]);
  const defaults = useMemo(() => initialBranches(nodes), [nodes]);
  const openIds = new Set(filtering ? autoOpen : defaults);
  for (const [id, expanded] of filtering ? searchOverrides : manual) {
    if (expanded) openIds.add(id);
    else openIds.delete(id);
  }
  const setOverrides = filtering ? setSearchOverrides : setManual;
  function toggle(id: string) {
    setOverrides((previous) => new Map(previous).set(id, !openIds.has(id)));
  }
  const hasGroups = available.some((node) => node.children.length > 0);
  const anyExpanded = nodes.some((node) => openIds.has(node.rule.id));
  function toggleGroups() {
    setOverrides((previous) => {
      const result = new Map(previous);
      for (const branch of available)
        result.set(branch.rule.id, !anyExpanded && branch.children.length > 0);
      return result;
    });
  }
  function search(value: string) {
    setQuery(value);
    setSearchOverrides(new Map());
  }
  function pickFilter(value: string) {
    setFilter(value as RuleFilter);
    setSearchOverrides(new Map());
  }
  const stateCounts = useMemo(() => {
    const counts = new Map<Status, number>();
    for (const { rule, children } of ordered) {
      if (
        !rule.section &&
        inStudyTrack(rule) &&
        (!children.length || rule.courses.length || rule.constraint)
      )
        counts.set(rule.status, (counts.get(rule.status) ?? 0) + 1);
    }
    return counts;
  }, [ordered]);
  const selectedTracks = program.rules.filter((r) => r.track === "selected");
  const selectLabel = t("Filter requirements by status", "按要求状态筛选");
  return (
    <>
      {view.renderHeader({
        filter,
        chooseStatus: (state) => {
          search("");
          pickFilter(
            filter === state
              ? view.remainingOnly
                ? "unfinished"
                : "all"
              : state,
          );
        },
      })}
      <div className="grid min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-2 border-b border-border px-3 py-1.5 @min-[540px]:px-5">
          <OutlineSearch
            label={t("Find a requirement or course", "查找要求或课程")}
            placeholder={t("Course or requirement", "课号或要求名称")}
            value={query}
            onChange={search}
          />
          <ChoiceSelect
            aria-label={selectLabel}
            value={filter}
            onValueChange={pickFilter}
            className="min-h-11 max-w-full border-0 bg-transparent px-1 text-control hover:bg-muted"
          >
            <option value="all">{t("All statuses", "全部状态")}</option>
            <option value="unfinished">
              {t("Hide completed", "隐藏已完成")}
            </option>
            {(Object.keys(stateText) as Status[]).map((state) => (
              <option key={state} value={state}>
                {stateText[state][zh ? 1 : 0]} ({stateCounts.get(state) ?? 0})
              </option>
            ))}
          </ChoiceSelect>
        </div>
        {!!selectedTracks.length && (
          <div
            className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border bg-teal-50/60 px-3 py-2 text-meta @min-[540px]:px-5"
            data-study-track-summary=""
          >
            <strong className="font-semibold wrap-anywhere text-teal-900">
              {t("In this plan · ", "本方案方向 · ")}
              {selectedTracks.map((r) => r.title).join(" · ")}
            </strong>
            <span className="text-muted-foreground">
              {t(
                "Counts and status filters cover this path only. Your declared major is unchanged.",
                "统计和状态筛选只计入本方案方向。这里的选择不会更改学校的专业申报。",
              )}
            </span>
            {filter !== "all" && (
              <button
                type="button"
                className="min-h-10 text-primary underline underline-offset-4"
                onClick={() => {
                  search("");
                  pickFilter("all");
                }}
              >
                {t("View all tracks", "查看所有方向")}
              </button>
            )}
          </div>
        )}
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
              <h3 className="m-0 inline-flex min-w-0 items-center gap-2 text-control font-semibold">
                <Glyph name="list-tree" size={16} />
                {t("Requirement tree", "要求目录")}
              </h3>
              {(hasGroups || anyExpanded) && (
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
              program={program}
              view={view}
              openIds={openIds}
              toggle={toggle}
              matchingIds={filtering ? direct : null}
              filtering={filtering}
              match={match}
            />
          </div>
        ) : (
          <div
            role="status"
            className="grid min-w-0 justify-items-start gap-2 p-5"
          >
            <strong className="text-card-title">
              {program.rules.length
                ? t("No matching requirements", "没有符合条件的要求")
                : t("No requirements in this report", "这份报告尚无要求")}
            </strong>
            {program.rules.length ? (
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
    </>
  );
}
// Nested disclosures keep the source report's ownership and normal tab order.
type TreeBranch = { rule: RuleView; children: TreeBranch[] };

type RuleForestProps = {
  nodes: TreeBranch[];
  program: ProgramView;
  view: ExplorerProps;
  openIds: Set<string>;
  toggle: (id: string) => void;
  matchingIds: Set<string> | null;
  filtering: boolean;
  match: MatchText;
};

const statusTone = cva("", {
  variants: {
    state: {
      remaining: "[--state-ink:#a53e46]",
      "in-progress": "[--state-ink:#925823]",
      completed: "[--state-ink:#337253]",
      planned: "[--state-ink:#3e5aac]",
      unknown: "[--state-ink:#606779]",
    },
  },
});

const markerIcon: Record<Exclude<Status, "remaining">, string> = {
  completed: "check",
  "in-progress": "clock3",
  planned: "calendar-days",
  unknown: "circle-help",
};

function StatusMark({ state }: { state: Status }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex size-4 shrink-0 items-center justify-center rounded-full border-[1.5px] border-(--state-ink) bg-(--state-ink) text-white data-[status=remaining]:bg-card ${statusTone({ state })}`}
      data-status={state}
    >
      {state !== "remaining" && <Glyph name={markerIcon[state]} size={12} />}
    </span>
  );
}

function RuleTitle({ title }: { title: string }) {
  const code = title.match(
    /^([A-Z][A-Z&]*(?: [A-Z][A-Z&]+)?\s+\d{3,5}(?:\.\d+)?[A-Z]?)\b/,
  );
  return code ? (
    <>
      <strong>{code[0]}</strong>
      {title.slice(code[0].length)}
    </>
  ) : (
    <>{title}</>
  );
}

function placementDetail(course: CourseOption, zh: boolean) {
  if (course.creditOrigin === "transfer")
    return zh ? "转学学分" : "Transfer credit";
  if (course.creditOrigin === "exam") return zh ? "考试学分" : "Exam credit";
  return [boardLabel(course, zh), course.term].filter(Boolean).join(" · ");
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
  const code = course.subject + " " + course.number;
  const placed = boardLabel(course, zh);
  const titleId = useId();
  const state = course.boardState;
  const known =
    state === "completed" || state === "in-progress" || state === "planned";
  const content = (
    <>
      {known ? (
        <StatusMark state={state} />
      ) : (
        <Glyph
          name="book-open"
          size={15}
          className="@max-[240px]/course:hidden"
        />
      )}
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-0.5 wrap-anywhere">
        <strong>{code}</strong>
        {view.inspectCourse && (
          <Glyph
            name="arrow-up-right"
            size={12}
            className="@max-[240px]/course:hidden"
          />
        )}
        {course.title && (
          <span id={titleId} className="text-muted-foreground">
            {course.title}
          </span>
        )}
      </span>
    </>
  );
  const assignExisting = Boolean(course.assignExisting);
  const action = assignExisting
    ? zh
      ? "关联此要求"
      : "Assign to requirement"
    : zh
      ? "加入"
      : "Add";
  const addLabel = [action, code, assignExisting ? null : view.targetLabel]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="@container/course flex min-h-11 min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-border bg-card px-2 py-1 text-start text-control text-foreground">
      {view.inspectCourse ? (
        <button
          type="button"
          className="flex min-h-10 min-w-0 flex-[1_1_8rem] scroll-mt-32 items-center gap-2 text-start hover:[&_strong]:underline @max-[240px]/course:[&_strong]:underline"
          data-tree-nav=""
          aria-label={code}
          aria-describedby={course.title ? titleId : undefined}
          onClick={() => view.inspectCourse?.(course, rule.id)}
        >
          {content}
        </button>
      ) : (
        <span className="flex min-w-0 flex-[1_1_10rem] items-center gap-2 text-start">
          {content}
        </span>
      )}
      {placed && (
        <span
          className={`ms-auto text-meta text-(--state-ink) ${known ? statusTone({ state }) : ""}`}
        >
          {placementDetail(course, zh)}
        </span>
      )}
      {(!placed || assignExisting) &&
        !rule.blocked &&
        rule.status !== "completed" && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ms-auto h-auto min-h-10 max-w-full text-meta wrap-anywhere whitespace-normal"
            aria-label={addLabel}
            title={addLabel}
            onClick={() => view.addCourse(course, rule.id)}
          >
            <Glyph
              name="plus"
              size={13}
              className="@max-[240px]/course:hidden"
            />
            {action}
          </Button>
        )}
    </div>
  );
}

function MatchedCourseActions({
  rule,
  view,
  others,
  match,
}: {
  rule: RuleView;
  view: ExplorerProps;
  others: CourseOption[];
  match: MatchText;
}) {
  const zh = view.locale === "zh";
  const id = useId();
  const [open, setOpen] = useState(false);
  const grade = rule.record?.grade;
  const targeted = Boolean(
    match &&
    others.some((c) => match(optionText(c))) &&
    !rule.record?.codes.some(match),
  );
  const expanded = open || targeted;
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 px-2 text-meta text-muted-foreground">
        {grade && (
          <span>
            {zh ? "核对最低成绩" : "Check minimum grade"} · {grade}
          </span>
        )}
        {!!others.length && !targeted && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11 max-w-full gap-1 px-1 text-meta whitespace-normal"
            aria-controls={id}
            aria-expanded={expanded}
            onClick={() => setOpen(!open)}
          >
            <Glyph name={expanded ? "chevron-up" : "chevron-down"} size={13} />
            {expanded
              ? zh
                ? "收起其他候选课"
                : "Hide other options"
              : zh
                ? `其他候选课 (${others.length})`
                : `Show other options (${others.length})`}
          </Button>
        )}
        <Button
          type="button"
          variant="link"
          size="sm"
          className="min-h-11 max-w-full px-1 text-meta whitespace-normal"
          onClick={view.onReview}
        >
          {zh ? "查看报告" : "Review reports"}
        </Button>
      </div>
      {!!others.length && (
        <div id={id} hidden={!expanded}>
          {expanded &&
            others.map((course) => (
              <ForestCourse
                key={course.subject + " " + course.number}
                course={course}
                rule={rule}
                view={view}
              />
            ))}
        </div>
      )}
    </>
  );
}

function RuleForest({
  nodes,
  program,
  view,
  openIds,
  toggle,
  matchingIds,
  filtering,
  match,
}: RuleForestProps) {
  const zh = view.locale === "zh";
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const item of program.rules) {
      if (item.parentId !== null)
        result.set(item.parentId, (result.get(item.parentId) ?? 0) + 1);
    }
    return result;
  }, [program.rules]);

  function renderBranch(
    { rule, children }: TreeBranch,
    depth: number,
    parentTitle?: string,
  ): ReactNode {
    const expanded = openIds.has(rule.id);
    const active = filtering && Boolean(matchingIds?.has(rule.id));
    const childCount = counts.get(rule.id) ?? 0;
    const courses = rule.constraint ? [] : rule.courses;
    const record = rule.record;
    const fold = record?.single && !childCount && record.kind !== "conflict";
    const matched = (c: CourseOption) =>
      record?.codes.includes(c.subject + " " + c.number);
    const primary = fold ? courses.filter(matched) : courses;
    const others = fold ? courses.filter((c) => !matched(c)) : [];
    const name = branchTitle(
      shortGroupName(rule.title),
      parentTitle,
      courses.map((c) => c.subject + " " + c.number),
    );
    const countLabel = expanded
      ? ""
      : childCount > (rule.condition ? 1 : 0)
        ? zh
          ? `${childCount} 项子要求`
          : `${childCount} subrequirement${childCount === 1 ? "" : "s"}`
        : !fold && courses.length > 1
          ? zh
            ? `${courses.length} 门候选课`
            : `${courses.length} course option${courses.length === 1 ? "" : "s"}`
          : "";
    // A report may still say "remaining" after the student adds a course locally.
    const scheduled =
      !expanded && !childCount
        ? primary.filter((item) => boardLabel(item, zh))
        : [];
    const distinguishReport =
      !!record?.report ||
      (rule.source === "report" &&
        courses.some(
          (item) => boardLabel(item, zh) && item.boardState !== rule.status,
        ));
    const firstPlacement = scheduled[0];
    const placementLabel = firstPlacement
      ? [
          courses.length > 1
            ? firstPlacement.subject + " " + firstPlacement.number
            : "",
          firstPlacement.boardState === rule.status &&
          !firstPlacement.registered &&
          !firstPlacement.creditOrigin &&
          firstPlacement.term
            ? firstPlacement.term
            : placementDetail(firstPlacement, zh),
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
      !rule.section &&
      !rule.constraint &&
      !childCount &&
      !courses.length &&
      rule.status !== "completed";
    const conditions = [
      rule.condition,
      rule.surveyMatch
        ? zh
          ? "已有入学课，待新学院确认"
          : "Survey found · Confirm with the new college"
        : record?.kind === "unlinked" && !childCount
          ? zh
            ? "有记录，待关联"
            : "Record found · Not linked"
          : record?.kind === "conflict" && !childCount
            ? zh
              ? "请核对记录和关联"
              : "Check records and assignments"
            : "",
      rule.placeholder ? (zh ? "占位要求" : "Placeholder") : "",
      rule.constraint ? (zh ? "毕业条件" : "Constraint") : "",
    ].filter(Boolean);
    const reportNotes = rule.evidence?.filter(Boolean) ?? [];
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
          ? "本方案记录"
          : "Plan records";
    const placed = firstPlacement?.boardState;
    const placementState =
      placed === "in-progress" || placed === "completed" || placed === "planned"
        ? placed
        : undefined;
    return (
      <OutlineBranch
        key={rule.id}
        nodeId={rule.id}
        depth={depth}
        title={
          <>
            <RuleTitle title={name} />
            {(rule.track === "selected" || rule.track === "alternative") && (
              <span
                data-study-track={rule.track}
                className="ms-2 inline-block rounded-sm bg-slate-100 px-1.5 py-0.5 align-middle text-meta font-medium text-slate-700 data-[study-track=selected]:bg-teal-100 data-[study-track=selected]:text-teal-900"
              >
                {rule.track === "selected"
                  ? zh
                    ? "本方案方向"
                    : "In this plan"
                  : zh
                    ? "其他方向"
                    : "Alternative track"}
              </span>
            )}
          </>
        }

        metadata={
          (conditions.length > 0 || countLabel || placementLabel) && (
            <>
              {conditions.length > 0 && <span>{conditions.join(" · ")}</span>}
              {countLabel && <span>{countLabel}</span>}
              {placementLabel && (
                <span
                  className={`inline-flex items-center gap-1 text-(--state-ink) ${statusTone({ state: placementState })}`}
                  data-status={placementState}
                >
                  <Glyph
                    name={
                      firstPlacement?.creditOrigin
                        ? "book-open"
                        : "calendar-days"
                    }
                    size={14}
                  />
                  {placementLabel}
                </span>
              )}
            </>
          )
        }
        status={
          rule.section ? (
            !childCount && (
              <span className="text-meta text-muted-foreground">
                {zh ? "报告未列出明细" : "Details missing"}
              </span>
            )
          ) : !inStudyTrack(rule) &&
            rule.source !== "report" &&
            (rule.status === "remaining" || rule.status === "unknown") ? (
            <span className="text-meta text-muted-foreground">
              {zh ? "不计入本方向" : "Outside this path"}
            </span>
          ) : (
            <StatusLabel
              state={rule.status}
              locale={view.locale}
              reportLabel={distinguishReport}
              linkedStudy={rule.linkedStudy}
            />
          )
        }
        match={active}
        expanded={expanded}
        onToggle={() => toggle(rule.id)}
        evidence={
          expanded &&
          !rule.section &&
          showProvenance && (
            <OutlineEvidence label={source} title={name}>
              <strong>
                {source}
                {rule.assigned > 0 &&
                  (zh
                    ? ` · 已关联 ${rule.assigned}`
                    : ` · ${rule.assigned} assigned`)}
              </strong>
              {rule.source === "estimate" && (
                <p>
                  {zh
                    ? "依据本方案中的课程记录，最终以学校审核为准。"
                    : "Based on courses in this plan. The school confirms how they count."}
                </p>
              )}
              {name !== rule.title && <p>{rule.title}</p>}
              {reportNotes.map((note, i) => (
                <p key={i}>{note}</p>
              ))}
            </OutlineEvidence>
          )
        }
        details={
          expanded &&
          (rule.constraint || showLookup || (rule.blocked && !childCount)) && (
            <div className="min-w-0 py-2 ps-2 @min-[540px]/outline:ps-4">
              {showLookup && !rule.blocked && view.renderChoices ? (
                view.renderChoices(rule, program)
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
          )
        }
      >
        {expanded && (children.length > 0 || courses.length > 0) && (
          <>
            {children.map((branch) => renderBranch(branch, depth + 1, name))}
            {primary.map((course, i) => (
              <OutlineItem
                depth={depth + 1}
                key={`course-${course.subject}-${course.number}-${i}`}
              >
                <ForestCourse course={course} rule={rule} view={view} />
              </OutlineItem>
            ))}
            {record && courses.length > 0 && (
              <OutlineItem depth={depth + 1}>
                <MatchedCourseActions
                  rule={rule}
                  view={view}
                  others={others}
                  match={match}
                />
              </OutlineItem>
            )}
          </>
        )}
      </OutlineBranch>
    );
  }
  return (
    <RequirementOutline
      label={zh ? "学位要求目录" : "Degree requirement outline"}
    >
      {nodes.map((node) => renderBranch(node, 0))}
    </RequirementOutline>
  );
}
