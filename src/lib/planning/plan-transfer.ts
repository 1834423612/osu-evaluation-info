import {
  academicYear,
  planSchema,
  type Plan,
  type PlanCourse,
} from "./model.ts";
import { scenarioPlan, editScenario } from "./scenarios.ts";
import { clearActivePlan } from "./report-sources.ts";
import { pruneAllocations } from "./snapshots.ts";
import {
  courseCampus,
  placedCatalogEvidence,
  semesterCampusInfo,
  termOrder,
} from "./schedule.ts";
import { boardCourses, type BoardCourse } from "./workspace.ts";
import { studyStamp } from "./study-session.ts";
import { restoreAcademicYear } from "./year-management.ts";
import { browserStorage } from "../preferences/browser-storage.ts";

type Owner = string | null;
export type TransferScope =
  | { kind: "all" | "schedule" }
  | { kind: "term"; term: string }
  | { kind: "year"; year: number };
export type TransferRequest = {
  from: Owner;
  to: Owner;
  scope: TransferScope;
  cleanup?: "keep" | "moved" | "all";
};
type Issue =
  | "campus"
  | "protected"
  | "existing"
  | "group"
  | "settings"
  | "sections"
  | "record";
type Item = { term: string; course: string; issue?: Issue; at?: string };
type Moved = Map<string, { term: string; sectionKey: string | null }>;
type Schedule = Plan["schedule"];
type Group = NonNullable<Schedule["groups"]>[number];
const dated = /^(Autumn|Spring|Summer)20\d{2}$/;
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const label = (c: PlanCourse) =>
  c.subject && c.number ? c.subject + " " + c.number : (c.title ?? "");
const protectedRow = (r: BoardCourse) =>
  r.protectedRecord ||
  r.course.status !== "planned" ||
  !!(r.course.personalResult || r.course.bdpGrade || r.course.userStatus);
function visibleAndAlternatives(plan: Plan) {
  return boardCourses({
    ...plan,
    schedule: {
      ...plan.schedule,
      groups: plan.schedule.groups?.filter((g) => g.kind !== "alternatives"),
    },
  });
}
function covers(scope: TransferScope, term: string) {
  return (
    dated.test(term) &&
    (scope.kind === "term"
      ? term === scope.term
      : scope.kind === "year"
        ? academicYear(term) === scope.year
        : true)
  );
}
function nextId(target: Plan) {
  const used = new Set([
    ...target.documents.map((d) => d.id),
    ...target.semesters.flatMap((s) => s.courses.map((c) => c.id)),
    ...(target.schedule.groups?.map((g) => g.id) ?? []),
  ]);
  let n = 0;
  return () => {
    let id;
    do id = "transfer-" + ++n;
    while (used.has(id));
    used.add(id);
    return id;
  };
}

