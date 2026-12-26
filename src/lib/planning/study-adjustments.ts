import { studyPlanStamp, studyStamp } from "./study-session.ts";
import { visitReview } from "./campus-feasibility.ts";
import type { StudyInput, StudyPlan, Proposal } from "./reference-solver.ts";
import type { Campus, Requisite } from "./reference-model.ts";
import {
  academicCampus,
  recordedSemesterCampus,
  staleDraftScope,
  semesterCampus,
} from "./schedule.ts";
import { semesterCatalogCode } from "./simulation.ts";
import { referenceCoverages } from "./reference-coverage.ts";
import { minimums, sameReference } from "./reference-plan.ts";
import { campusIndex, exactHours } from "./study-campus.ts";
import { previewStudy } from "./study-draft-move.ts";
import { academicRows } from "./academic-evidence.ts";
import {
  individualConsent,
  restrictedToAnotherProgram,
  specialExperience,
} from "./degree-fit.ts";

export type StudyConflictReason =
  | "pinned_conflict"
  | "earlier_prerequisite"
  | "locked_load"
  | "credit_regression"
  | "degree_regression"
  | "campus_policy"
  | "gap_regression"
  | "stale";
type Repair = "unlock" | "later" | "different_campus" | "recompute";
const repairs: Record<StudyConflictReason, Repair[]> = {
  pinned_conflict: ["unlock", "recompute"],
  earlier_prerequisite: ["later", "recompute"],
  locked_load: ["later", "unlock"],
  credit_regression: ["recompute"],
  degree_regression: ["recompute"],
  campus_policy: ["different_campus", "unlock"],
  gap_regression: ["recompute"],
  stale: ["recompute"],
};
export class StudyConflict extends Error {
  readonly reason: StudyConflictReason;
  readonly reasons: string[];
  readonly options: Repair[];
  readonly conflicts: { term: string; courses: string[] }[];
  constructor(
    input: StudyInput,
    p: StudyPlan,
    edits: StudyEdit[],
    reason: StudyConflictReason = "pinned_conflict",
  ) {
    super("study_conflict");
    this.reason = reason;
    this.options = repairs[reason].slice();
    const visit =
      reason === "campus_policy" ? visitReview(input, p) : undefined;
    this.reasons = [
      ...new Set([
        reason,
        ...(visit?.reasons ?? []),
        ...p.gaps.map((g) => g.kind),
      ]),
    ];
    this.conflicts = visit
      ? [{ term: visit.term, courses: visit.courses }]
      : edits.map((e) => {
          const courses = e.kind === "pool" ? e.codes : [e.code];
          const term =
            "term" in e
              ? e.term
              : (p.picks.find((x) => courses.includes(x.code))?.term ?? "");
          return { term, courses: [...courses] };
        });
  }
}
export type StudyEdit =
  | { kind: "pool"; path: string; codes: string[] }
  | { kind: "place"; code: string; term: string; campus: Campus; from: string }
  | { kind: "term"; code: string; term: string }
  | { kind: "campus"; code: string; campus: Campus }
  | { kind: "draft"; code: string; term: string };

export type StudyItem = {
  code: string;
  title?: string;
  hours: number | null;
  published: boolean;
  disabled?: "used" | "unavailable" | "restricted";
};
export type StudyPool = {
  path: string;
  title: string;
  active: string[];
  items: StudyItem[];
  hours: number;
  count: number;
  theme: boolean;
  official: boolean;
  exactHours: boolean;
  exactCount: boolean;
};

const amount = (p: Proposal) => p.credits ?? p.estimatedHours ?? 0;
const within = (path: string, group: string) =>
  path === group || path.startsWith(group + ".");

