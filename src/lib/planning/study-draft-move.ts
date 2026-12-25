import { academicRows, pinnedCampuses } from "./academic-evidence.ts";
import { periodLabel, planningHorizon } from "./degree-policy.ts";
import { planSchema, type Plan, type PlanCourse } from "./model.ts";
import type { StudyInput, StudyPlan } from "./reference-solver.ts";
import { placeCourse, setSemesterCampus } from "./schedule.ts";
import { campusIndex, draftReservation } from "./study-campus.ts";

export type DraftMove = {
  code: string;
  from: string;
  to: string;
  visit?: true;
};

// Import confirms a match to a requirement, not a lock on the course's
// semester. A repeated mention can be labelled "option" in the same audit.
// Keep every link intact and require an observed match from that report.
function auditMatchesOnly(
  requirements: (Plan["requirements"][number] | undefined)[],
  course: PlanCourse,
  documentId: string,
) {
  let observed = false;
  for (const r of requirements) {
    if (
      !r ||
      r.documentId !== documentId ||
      r.referenceRule ||
      r.reportedTerm ||
      r.reportedStatus === "completed" ||
      r.reportedStatus === "in-progress"
    )
      return false;
    const match = r.alternatives.find(
      (a) => a.subject === course.subject && a.number === course.number,
    );
    if (!match || !["observation", "option"].includes(match.evidenceRole ?? ""))
      return false;
    if (match.evidenceRole === "observation") observed = true;
  }
  return observed;
}

// A student plan and multiple audits can describe the same future seat.
// Match the source records before a route change can clear placement proof.
// Undated audit echoes do not acquire a placement. Every dated copy moves
// together so the solver still sees exactly one seat on replay.
function draftCopies(plan: Plan, course: PlanCourse, term: string) {
  const ids = new Set<string>();
  const audits = new Set(
    plan.documents.filter((d) => d.source.endsWith("-audit")).map((d) => d.id),
  );
  const placements = new Map(
    plan.schedule.placements.map((p) => [p.courseId, p.term]),
  );
  const rules = new Map(plan.requirements.map((r) => [r.id, r]));
  const links = new Map<string, (Plan["requirements"][number] | undefined)[]>();
  for (const a of plan.allocations) {
    if (!a.confirmed) continue;
    const matches = links.get(a.courseId) ?? [];
    matches.push(rules.get(a.requirementId));
    links.set(a.courseId, matches);
  }
  const locked = new Set<string>();
  for (const group of plan.schedule.groups ?? [])
    for (const id of group.courseIds) locked.add(id);
  let campus: Plan["semesters"][number]["campus"];
  let hours = course.credits;
  for (const semester of plan.semesters) {
    for (const c of semester.courses) {
      if (
        c.subject !== course.subject ||
        c.number !== course.number ||
        c.kind !== "course" ||
        c.evidenceRole === "option"
      )
        continue;
      if (
        !c.id ||
        locked.has(c.id) ||
        c.status !== "planned" ||
        c.evidenceRole !== "observation" ||
        c.userStatus ||
        c.section ||
        c.session !== course.session ||
        c.personalResult ||
        c.bdpGrade ||
        c.repeated ||
        c.catalogPlacement ||
        c.draftCampus ||
        c.studySuggestion ||
        c.pathwayEstimate ||
        semester.creditOrigin === "exam" ||
        semester.creditOrigin === "transfer" ||
        semester.campusConflict ||
        (campus && semester.campus && campus !== semester.campus) ||
        (hours !== null && c.credits !== null && hours !== c.credits)
      )
        throw Error("changed");
      const source = c.documentId ?? semester.documentId ?? "";
      const matches = links.get(c.id);
      if (
        matches &&
        (!audits.has(source) || !auditMatchesOnly(matches, c, source))
      )
        throw Error("changed");
      hours ??= c.credits;
      campus ??= semester.campus;
      const printed = semester.term ?? c.term;
      const scheduled = placements.has(c.id) ? placements.get(c.id) : printed;
      if (!printed && !placements.has(c.id) && audits.has(source)) continue;
      if (scheduled?.replaceAll(" ", "") !== term) throw Error("changed");
      ids.add(c.id);
    }
  }
  if (!course.id || !ids.has(course.id)) throw Error("changed");
  return ids;
}