// Only a timetable crosses this boundary. No imported document, result,
// requirement link or confirmation from another plan may become evidence.
function mergeSchedule(
  source: Plan,
  target: Plan,
  scope: TransferScope,
  items: Item[],
  moved: Moved,
) {
  const result = structuredClone(target);
  const id = nextId(target);
  const rows = visibleAndAlternatives(source);
  const alternatives =
    source.schedule.groups?.filter((g) => g.kind === "alternatives") ?? [];
  const grouped = new Set(alternatives.flatMap((g) => g.courseIds));
  const byId = new Map(rows.map((r) => [r.course.id, r]));
  const occupied = visibleAndAlternatives(target);
  // Match an elective slot once, within its semester. A shared plan can
  // legitimately contain several unnamed or identically named electives.
  const slots = new Map<string, BoardCourse[]>();
  const held = new Map<string, BoardCourse>();
  const attempts = new Map<string, BoardCourse>();
  function remember(row: BoardCourse, term: string) {
    const course = label(row.course);
    const key = JSON.stringify([term, course]);
    if (row.course.kind === "placeholder") {
      const available = slots.get(key) ?? [];
      available.push(row);
      slots.set(key, available);
    } else {
      if (!held.has(course) || protectedRow(row)) held.set(course, row);
      attempts.set(key, row);
    }
  }
  for (const row of occupied) remember(row, row.term);
  function previousRow(row: BoardCourse, term: string) {
    const course = label(row.course);
    const key = JSON.stringify([term, course]);
    if (row.course.kind === "placeholder") return slots.get(key)?.pop();
    const previous = held.get(course);
    // Planned repeats may span terms, but never shadow transcript evidence.
    return row.course.repeated && previous && !protectedRow(previous)
      ? attempts.get(key)
      : previous;
  }
  const proofs = placedCatalogEvidence(source);
  const buckets = new Map<string, { rows: BoardCourse[]; group?: Group }[]>();
  function queue(term: string, rows: BoardCourse[], group?: Group) {
    if (!covers(scope, term)) return;
    const batch = buckets.get(term) ?? [];
    batch.push({ rows, group });
    buckets.set(term, batch);
  }
  for (const r of rows)
    if (!r.course.id || !grouped.has(r.course.id)) queue(r.term, [r]);
  for (const group of alternatives) {
    const term = group.term?.replaceAll(" ", "") ?? "";
    const members = group.courseIds.flatMap((key) => byId.get(key) ?? []);
    if (!covers(scope, term)) continue;
    if (members.length !== group.courseIds.length || members.length < 2) {
      items.push({
        term,
        course: group.title ?? members.map((r) => label(r.course)).join(" / "),
        issue: "group",
      });
    } else queue(term, members, group);
  }
  let doc = result.documents.find(
    (d) =>
      d.source === "manual" &&
      !target.programs.some((p) => p.documentId === d.id && p.reference),
  );
  for (const [term, batch] of [...buckets].sort(([a], [b]) =>
    termOrder(a, b),
  )) {
    const home = semesterCampusInfo(source, term);
    const dest = semesterCampusInfo(target, term);
    const used =
      occupied.some((r) => r.term === term) ||
      target.schedule.sectionChoices?.[term] ||
      target.schedule.groups?.some((g) => g.term?.replaceAll(" ", "") === term);
    const fixed =
      used || dest.source === "selected" || dest.source === "semester";
    const campusConflict =
      home.source === "conflict" ||
      dest.source === "conflict" ||
      (fixed && dest.campus !== home.campus);
    let placed = 0;
    for (const { rows, group } of batch) {
      const issue = rows
        .map((r): Item | undefined => {
          const course = label(r.course);
          if (protectedRow(r)) return { term, course, issue: "record" };
          const previous = previousRow(r, term);
          if (
            r.course.kind === "course" &&
            (!r.course.subject || !r.course.number)
          )
            return { term, course, issue: "record" };
          if (previous)
            return {
              term,
              course,
              at: previous.term,
              issue: protectedRow(previous) ? "protected" : "existing",
            };
          if (campusConflict) return { term, course, issue: "campus" };
          const existing = target.schedule.sectionChoices?.[term]?.[course];
          if (
            r.course.kind === "course" &&
            existing?.length &&
            !same(existing, source.schedule.sectionChoices?.[term]?.[course])
          )
            return { term, course, issue: "sections" };
        })
        .find(Boolean);
      if (issue) {
        items.push(issue);
        if (group)
          for (const r of rows)
            if (label(r.course) !== issue.course)
              items.push({ term, course: label(r.course), issue: "group" });
        continue;
      }
      if (!doc) {
        doc = {
          id: id(),
          source: "manual",
          auditMode: "unknown",
          pdfOrigin: "export",
          catalogTerm: null,
        };
        result.documents.push(doc);
      }
      if (!placed) {
        const year = academicYear(term);
        if (result.schedule.removedYears?.[year]) {
          result.schedule = restoreAcademicYear(result, year).schedule;
          if (result.schedule.removedYears?.[year])
            throw Error("transfer_limit");
        }
        const sch = result.schedule;
        sch.terms = [...new Set([...sch.terms, term])].sort(termOrder);
        if (!fixed && (home.campus !== dest.campus || home.selected))
          (sch.campuses ??= {})[term] = home.campus;
        const prefs = source.schedule.simulationPreferences?.[term];
        const retained = sch.simulationPreferences?.[term];
        if (prefs && !retained)
          (sch.simulationPreferences ??= {})[term] = prefs;
        if (prefs && retained && !same(prefs, retained))
          items.push({ term, course: "", issue: "settings" });
      }
      const courseIds: string[] = [];
      for (const r of rows) {
        const c = r.course;
        const next = id();
        courseIds.push(next);
        const manual = r.source?.source === "manual";
        const course = label(c);
        const campus = courseCampus(source, c, term);
        const proof = c.id ? proofs.get(c.id) : undefined;
        const valid =
          proof?.term === term && proof.campus === campus ? proof : undefined;
        const unchanged =
          (r.semester.term ?? c.term)?.replaceAll(" ", "") === term;
        const estimate = c.pathwayEstimate;
        const record: PlanCourse = {
          id: next,
          documentId: doc.id,
          subject: c.subject,
          number: c.number,
          title: c.title,
          kind: c.kind,
          ...(c.repeated && { repeated: true }),
          credits:
            valid?.hours ??
            (manual && unchanged && !c.catalogPlacement ? c.credits : null),
          status: "planned",
          page: null,
          evidenceRole: c.kind === "course" ? "observation" : "unknown",
          ...(manual &&
            unchanged && { section: c.section, session: c.session }),
          ...(valid
            ? { catalogPlacement: valid }
            : campus === home.campus
              ? {}
              : { draftCampus: { term, homeCampus: home.campus, campus } }),
          ...(estimate?.term === term &&
            estimate.campus === campus && { pathwayEstimate: estimate }),
          ...(c.studySuggestion?.term === term && {
            credits: null,
            studySuggestion: {
              kind: c.studySuggestion.kind,
              term,
              observedTerm: c.studySuggestion.observedTerm,
            },
          }),
        };
        let semester = result.semesters.find(
          (s) =>
            s.documentId === doc!.id &&
            s.term === term &&
            s.courses.length < 100,
        );
        if (!semester) {
          semester = {
            documentId: doc.id,
            term,
            reportedCredits: null,
            creditOrigin: "unknown",
            courses: [],
          };
          result.semesters.push(semester);
        }
        semester.courses.push(record);
        const choices = source.schedule.sectionChoices?.[term]?.[course];
        if (choices?.length && c.kind === "course") {
          const selected = (result.schedule.sectionChoices ??= {});
          (selected[term] ??= {})[course] = choices;
        }
        if (c.kind === "course") remember(r, term);
        const item = { term, course };
        items.push(item);
        if (c.id)
          moved.set(c.id, {
            term,
            sectionKey: c.kind === "course" ? course : null,
          });
        placed++;
      }
      if (group)
        (result.schedule.groups ??= []).push({
          id: id(),
          kind: "alternatives",
          term,
          title: group.title,
          courseIds,
          selectedCourseId: group.selectedCourseId
            ? courseIds[group.courseIds.indexOf(group.selectedCourseId)]
            : null,
        });
    }
  }
  if (items.some((r) => !r.issue)) result.reviewed = false;
  return result;
}