// Display the audit's own alternatives. Never flatten an AND branch into a
// pick-one list, or treat an unrelated course with the same prefix as eligible.
export function studyPools(input: StudyInput, preview: StudyPlan) {
  const index = campusIndex(input);
  const nodes = new Map(input.tree.nodes.map((n) => [n.path, n]));
  const children = new Map<string, typeof input.tree.nodes>();
  for (const n of nodes.values())
    if (n.parent) {
      const list = children.get(n.parent) ?? [];
      list.push(n);
      children.set(n.parent, list);
    }
  const held = new Set(
    academicRows(input.plan, undefined, "workload").map(
      ({ course: c }) => c.subject + " " + c.number,
    ),
  );
  const taken = new Set(preview.picks.map((p) => p.code));
  const result = new Map<string, StudyPool>();
  for (const pick of preview.picks) {
    if (result.has(pick.code)) continue;
    const leaf = nodes.get(pick.path);
    const parent = leaf?.parent && nodes.get(leaf.parent);
    const siblings = parent && children.get(parent.path);
    const tag = /^degree\/(F[1-7]|T[1-8]|CIV)$/.exec(pick.path)?.[1];
    const theme = !!tag?.startsWith("T");
    const group =
      parent &&
      siblings &&
      !minimums(parent).all &&
      !parent.check &&
      !parent.options.length &&
      siblings.length > 1 &&
      siblings.every(
        (n) =>
          !children.has(n.path) &&
          !n.check &&
          n.rules.some((r) => r.kind === "course"),
      )
        ? parent
        : leaf;
    if (!tag && (!group || group.check || minimums(group).restricted)) continue;
    const path = group?.path ?? pick.path;
    const picks = preview.picks.filter((p) => within(p.path, path));
    const active = picks.map((p) => p.code);
    const limits = group && minimums(group);
    const banned = new Set<string>();
    for (let n = group; n; n = n.parent ? nodes.get(n.parent) : undefined)
      for (const c of n.excluded) banned.add(c);
    const leaves = group
      ? group === leaf
        ? [group]
        : children.get(group.path)!
      : [];
    const unresolved = new Set(leaves.flatMap((n) => n.unresolved));
    const pool = tag
      ? [...index.offerings]
          .filter(([, rows]) =>
            [...rows.values()].some((r) => r?.tags?.includes(tag)),
          )
          .map(([code]) => code)
      : leaves.flatMap((n) =>
          [...n.options, ...n.unresolved].filter(
            (c) => !n.excluded.includes(c) && !banned.has(c),
          ),
        );
    if (pool.length <= active.length) continue;
    const items: StudyItem[] = [];
    for (const code of new Set(pool)) {
      const rows = preview.terms.flatMap(({ term }) =>
        index.candidates(code, term),
      );
      const row = rows[0];
      const hours = exactHours(row);
      if (
        tag &&
        (!row ||
          !hours ||
          rows.some(
            (r) =>
              !r.tags?.includes(tag) ||
              exactHours(r) !== hours ||
              individualConsent(r) ||
              specialExperience(r) ||
              restrictedToAnotherProgram(r, input.tree.program),
          ) ||
          (theme
            ? row.tags?.includes("CIV") ||
              !(
                hours === 3 ||
                (hours === 4 && row.tags?.some((t) => /^H[1-4]$/.test(t)))
              )
            : hours < (tag === "F5" ? 4 : 3))) &&
        !active.includes(code)
      )
        continue;
      const disabled =
        held.has(code) || (taken.has(code) && !active.includes(code))
          ? "used"
          : unresolved.has(code) || !row || !hours
            ? "unavailable"
            : /H$/.test(code) && !input.options.honors
              ? "restricted"
              : undefined;
      items.push({
        code,
        title: row?.title,
        hours,
        published: rows.some((r) =>
          preview.terms.some((t) => t.term === r.term),
        ),
        disabled,
      });
    }
    if (!items.some((i) => !i.disabled && !active.includes(i.code))) continue;
    const matched = new Set(
      preview.matched.filter((m) => within(m.path, path)).map((m) => m.code),
    );
    const earned = items.reduce(
      (sum, i) => sum + (matched.has(i.code) ? (i.hours ?? 0) : 0),
      0,
    );
    const hours = theme
      ? 4
      : limits?.credits
        ? Math.max(0, limits.credits - earned)
        : tag
          ? Math.min(3, amount(pick))
          : 0;
    const count = Math.max(
      1,
      Math.max(limits?.courses ?? 0, limits?.children ?? 0) - matched.size,
    );
    const choice: StudyPool = {
      path,
      title: group?.title ?? tag!,
      active,
      items,
      hours,
      count,
      theme,
      official: !!group,
      exactHours: !!limits?.exactCredits,
      exactCount: !!(limits?.exactCourses || limits?.exactChildren),
    };
    for (const p of picks) result.set(p.code, choice);
  }
  return result;
}

