"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import type { Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import styles from "./requirement-tree.module.css";
import { ChoiceSelect } from "@/components/ui/choice-select";

import { normalizeLocalSearchText } from "@/lib/search/local-text";
import type { AuditMode, CourseRef, CourseOption, RuleView, Status } from "@/lib/planning/requirement-outline";

export type ProgramView = { id: string; title: string; mode: AuditMode; metadata: string[]; rules: RuleView[] };

export type StatusControls = { filter: RuleFilter; chooseStatus: (status: Status) => void };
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
const stateIcon: Record<Status, string> = {
  completed: "circle-check", "in-progress": "clock3", planned: "calendar-days", remaining: "circle", unknown: "circle-help",
};
export function Glyph({ name, size = 16 }: { name: string; size?: number }) {
  return <Iconify iconify={`lucide:${name}`} size={size} aria-hidden="true" className="shrink-0" />;
}

export function StatusLabel({ state, locale, reportLabel = false }: { state: Status; locale: Locale; reportLabel?: boolean }) {
  return (
    <span data-status={state} className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-meta text-muted-foreground data-[status=completed]:text-[var(--positive)] data-[status=planned]:text-sky-700 data-[status=in-progress]:text-warning">
      <Glyph name={stateIcon[state]} size={14} />{reportLabel ? "BDP " : ""}{stateText[state][locale === "zh" ? 1 : 0]}
    </span>
  );
}

// Keep the complete imported name in the details, including its audit prefix.
function shortGroupName(title: string) {
  return title.replace(/^Required Non-major Coursework:\s*/i, "") || title;
}


function boardLabel(course: CourseOption, zh: boolean) {
  switch (course.boardState) {
    case "completed": return zh ? "已完成" : "Completed";
    case "in-progress": return zh ? "正在修读" : "In progress";
    case "planned": return zh ? "已在计划" : "In plan";
    default: return "";
  }
}


type RuleFilter = "all" | "unfinished" | Status;

function normalizeSearch(value: string) {
  return normalizeLocalSearchText(value).replace(/\s/g, "");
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
      for (let i = children.length - 1; i >= 0; i--) pending.push({rule: children[i], siblings: branch.children});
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
    for (let i = branch.children.length - 1; i >= 0; i--) pending.push(branch.children[i]);
  }
  return nodes;
}

function pruneForest(forest: TreeBranch[], ordered: TreeBranch[], query: string, filter: RuleFilter) {
  const visible = new Map<string, TreeBranch>();
  const direct = new Set<string>();
  const autoOpen = new Set<string>();
  // A search for a folder keeps its contents browsable. Do not count inherited matches.
  const insideMatchedGroup = new Set<string>();
  const matchingGroups = new Set<string>();
  if (query) {
    for (const {rule, children} of ordered) {
      if (!children.length) continue;
      const groupHit = normalizeSearch(rule.title).includes(query);
      if (groupHit) matchingGroups.add(rule.id);
      if (groupHit || insideMatchedGroup.has(rule.id)) {
        for (const child of children) insideMatchedGroup.add(child.rule.id);
      }
    }
  }
  for (let i = ordered.length - 1; i >= 0; i--) {
    const {rule, children} = ordered[i];
    const retained = children.map(branch => visible.get(branch.rule.id)).filter((child): child is TreeBranch => Boolean(child));
    const titleHit = normalizeSearch(rule.title).includes(query);
    const courseHit = Boolean(query) && rule.courses.some(c =>
      normalizeSearch(c.subject + c.number + " " + (c.title ?? "")).includes(query)
    );
    // A status refers to an individual requirement. Preserve its full ancestry in the result.
    const acceptsState = filter === "all" || (filter === "unfinished" ? rule.status !== "completed" :
      rule.status === filter && (children.length === 0 || rule.courses.length > 0 || rule.constraint));
    const inheritedStatusHit = filter !== "all" && filter !== "unfinished" && insideMatchedGroup.has(rule.id);
    if (acceptsState && (titleHit || courseHit || inheritedStatusHit)) direct.add(rule.id);
    if (!direct.has(rule.id) && !retained.length && !(acceptsState && insideMatchedGroup.has(rule.id))) continue;
    visible.set(rule.id, {rule, children: retained});
    if (courseHit || matchingGroups.has(rule.id) || retained.some(child => direct.has(child.rule.id) || autoOpen.has(child.rule.id))) {
      autoOpen.add(rule.id);
    }
  }
  return {nodes: forest.flatMap(branch => visible.get(branch.rule.id) ?? []), direct, autoOpen};
}

