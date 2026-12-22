import type { Plan } from "../planning/model.ts";
import {
  academicRows,
  disputedAttempts,
} from "../planning/academic-evidence.ts";
import { placedCatalogEvidence, termOrder } from "../planning/schedule.ts";
import { boardCourses } from "../planning/workspace.ts";
import type { PathwayItem, PathwayTerm } from "./pathway-schedule.ts";

export type CourseStatus = "completed" | "planned" | "missing" | "pending";
type RecordState =
  | "completed"
  | "in-progress"
  | "planned"
  | "credit"
  | "unassigned"
  | "conflict"
  | "unknown"
  | "reserved";
type Actual = {
  code: string;
  term: string;
  state: RecordState;
  credits: number | null;
  survey: boolean;
};
type Target = { term: string; item: PathwayItem; members?: string[] };
type Route = "exact" | "survey" | "equivalent" | "combination" | "option";
type Placement = {
  via: Route;
  records: Actual[];
  needed?: string[];
  shared?: string[];
};

const undated = (term: string) => term === "credit" || term === "unassigned";
const rank = (a: Actual) =>
  a.state === "completed"
    ? 0
    : a.state === "in-progress"
      ? 1
      : a.state === "planned"
        ? 2
        : 3;

function personalCourses(plan: Plan) {
  const conflicts = disputedAttempts(plan);
  const proof = placedCatalogEvidence(plan);
  const survey = new Set(
    (plan.schedule.groups ?? []).flatMap((g) =>
      g.kind === "alternatives" &&
      g.title === "University Survey" &&
      g.selectedCourseId
        ? [g.selectedCourseId]
        : [],
    ),
  );
  const slots: Actual[] = [];
  for (const { term, course: c, result } of boardCourses(plan)) {
    if (result?.conflict)
      conflicts.add(c.subject + " " + c.number + "|" + term);
    if (c.kind === "placeholder" && c.status === "planned" && !undated(term))
      slots.push({
        code: c.title ?? "",
        term,
        state: "reserved",
        credits: null,
        survey: false,
      });
  }
  // Use the same attempt boundaries as progress and workload. An audit echo
  // cannot lend its completion to a different term on the planning board.
  const actual = new Map<string, Actual>();
  for (const { term, course: c } of academicRows(plan, conflicts, "workload")) {
    if (
      !c.subject ||
      !c.number ||
      ["failed", "dropped", "withdrawn"].includes(c.status) ||
      c.userStatus === "withdrawn-w" ||
      c.userStatus === "dropped-no-w"
    )
      continue;
    const code = c.subject + " " + c.number,
      key = code + "|" + term;
    let state: RecordState;
    if (term === "credit") state = "credit";
    else if (conflicts.has(key)) state = "conflict";
    else if (c.studySuggestion) state = "unknown";
    else if (c.status === "completed") state = "completed";
    else if (term === "unassigned") state = "unassigned";
    else if (c.status === "planned" || c.status === "in-progress")
      state = c.status;
    else state = "unknown";
    const credits =
      state === "planned"
        ? c.id && proof.get(c.id)?.term === term
          ? proof.get(c.id)!.hours
          : null
        : state === "completed" || state === "in-progress"
          ? c.credits
          : null;
    const row = {
      code,
      term,
      state,
      credits,
      survey: !!c.id && survey.has(c.id),
    };
    const prior = actual.get(key);
    if (!prior || rank(row) < rank(prior)) actual.set(key, row);
  }
  return [...actual.values(), ...slots];
}

// A split University Survey is one requirement, even though both course
// registrations must still be counted in the semester workload.
function requirements({ term, items }: PathwayTerm): Target[] {
  const survey = items.filter(
    (item) => item.survey && !item.reserved && !item.transfer,
  );
  const split =
    survey.length > 1 &&
    (survey.every((c) => c.credits === 0.5) ||
      survey.every((c) => c.group && c.group === survey[0].group));
  return items.flatMap((item): Target[] => {
    if (!split || !survey.includes(item)) return [{ term, item }];
    if (item !== survey[0]) return [];
    const members = survey.map((c) => c.code);
    return [
      {
        term,
        members,
        item: {
          ...item,
          group: undefined,
          code: members.join(" + "),
          title: "University Survey",
          matches: survey.find((c) => c.matches)?.matches,
          credits: survey.reduce((n, c) => n + c.credits, 0),
        },
      },
    ];
  });
}