export function fitsPool(pool: StudyPool, items: StudyItem[]) {
  const hours = items.reduce((sum, i) => sum + (i.hours ?? 0), 0);
  if (
    !items.length ||
    items.some((i) => i.disabled) ||
    new Set(items.map((i) => i.code)).size !== items.length
  )
    return false;
  if (pool.theme)
    return items.length === 1
      ? hours === 4
      : items.length === 2 &&
          hours === 6 &&
          new Set(items.map((i) => i.code.split(" ")[0])).size === 2;
  return (
    (pool.exactHours ? hours === pool.hours : hours >= pool.hours) &&
    (pool.exactCount ? items.length === pool.count : items.length >= pool.count)
  );
}

// Shortcuts are computed from the same eligible pool as the manual picker.
// A bounded sample never limits search or manual selection of the full pool.
export function studyBundles(pool: StudyPool, query: string) {
  const items = pool.items.filter((i) => !i.disabled && i.hours);
  const matches = (i: StudyItem) =>
    (i.code + " " + (i.title ?? ""))
      .toLowerCase()
      .replaceAll(/\s/g, "")
      .includes(query);
  const bundles: StudyItem[][] = [];
  let branches = 0;
  function extend(selected: StudyItem[], start: number) {
    if (fitsPool(pool, selected)) {
      if (
        selected.length > 1 &&
        selected.some((i) => !pool.active.includes(i.code)) &&
        selected.some(matches) &&
        !selected.some((_, n) =>
          fitsPool(
            pool,
            selected.filter((_, i) => i !== n),
          ),
        )
      )
        bundles.push(selected);
      return;
    }
    if (
      selected.length >=
      (pool.theme
        ? 2
        : Math.min(8, Math.max(3, pool.active.length, pool.count)))
    )
      return;
    for (let i = start; i < items.length; i++) {
      if (++branches > 3000 || bundles.length >= 60) return;
      extend([...selected, items[i]], i + 1);
    }
  }
  items.sort((a, b) => Number(matches(b)) - Number(matches(a)));
  extend([], 0);
  return bundles;
}

export function updateEdits(
  edits: StudyEdit[],
  edit: StudyEdit,
  pool?: StudyPool,
) {
  // Keep the old pool argument for callers. A changed pool may conflict
  // with a placement but must never silently remove the placement.
  void pool;
  if (edit.kind === "pool")
    return [
      ...edits.filter((e) => e.kind !== "pool" || e.path !== edit.path),
      edit,
    ];
  const prior = edits.filter((e) => e.kind !== "pool" && e.code === edit.code);
  const keep = edits.filter((e) => e.kind === "pool" || e.code !== edit.code);
  if (edit.kind === "term" || edit.kind === "campus") {
    const place = prior.find((e) => e.kind === "place");
    const term =
      edit.kind === "term"
        ? edit.term
        : (place?.term ?? prior.find((e) => e.kind === "term")?.term);
    const campus =
      edit.kind === "campus"
        ? edit.campus
        : (place?.campus ?? prior.find((e) => e.kind === "campus")?.campus);
    if (term && campus)
      return [
        ...keep,
        {
          kind: "place" as const,
          code: edit.code,
          term,
          campus,
          from: place?.from ?? term,
        },
      ];
  }
  return [...keep, edit];
}

// Reopening a saved plan can legitimately produce zero new picks. Match
// one dated record and its actual campus. A profile default is no proof.
function savedPlacements({ plan }: StudyInput) {
  return academicRows(plan, undefined, "workload").flatMap(
    ({ course, term, semester }) => {
      if (
        !/^(Spring|Summer|Autumn)20\d{2}$/.test(term) ||
        course.kind !== "course" ||
        !["planned", "in-progress", "completed"].includes(course.status) ||
        staleDraftScope(plan, course, term, semesterCampus(plan, term))
      )
        return [];
      const recorded =
        recordedSemesterCampus(plan, term) ||
        (course.status !== "planned" && semester.campus) ||
        (course.personalResult?.term === term && course.personalResult.campus);
      const campus = recorded
        ? academicCampus(plan, course, term, semester)
        : undefined;
      return [
        {
          course,
          code: course.subject + " " + course.number,
          term: semesterCatalogCode(term),
          campus,
        },
      ];
    },
  );
}