function initialBranches(forest: TreeBranch[]) {
  const expanded = new Set<string>();
  // Unfold one useful path on first visit. Other groups stay visible as independent peers.
  let branch: TreeBranch | undefined = forest.find(node => node.children.length) ?? forest[0];
  while (branch) {
    expanded.add(branch.rule.id);
    if (!branch.children.length) break;
    branch = branch.children.find(node => node.rule.courses.length > 1) ??
      branch.children.find(node => node.children.length > 0) ?? branch.children[0];
  }
  return expanded;
}

export function ProgramTree({program, view}: {program: ProgramView; view: ExplorerProps}) {
  const zh = view.locale === "zh";
  const t = (en: string, cn: string) => zh ? cn : en;
  const searchId = useId();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<RuleFilter>(view.remainingOnly ? "unfinished" : "all");
  const [manual, setManual] = useState<Map<string, boolean>>(() => new Map());
  const [searchOverrides, setSearchOverrides] = useState<Map<string, boolean>>(() => new Map());
  const term = normalizeSearch(query.trim());
  const filtering = Boolean(term) || (filter !== "all" && filter !== "unfinished");
  const forest = useMemo(() => buildForest(program.rules), [program.rules]);
  const ordered = useMemo(() => walkBranches(forest), [forest]);
  const {nodes, direct, autoOpen} = useMemo(() => pruneForest(forest, ordered, term, filter), [forest, ordered, term, filter]);
  const available = useMemo(() => walkBranches(nodes), [nodes]);
  const defaults = useMemo(() => initialBranches(nodes), [nodes]);
  const openIds = new Set(filtering ? autoOpen : defaults);
  for (const [id, expanded] of filtering ? searchOverrides : manual) {
    if (expanded) openIds.add(id);
    else openIds.delete(id);
  }
  const setOverrides = filtering ? setSearchOverrides : setManual;
  function toggle(id: string) {
    setOverrides(previous => new Map(previous).set(id, !openIds.has(id)));
  }
  const hasGroups = available.some(node => node.children.length > 0);
  const anyExpanded = nodes.some(node => openIds.has(node.rule.id));
  function toggleGroups() {
    setOverrides(previous => {
      const result = new Map(previous);
      for (const branch of available) result.set(branch.rule.id, !anyExpanded && branch.children.length > 0);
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
    for (const {rule, children} of ordered) {
      if (!children.length || rule.courses.length || rule.constraint) counts.set(rule.status, (counts.get(rule.status) ?? 0) + 1);
    }
    return counts;
  }, [ordered]);
  const selectLabel = t("Filter requirements by status", "按要求状态筛选");
  return <>{view.renderHeader({filter, chooseStatus: state => {
    search("");
    pickFilter(filter === state ? (view.remainingOnly ? "unfinished" : "all") : state);
  }})}<div className="grid min-w-0">
    <div className="flex min-w-0 flex-wrap items-center gap-2 border-b border-border bg-muted/30 px-3 py-3 @min-[540px]:px-5">
      <label htmlFor={searchId} className="flex min-h-11 min-w-0 flex-[1_1_9rem] items-center gap-2 rounded-md border border-input bg-card px-3 text-muted-foreground focus-within:border-ring">
        <Glyph name="search" size={16}/>
        <input id={searchId} aria-label={t("Find a requirement or course", "查找要求或课程")} placeholder={t("Course or requirement", "课号或要求名称")}
          type="search" value={query} onChange={event => search(event.target.value)}
          className="min-h-11 w-full min-w-0 border-0 bg-transparent p-0 text-control text-foreground"/>
      </label>
      <ChoiceSelect aria-label={selectLabel} value={filter} onValueChange={pickFilter} className="min-h-11 max-w-full text-control">
        <option value="all">{t("All statuses", "全部状态")}</option>
        <option value="unfinished">{t("Hide completed", "隐藏已完成")}</option>
        {(Object.keys(stateText) as Status[]).map(state =>
          <option key={state} value={state}>{stateText[state][zh ? 1 : 0]} ({stateCounts.get(state) ?? 0})</option>)}
      </ChoiceSelect>
    </div>
    {filtering && <div aria-live="polite" className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 pt-2 text-meta text-muted-foreground @min-[540px]:px-5">
      <span>{zh ? `匹配 ${direct.size} 项` : `${direct.size} matches`}</span>
      <Button size="sm" variant="ghost" type="button" className="min-h-11" onClick={() => {search("");pickFilter(view.remainingOnly ? "unfinished" : "all");}}>{t("Clear filters","清除筛选")}</Button>
    </div>}
    {nodes.length ? <div className="grid min-w-0 gap-2 px-2 pb-4 pt-2 @min-[540px]:px-5 @min-[540px]:pb-6">
      <div className="flex min-w-0 items-center justify-between gap-2 px-1">
        <h3 className="m-0 inline-flex min-w-0 items-center gap-2 text-control font-semibold">
          <Glyph name="list-tree" size={16}/>{t("Requirement tree","要求目录")}
        </h3>
        {(hasGroups || anyExpanded) && <Button type="button" variant="ghost" size="sm" className="min-h-11 shrink-0 gap-1.5 px-2 text-meta text-muted-foreground" onClick={toggleGroups}>
          <Glyph name={anyExpanded ? "chevron-up" : "chevron-down"} size={14}/>
          {anyExpanded ? t("Collapse all","收起全部") : t("Expand groups","展开分组")}
        </Button>}
      </div>
      <RuleForest nodes={nodes} program={program} view={view} openIds={openIds} toggle={toggle} matchingIds={filtering ? direct : null} filtering={filtering}/>
    </div> : <div role="status" className="grid min-w-0 justify-items-start gap-2 p-5">
      <strong className="text-card-title">{program.rules.length ? t("No matching requirements", "没有符合条件的要求") : t("No requirements in this report", "这份报告尚无要求")}</strong>
      {program.rules.length ? <Button variant="outline" size="sm" type="button" className="min-h-11" onClick={() => {search("");pickFilter("all");}}>{t("Show all requirements","显示全部要求")}</Button>
        : <Button variant="outline" size="sm" type="button" className="min-h-11" onClick={view.onReview}>{t("Review reports", "查看报告")}</Button>}
    </div>}
  </div></>;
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
};

function ForestJoint({ last, depth }: { last: boolean; depth: number }) {
  if (!depth) return null;
  return <span aria-hidden="true" className={styles.joint} data-last={last || undefined}/>;
}

function forestGutter(depth: number) {
  return depth ? styles.indent : "";
}

const markerIcon: Record<Exclude<Status, "remaining">, string> = {
  completed: "check", "in-progress": "clock3", planned: "calendar-days", unknown: "circle-help",
};

function StatusMark({state}: {state: Status}) {
  return <span aria-hidden="true" className={styles.marker} data-status={state}>
    {state !== "remaining" && <Glyph name={markerIcon[state]} size={14}/>}
  </span>;
}

function RuleTitle({title}: {title: string}) {
  const code = title.match(/^([A-Z][A-Z&]*(?: [A-Z][A-Z&]+)?\s+\d{3,5}(?:\.\d+)?[A-Z]?)\b/);
  return code ? <><strong>{code[0]}</strong>{title.slice(code[0].length)}</> : <>{title}</>;
}

function placementDetail(course: CourseOption, zh: boolean) {
  if (course.creditOrigin === "transfer") return zh ? "转学学分" : "Transfer credit";
  if (course.creditOrigin === "exam") return zh ? "考试学分" : "Exam credit";
  return [boardLabel(course, zh), course.term].filter(Boolean).join(" · ");
}

function ForestCourse({ course, rule, view }: { course: CourseOption; rule: RuleView; view: ExplorerProps }) {
  const zh = view.locale === "zh";
  const code = course.subject + " " + course.number;
  const placed = boardLabel(course, zh);
  const titleId = useId();
  const state = course.boardState;
  const known = state === "completed" || state === "in-progress" || state === "planned";
  const content = <>
    {known ? <StatusMark state={state}/> : <Glyph name="book-open" size={15}/>}
    <span className={styles.courseText}><strong>{code}</strong>
      {view.inspectCourse && <Glyph name="arrow-up-right" size={12}/>}
      {course.title && <span id={titleId} className={styles.courseTitle}>{course.title}</span>}
    </span>
  </>;
  const assignExisting = Boolean(course.assignExisting);
  const action = assignExisting ? (zh ? "关联此要求" : "Assign to requirement") : (zh ? "加入" : "Add");
  const addLabel = [action, code, assignExisting ? null : view.targetLabel].filter(Boolean).join(" ");
  return <div className={styles.course} data-status={known ? state : "option"}>
    {view.inspectCourse ? <button type="button" className={styles.courseLink} data-tree-nav="" aria-label={code}
      aria-describedby={course.title ? titleId : undefined} onClick={() => view.inspectCourse?.(course, rule.id)}>{content}</button>
      : <span className={styles.courseLink}>{content}</span>}
    {placed && <span className={styles.credit}>{placementDetail(course, zh)}</span>}
    {(!placed || assignExisting) && rule.status !== "completed" &&
      <Button type="button" variant="outline" size="sm" className={styles.add} aria-label={addLabel} title={addLabel}
        onClick={() => view.addCourse(course, rule.id)}><Glyph name="plus" size={13}/>{action}</Button>}
  </div>;
}

function RuleForest({ nodes, program, view, openIds, toggle, matchingIds, filtering }: RuleForestProps) {
  const zh = view.locale === "zh";
  const prefix = useId();
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const item of program.rules) {
      if (item.parentId !== null) result.set(item.parentId, (result.get(item.parentId) ?? 0) + 1);
    }
    return result;
  }, [program.rules]);

  function moveFocus(event: import("react").KeyboardEvent<HTMLUListElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !(event.target instanceof HTMLElement)) return;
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
      case "ArrowDown": target = controls[index + 1]; break;
      case "ArrowUp": target = controls[index - 1]; break;
      case "Home": target = controls[0]; break;
      case "End": target = controls[controls.length - 1]; break;
      case "ArrowRight":
        if (expanded === "false" && nodeId) toggle(nodeId);
        else if (expanded === "true") target = button.ownerDocument.getElementById(button.getAttribute("aria-controls") ?? "")?.querySelector<HTMLButtonElement>(nav);
        else return;
        break;
      case "ArrowLeft":
        if (expanded === "true" && nodeId) toggle(nodeId);
        else target = button.closest("li")?.parentElement?.closest("li")?.querySelector<HTMLButtonElement>(nav);
        break;
      default: return;
    }
    event.preventDefault();
    target?.focus();
  }

  function renderBranch({ rule, children }: TreeBranch, depth: number, last: boolean): ReactNode {
    const root = !depth;
    const expanded = openIds.has(rule.id);
    const active = filtering && Boolean(matchingIds?.has(rule.id));
    const childCount = counts.get(rule.id) ?? 0;
    const courses = rule.constraint ? [] : rule.courses;
    const name = shortGroupName(rule.title);
    const detailId = prefix + "-" + encodeURIComponent(rule.id);
    const headerId = detailId + "-h";
    const countLabel = childCount > 0
      ? zh ? `${childCount} 项子要求` : `${childCount} subrequirement${childCount === 1 ? "" : "s"}`
      : courses.length > 1 || (courses.length === 1 && !rule.condition)
        ? (zh ? `${courses.length} 门候选课` : `${courses.length} course option${courses.length === 1 ? "" : "s"}`) : "";
    // A report may still say "remaining" after the student adds a course locally.
    const scheduled = !expanded && !childCount ? courses.filter(item => boardLabel(item, zh)) : [];
    const distinguishReport = rule.source === "report" && courses.some(item => boardLabel(item, zh) && item.boardState !== rule.status);
    const firstPlacement = scheduled[0];
    const placementLabel = firstPlacement ? [
      courses.length > 1 ? firstPlacement.subject + " " + firstPlacement.number : "",
      firstPlacement.boardState === rule.status && !firstPlacement.creditOrigin && firstPlacement.term
        ? firstPlacement.term : placementDetail(firstPlacement, zh),
      scheduled.length > 1 ? (zh ? `另有 ${scheduled.length - 1} 门` : `+${scheduled.length - 1} more`) : "",
    ].filter(Boolean).join(" · ") : "";
    const showLookup = !rule.constraint && !childCount && !courses.length && rule.status !== "completed";
    const railInset = depth < 3 ? styles.railInset : styles.deepInset;
    const conditions = [rule.condition, rule.placeholder ? (zh ? "占位要求" : "Placeholder") : "", rule.constraint ? (zh ? "毕业条件" : "Constraint") : ""].filter(Boolean);
    const reportNotes = rule.evidence?.filter(Boolean) ?? [];
    const showProvenance = reportNotes.length > 0 || rule.assigned > 0 || rule.source === "estimate" || name !== rule.title || (!childCount && !courses.length);
    const source = rule.source === "report" ? (zh ? "BDP 报告" : "BDP report") : (zh ? "本站推算" : "Local estimate");
    const label = (distinguishReport ? "BDP " : "") + stateText[rule.status][zh ? 1 : 0];
    return (
      <li key={rule.id} data-tree-node={rule.id} className={`relative m-0 min-w-0 list-none ${forestGutter(depth)} ${root ? styles.root : styles.branch}`}>
        <ForestJoint last={last} depth={depth} />
        <div className={styles.rule} data-root={root || undefined} data-status={rule.status}
          data-match={active || undefined} data-evidence={expanded && showProvenance || undefined}>
          <button type="button" id={headerId} className={styles.row} data-tree-nav="" data-rule-id={rule.id}
            aria-expanded={expanded} aria-controls={detailId} onClick={() => toggle(rule.id)}>
            <StatusMark state={rule.status}/>
            <span className={styles.body}>
              <span className={styles.title}><RuleTitle title={name}/></span>
              {conditions.length > 0 && <span>{conditions.join(" · ")}</span>}
              {countLabel && <span>{countLabel}</span>}
              {placementLabel && <span className={styles.placement} data-status={firstPlacement?.boardState}>
                <Glyph name="calendar-days" size={13}/>{placementLabel}
              </span>}
              <span className={styles.badge}>{label}</span>
              {rule.source === "estimate" && <span>{zh ? "推算" : "Est."}</span>}
            </span>
            <Glyph name={expanded ? "chevron-down" : "chevron-right"} size={15}/>
          </button>
          {expanded && showProvenance && <details className={styles.notes}>
            <summary aria-label={source} title={source}><Glyph name="info" size={13}/></summary>
            <div>
              <strong>{source}{rule.assigned > 0 && (zh ? ` · 已关联 ${rule.assigned}` : ` · ${rule.assigned} assigned`)}</strong>
              {name !== rule.title && <p>{rule.title}</p>}
              {reportNotes.map((note, i) => <p key={i}>{note}</p>)}
            </div>
          </details>}
        </div>
        <div id={detailId} hidden={!expanded}>
          {expanded && <>
            {(children.length > 0 || courses.length > 0) && <ul aria-labelledby={headerId} className={`m-0 min-w-0 list-none p-0 ${railInset}`}>
              {children.map((branch, i) => renderBranch(branch, depth + 1, i === children.length - 1 && courses.length === 0))}
              {courses.map((course, i) => <li key={`course-${course.subject}-${course.number}-${i}`} className={`relative m-0 min-w-0 list-none ${forestGutter(depth + 1)}`}>
                <ForestJoint last={i === courses.length - 1} depth={depth + 1} />
                <ForestCourse course={course} rule={rule} view={view} />
              </li>)}
            </ul>}
            {(rule.constraint || showLookup) && <div className={`min-w-0 pb-2 pt-1 ${railInset}`}>
              {showLookup && view.renderChoices ? view.renderChoices(rule, program) :
                <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={view.onReview}><Glyph name="file-text" size={14} />{zh ? "查看报告" : "View report"}</Button>}
            </div>}
          </>}
        </div>
      </li>
    );
  }
  return <ul onKeyDown={moveFocus} aria-label={zh ? "学位要求目录" : "Degree requirement outline"} className="m-0 min-w-0 list-none p-0">
    {nodes.map((node, index) => renderBranch(node, 0, index === nodes.length - 1))}
  </ul>;
}