function routes({ item, members }: Target, surveyCodes: string[]) {
  const alternatives: { via: Route; codes: string[] }[] = [];
  if (item.reserved || item.transfer || item.group) return alternatives;
  const rules = item.matches;
  const add = (via: Route, codes: string[]) => {
    if (
      codes.length &&
      !codes.includes(item.code) &&
      new Set(codes).size === codes.length
    )
      alternatives.push({ via, codes });
  };
  if (item.survey || rules?.survey) {
    if (members) add(item.replacement ? "survey" : "exact", members);
    const paired = [
      ...(rules?.planning ?? []),
      ...(rules?.combinations ?? []),
    ].filter((c) => c.length > 1);
    const parts = new Set([...(members ?? []), ...paired.flat()]);
    for (const c of [
      ...surveyCodes,
      ...(rules?.survey ?? []),
      ...item.options,
    ]) {
      if (!parts.has(c)) add("survey", [c]);
    }
    for (const codes of paired) add("survey", codes);
    return alternatives;
  }
  for (const c of rules?.equivalents ?? []) add("equivalent", [c]);
  if (item.replacement === "official") add("equivalent", [item.original]);
  for (const codes of rules?.combinations ?? []) add("combination", codes);
  for (const codes of rules?.planning ?? []) add("option", codes);
  for (const c of [item.original, ...item.options]) add("option", [c]);
  return alternatives;
}

function allocate(targets: Target[], actual: Actual[]) {
  const free = new Set(actual.filter((r) => r.state !== "reserved"));
  const pairs = new Map<Target, Placement>();
  const assign = (target: Target, match: Placement) => {
    for (const r of match.records) free.delete(r);
    pairs.set(target, match);
  };
  // Reserve exact codes for their own slots before considering any substitutions.
  // For a repeated target retain same-semester matches before assigning a move.
  for (const priority of [0, 1, 2, 3]) {
    for (const sameTerm of [true, false]) {
      for (const target of targets) {
        if (target.item.reserved || pairs.has(target)) continue;
        for (const r of free) {
          if (
            r.code !== target.item.code ||
            rank(r) !== priority ||
            (sameTerm && r.term !== target.term)
          )
            continue;
          assign(target, {
            records: [r],
            via:
              target.item.survey && target.item.original !== r.code
                ? "survey"
                : "exact",
          });
          break;
        }
      }
    }
  }
  const surveyCodes = actual
    .filter((r) => r.survey && (r.credits === null || r.credits >= 1))
    .map((r) => r.code);
  const remaining = targets
    .filter((t) => !pairs.has(t))
    .map((t) => ({ target: t, choices: routes(t, surveyCodes) }));
  const sorted = [...free].sort((a, b) => rank(a) - rank(b));
  // A single course can be offered against several requirements. Resolve
  // independent choices first. With no unique allocation, flag every affected
  // slot for review instead of awarding the course to the first row.
  for (const via of [
    "exact",
    "survey",
    "equivalent",
    "combination",
    "option",
  ] as const) {
    const candidates = remaining.flatMap(({ target, choices }) =>
      pairs.has(target)
        ? []
        : choices.flatMap((choice) => {
            if (choice.via !== via) return [];
            const records = choice.codes.flatMap(
              (code) =>
                sorted.find((r) => free.has(r) && r.code === code) ?? [],
            );
            return records.length === choice.codes.length
              ? [{ target, records }]
              : [];
          }),
    );
    const claims = new Map<Actual, Set<Target>>();
    for (const { target, records } of candidates)
      for (const r of records) {
        if (!claims.has(r)) claims.set(r, new Set());
        claims.get(r)!.add(target);
      }
    // Releasing unused alternatives can make another assignment unambiguous.
    for (let progress = true; progress;) {
      progress = false;
      for (const { target, records } of candidates) {
        if (pairs.has(target) || records.some((r) => claims.get(r)!.size > 1))
          continue;
        assign(target, { via, records });
        for (const set of claims.values()) set.delete(target);
        progress = true;
      }
    }
    for (const { target, records } of candidates) {
      if (pairs.has(target)) continue;
      const shared = records
        .filter((r) => claims.get(r)!.size > 1)
        .map((r) => r.code);
      for (const r of records) free.delete(r);
      pairs.set(target, { via, records: [], shared });
    }
  }
  for (const { target, choices } of remaining) {
    if (pairs.has(target)) continue;
    for (const { via, codes } of choices) {
      if (codes.length < 2) continue;
      const records = codes.flatMap(
        (code) => sorted.find((r) => free.has(r) && r.code === code) ?? [],
      );
      if (!records.length) continue;
      assign(target, {
        records,
        via,
        needed: codes.filter((code) => !records.some((r) => r.code === code)),
      });
      break;
    }
  }
  return pairs;
}