function savedPoolPaths(
  { plan, tree }: StudyInput,
  placed: ReturnType<typeof savedPlacements>,
) {
  const program = plan.programs.find((p) => sameReference(p, tree));
  if (!program) return [];
  const cover = referenceCoverages(plan, program.id);
  const paths = new Map(
    plan.requirements
      .filter(
        (r) =>
          r.programId === program.id && r.documentId === program.documentId,
      )
      .map((r) => [r.id, r.referenceRule?.path]),
  );
  const results: { code: string; path: string }[] = [];
  for (const { course, code } of placed) {
    const hint = course.studySuggestion?.intent;
    if (
      hint &&
      hint.edition === tree.edition &&
      hint.programId === tree.program.id &&
      hint.versionId === tree.version.id &&
      hint.treeId === tree.version.treeId &&
      tree.nodes.some((n) => n.path === hint.path && n.options.includes(code))
    )
      results.push({ code, path: hint.path });
    for (const link of plan.allocations) {
      if (!link.confirmed || link.courseId !== course.id) continue;
      const path = paths.get(link.requirementId);
      if (
        path &&
        cover.get(link.requirementId)?.courses.some((c) => c.id === course.id)
      )
        results.push({ code, path });
    }
  }
  return results;
}

// A draft concerns a separately replayed existing record. The solver
// must never satisfy its pin by adding a second copy of the course.
export function validatesLocks(
  input: StudyInput,
  preview: Pick<StudyPlan, "picks" | "gaps">,
): boolean {
  let existing: ReturnType<typeof savedPlacements> | undefined;
  let paths: ReturnType<typeof savedPoolPaths> | undefined;
  const saved = () => (existing ??= savedPlacements(input));
  for (const e of input.options.adjustments ?? []) {
    if (e.kind === "draft") continue;
    if (e.kind === "pool") {
      const picks = preview.picks.filter((p) => within(p.path, e.path));
      if (
        !e.codes.length ||
        new Set(e.codes).size !== e.codes.length ||
        new Set(picks.map((p) => p.code)).size !== picks.length ||
        picks.some((p) => !e.codes.includes(p.code)) ||
        !e.codes.every(
          (code) =>
            picks.some((p) => p.code === code) ||
            (paths ??= savedPoolPaths(input, saved())).some(
              (p) => p.code === code && within(p.path, e.path),
            ),
        ) ||
        preview.gaps.some((g) => within(g.path, e.path))
      )
        return false;
      continue;
    }
    const fresh = preview.picks.filter((p) => p.code === e.code);
    const picks = fresh.length
      ? fresh
      : saved().filter((p) => p.code === e.code);
    if (
      picks.length !== 1 ||
      ("term" in e && picks[0].term !== e.term) ||
      ("campus" in e && picks[0].campus !== e.campus)
    )
      return false;
  }
  return true;
}
// A capacity gap can be caused by pinning a course to its precursor's
// term. Explain that only if every eligible offering rules out this order.
function prerequisiteConflict(
  input: StudyInput,
  preview: StudyPlan,
  edits: StudyEdit[],
) {
  let index: ReturnType<typeof campusIndex> | undefined;
  for (const edit of edits) {
    if (edit.kind !== "term" && edit.kind !== "place") continue;
    if (preview.picks.some((p) => p.code === edit.code)) continue;
    const term = edit.term;
    function blocked(expr: Requisite | null | undefined): boolean {
      if (!expr) return false;
      if (expr.op === "course")
        return preview.picks.some(
          (p) => p.code === expr.code && p.term >= term,
        );
      if (expr.op === "all") return !!expr.args?.some(blocked);
      if (expr.op === "any")
        return !!expr.args?.length && expr.args.every(blocked);
      return expr.op === "minimum_grade" && blocked(expr.arg);
    }
    const rows = (index ??= campusIndex(input)).candidates(edit.code, term);
    if (
      rows.length &&
      rows.every((row) =>
        row.rules.some(
          (rule) =>
            rule.kind === "prerequisite" &&
            rule.parse === "exact_expression" &&
            blocked(rule.expression),
        ),
      )
    )
      return true;
  }
  return false;
}