// Only a new scenario may use this placement. Rebuild from the original rows
// on restore and save. Never accept a modified board from a cached preview.
export function replayDraftMove(
  input: StudyInput,
  move?: DraftMove,
  original: Plan = input.plan,
): StudyInput {
  if (!move) return input;
  const { options, plan } = input;
  const { code, from, to } = move;
  const periods = planningHorizon(options.start, options.count, options.summer);
  if (
    !options.degree ||
    !options.forecast ||
    !periods.includes(from) ||
    !periods.includes(to) ||
    (move.visit ? to !== from : to <= from)
  )
    throw Error("changed");
  const before = periodLabel(from),
    after = periodLabel(to);
  const rows = academicRows(plan, undefined, "workload");
  const row = rows.find(
    (r) =>
      r.term === before && r.course.subject + " " + r.course.number === code,
  );
  if (!row || row.protectedRecord || !row.course.id) throw Error("changed");
  const ids = draftCopies(original, row.course, before);
  if (
    [before, after].some(
      (t) => original.schedule.sectionChoices?.[t]?.[code]?.length,
    )
  )
    throw Error("changed");
  const index = campusIndex(input);
  const campus = index.home(to);
  const pinned = pinnedCampuses(plan, rows)(after);
  // Never substitute a campus for ambiguous evidence or a published term.
  if (
    from <= index.latest ||
    (pinned && pinned !== campus) ||
    index.at(
      code,
      index.observed(from, code, index.home(from)) ?? "",
      index.home(from),
    ) !== undefined ||
    draftReservation(input, index, code, from, index.home(from))
  )
    throw Error("changed");
  if (move.visit) {
    if (
      options.visitMode === "no_col" ||
      options.visitMode === "no_travel" ||
      campus === "COL" ||
      input.catalog.campus === "COL"
    )
      throw Error("changed");
    const draft = { term: before, homeCampus: campus, campus: "COL" as const };
    const offer = draftReservation(input, index, code, to, "COL", draft);
    if (!offer || offer.path || !offer.hours) throw Error("changed");
    const next = planSchema.parse(setSemesterCampus(plan, before, campus));
    for (const semester of next.semesters)
      for (const record of semester.courses) {
        if (!record.id || !ids.has(record.id)) continue;
        record.draftCampus = draft;
        // Imported estimates remain attached to each original report.
        if (record.credits === null)
          record.studySuggestion = {
            kind: "season",
            term: before,
            observedTerm: offer.observedTerm,
          };
      }
    next.reviewed = false;
    return { ...input, plan: next };
  }
  if (!draftReservation(input, index, code, to, campus)) throw Error("changed");
  let next = setSemesterCampus(plan, after, campus);
  for (const id of ids) next = placeCourse(next, id, after);
  return { ...input, plan: next };
}

export type StudyJob = {
  input: StudyInput;
  preview: StudyPlan;
  move?: DraftMove;
  originalPrerequisites?: string[];
};

export async function previewStudy(
  input: StudyInput,
  run: (input: StudyInput) => Promise<StudyPlan> | StudyPlan,
  original: Plan = input.plan,
  preference: "auto" | "later" = "auto",
): Promise<StudyJob> {
  const preview = await run(input);
  const unchanged = { input, preview };
  if (
    !preview.blockedByExisting ||
    !input.options.degree ||
    !input.options.forecast
  )
    return unchanged;
  const { start, count, summer } = input.options;
  const periods = planningHorizon(start, count, summer);
  const unknown = preview.gaps.filter((g) => g.kind === "unknown_load");
  if (unknown.length !== 1) return unchanged;
  const issue = unknown[0];
  const from = periods.find((t) => periodLabel(t) === issue.detail);
  if (!from) return unchanged;
  let tried = 0;
  let best: StudyJob | undefined;
  const originalPrerequisites = [
    ...new Set(
      preview.gaps.filter((g) => g.kind === "prior").map((g) => g.title),
    ),
  ];
  // Do not replace a viable schedule with the blocked baseline when the
  // student tries a later term. A visit must still pass the same checks.
  const requested = input.options.adjustments?.find(
    (e) => e.kind === "draft" && e.code === issue.title,
  );
  if (
    !requested &&
    preference === "auto" &&
    ["no_col", "no_travel"].includes(input.options.visitMode ?? "")
  )
    return unchanged;
  const candidates = periods.filter((t) => t > from);
  if (requested?.kind === "draft")
    candidates.splice(0, candidates.length, requested.term);
  else if (preference === "later") candidates.push(from);
  else candidates.unshift(from);
  for (const to of candidates) {
    if (to !== from && tried >= 3) continue;
    const move: DraftMove = {
      code: issue.title,
      from,
      to,
      ...(to === from && { visit: true }),
    };
    let trial: StudyInput;
    try {
      trial = replayDraftMove(input, move, original);
    } catch {
      continue;
    }
    if (!move.visit) tried++;
    // Each trial uses the same strict solver, including every existing lock.
    const result = await run(trial);
    if (
      !result.blockedByExisting &&
      result.picks.length &&
      result.reservations?.some((r) => r.code === move.code && r.term === to) &&
      result.terms.every((t) => !t.blocked) &&
      !result.gaps.some((g) => g.title === move.code) &&
      (result.budget?.projected ?? 0) > (preview.budget?.projected ?? 0)
    ) {
      if (
        !best ||
        result.gaps.length < best.preview.gaps.length ||
        (result.gaps.length === best.preview.gaps.length &&
          (result.budget?.remaining ?? 0) <
            (best.preview.budget?.remaining ?? 0))
      )
        best = { input: trial, preview: result, move, originalPrerequisites };
      if (!result.gaps.length && !result.budget?.remaining) return best;
    }
  }
  return best ?? unchanged;
}