function status(item: PathwayItem, match: Placement | undefined): CourseStatus {
  if (!match) return item.reserved || item.transfer ? "pending" : "missing";
  if (
    match.needed ||
    match.shared ||
    match.via === "option" ||
    match.records.some((r) => rank(r) === 3)
  )
    return "pending";
  if (match.via === "survey") return "planned";
  return match.records.every((r) => r.state === "completed")
    ? "completed"
    : "planned";
}

export function comparePlan(terms: PathwayTerm[], plan: Plan) {
  const targets = terms.flatMap(requirements);
  const actual = personalCourses(plan),
    pairs = allocate(targets, actual);
  const courses = targets.map((target) => {
    const pair = pairs.get(target),
      records = pair?.records ?? [];
    return {
      ...target,
      records,
      via: pair?.via,
      needed: pair?.needed,
      shared: pair?.shared,
      status: status(target.item, pair),
      moved: records.some(
        (r) => rank(r) < 3 && !undated(r.term) && r.term !== target.term,
      ),
    };
  });
  const used = new Set(courses.flatMap((c) => c.records));
  const extras = actual.filter((r) => !used.has(r));
  const keys = new Set([
    ...terms.map((t) => t.term),
    ...actual.map((r) => r.term).filter((term) => !undated(term)),
  ]);
  const semesters = [...keys].sort(termOrder).map((term) => {
    const personal = actual.filter((r) => r.term === term);
    const target = terms.find((t) => t.term === term);
    const planned = target?.items ?? [];
    const same = courses.filter(
      (c) => c.term === term && c.records.some((r) => r.term === term),
    );
    return {
      term,
      load: target?.load ?? 0,
      plannedCount: planned.length,
      actualCount: personal.length,
      hours: personal.reduce((n, r) => n + (r.credits ?? 0), 0),
      unknown: personal.filter((r) => r.credits === null).length,
      reserved: planned.filter((i) => i.reserved || i.transfer).length,
      both: same.map((c) => c.item.code),
      onlyPlan: courses
        .filter((c) => c.term === term && !c.records.length)
        .map((c) => c.item.code),
      onlyMe: extras.filter((r) => r.term === term).map((r) => r.code),
      incoming: courses
        .filter((c) => c.term !== term)
        .flatMap((c) =>
          c.records.filter((r) => r.term === term).map((r) => r.code),
        ),
      outgoing: courses
        .filter((c) => c.moved && c.term === term)
        .map((c) => c.item.code),
    };
  });
  return { courses, extras, terms: semesters };
}
export type PlanComparison = ReturnType<typeof comparePlan>;
export function matchTerms(terms: PathwayTerm[], plan: Plan) {
  return comparePlan(terms, plan).terms;
}