// A transfer is one workspace write. Only rows accepted by the merge
// contribute to cleanup. Legacy rows without IDs cannot be safely removed.
function removeTransferred(plan: Plan, moved: Moved) {
  const schedule = structuredClone(plan.schedule);
  for (const { term, sectionKey } of moved.values()) {
    const choices = schedule.sectionChoices?.[term];
    if (choices && sectionKey) delete choices[sectionKey];
  }
  if (schedule.groups)
    schedule.groups = schedule.groups
      .filter(
        (g) =>
          g.kind !== "alternatives" || !g.courseIds.some((id) => moved.has(id)),
      )
      .map((g) => {
        if (g.credits)
          for (const id of Object.keys(g.credits))
            if (moved.has(id)) delete g.credits[id];
        return g;
      });
  return pruneAllocations({
    ...plan,
    schedule,
    reviewed: false,
    semesters: plan.semesters.map((s) => ({
      ...s,
      courses: s.courses.filter((c) => !c.id || !moved.has(c.id)),
    })),
  });
}

export function deletePlan(workspace: Plan, id: Owner): Plan {
  if (id === null) return clearActivePlan(workspace);
  if (!workspace.scenarios?.some((s) => s.id === id))
    throw Error("plan_removed");
  return planSchema.parse({
    ...workspace,
    scenarios: workspace.scenarios.filter((s) => s.id !== id),
  });
}

export function previewTransfer(workspace: Plan, request: TransferRequest) {
  const { from, to, scope, cleanup = "keep" } = request;
  if (
    !["keep", "moved", "all"].includes(cleanup) ||
    (scope.kind === "all" && cleanup === "moved") ||
    from === to ||
    from === "" ||
    to === "" ||
    (scope.kind === "term" && !dated.test(scope.term)) ||
    (scope.kind === "year" &&
      (!Number.isInteger(scope.year) ||
        scope.year < 1999 ||
        scope.year > 2099)) ||
    !["term", "year", "schedule", "all"].includes(scope.kind)
  )
    throw Error("transfer_invalid");
  const before = planSchema.parse(workspace);
  const source = scenarioPlan(before, from);
  const target = scenarioPlan(before, to);
  const items: Item[] = [];
  const moved: Moved = new Map();
  const next =
    scope.kind === "all"
      ? source
      : mergeSchedule(source, target, scope, items, moved);
  let after = editScenario(before, to, () => next);
  const changed =
    !same(before, after) &&
    (scope.kind === "all" || items.some((i) => !i.issue));
  if (!changed) after = before;
  else if (cleanup === "all") after = deletePlan(after, from);
  else if (cleanup === "moved" && moved.size)
    after = editScenario(after, from, (p) => removeTransferred(p, moved));
  return { before, after, request, items, changed, movedCount: moved.size };
}
export type TransferPreview = ReturnType<typeof previewTransfer>;
// Compare inside the shared mutation lock. A rebase of a whole-plan replacement
// could otherwise silently discard a concurrent source or destination change.
export function confirmTransfer(
  preview: TransferPreview,
  current: Plan | null,
  undo = false,
) {
  if (
    !current ||
    !same(undo ? preview.after : preview.before, planSchema.parse(current))
  )
    throw Error("transfer_stale");
  if (!preview.changed) throw Error("transfer_empty");
  return planSchema.parse(undo ? preview.before : preview.after);
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const choiceKey = (account: Owner) =>
  "course-atlas:planning-choice:v1:" + studyStamp([account]);
export function planChoice(
  plan: Plan,
  account: Owner,
  params: URLSearchParams,
  store?: Pick<Store, "getItem">,
) {
  try {
    const id =
      params.has("plan") || params.has("term")
        ? params.get("plan")
        : (store ?? browserStorage()).getItem(choiceKey(account));
    return plan.scenarios?.some((s) => s.id === id) ? id : null;
  } catch {
    return null;
  }
}
export function rememberPlanChoice(account: Owner, id: Owner, store?: Store) {
  try {
    const storage = store ?? browserStorage();
    if (id) storage.setItem(choiceKey(account), id);
    else storage.removeItem(choiceKey(account));
  } catch {
    /* The current tab still works without preference storage. */
  }
}