function conflictReason(
  input: StudyInput,
  preview: StudyPlan,
  before?: StudyPlan,
): StudyConflictReason | undefined {
  if (
    preview.publication !== input.catalog.publication ||
    (before && before.publication !== preview.publication)
  )
    return "stale";
  const edits = input.options.adjustments ?? [];
  const changed = preview.gaps.filter(
    (g) =>
      !before?.gaps.some(
        (old) =>
          old.kind === g.kind && old.path === g.path && old.title === g.title,
      ),
  );
  if (
    changed.some((g) => g.kind === "campus") ||
    visitReview(input, preview)?.decision === "block"
  )
    return "campus_policy";
  if (
    changed.some((g) => g.kind === "capacity") &&
    prerequisiteConflict(input, preview, edits)
  )
    return "earlier_prerequisite";
  if (
    preview.terms.some(
      (t) =>
        t.blocked ||
        t.load + (t.reservedHours ?? 0) > input.options.limit + 1e-6,
    ) ||
    changed.some(
      (g) =>
        ["capacity", "locked", "unknown_load", "load_conflict"].includes(
          g.kind,
        ) && edits.some((e) => e.kind !== "pool" && e.code === g.title),
    )
  )
    return "locked_load";
  if (
    changed.some(
      (g) =>
        (g.kind === "prior" || g.kind === "standing") &&
        (before || edits.some((e) => e.kind !== "pool" && e.code === g.title)),
    )
  )
    return "earlier_prerequisite";
  if (preview.blockedByExisting || !validatesLocks(input, preview))
    return "pinned_conflict";
  if (!before) return;
  const incomplete = new Set(["missing", "partial"]);
  if (
    before.degree?.some(
      (row) =>
        !incomplete.has(row.state) &&
        !preview.degree?.some(
          (d) => d.key === row.key && !incomplete.has(d.state),
        ),
    )
  )
    return "degree_regression";
  if (
    (before.budget && !preview.budget) ||
    (preview.budget?.remaining ?? 0) > (before.budget?.remaining ?? 0)
  )
    return "credit_regression";
  if (preview.gaps.length > before.gaps.length || changed.length)
    return "gap_regression";
}
export async function adjustStudy(
  input: StudyInput,
  edits: StudyEdit[],
  run: Parameters<typeof previewStudy>[1],
  original = input.plan,
  mode: "auto" | "later" = "auto",
  before?: StudyPlan,
) {
  const stamp = () =>
    studyStamp([
      input.options,
      input.tree.edition,
      input.tree.program.id,
      input.tree.version,
      input.sequence,
      input.catalogs?.map((c) => [c.campus, c.publication]),
      input.catalog.publication,
      input.history?.version,
      input.offeringHistory,
      studyPlanStamp(input.plan),
      original === input.plan ? null : studyPlanStamp(original),
      edits,
    ]);
  const prior = stamp();
  const { trial, chosen, saved } = structuredClone({
    trial: input,
    chosen: edits,
    saved: original,
  });
  trial.options.adjustments = chosen.length ? chosen : undefined;
  const job = await previewStudy(trial, run, saved, mode);
  const { preview } = job;
  if (prior !== stamp())
    throw new StudyConflict(job.input, preview, chosen, "stale");
  if (!chosen.length) return job;
  const reason = conflictReason(job.input, preview, before);
  if (reason) throw new StudyConflict(job.input, preview, chosen, reason);
  for (const e of chosen)
    if (
      e.kind === "draft" &&
      (job.move?.code !== e.code || job.move.to !== e.term)
    )
      throw new StudyConflict(job.input, preview, chosen, "pinned_conflict");
  return job;
}
