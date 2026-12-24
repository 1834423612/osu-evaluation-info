import { academicRows, pinnedCampuses } from "./academic-evidence.ts";
import { periodLabel, planningHorizon } from "./degree-policy.ts";
import { planSchema, type Plan } from "./model.ts";
import type { StudyInput, StudyPlan } from "./reference-solver.ts";
import { placeCourse, setSemesterCampus } from "./schedule.ts";
import { campusIndex, draftReservation } from "./study-campus.ts";

export type DraftMove = {
  code: string;
  from: string;
  to: string;
  visit?: true;
};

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
  const course = row?.course;
  const id = course?.id;
  if (
    !row ||
    !course ||
    !id ||
    row.protectedRecord ||
    course.status !== "planned" ||
    course.evidenceRole !== "observation" ||
    course.kind !== "course" ||
    course.userStatus ||
    course.section ||
    course.personalResult ||
    course.bdpGrade ||
    course.repeated ||
    course.catalogPlacement ||
    course.draftCampus ||
    course.studySuggestion ||
    course.pathwayEstimate ||
    original.semesters.some((s) =>
      s.courses.some(
        (c) =>
          c.subject === course.subject &&
          c.number === course.number &&
          c.evidenceRole !== "option" &&
          c.kind === "course" &&
          (c.id !== id ||
            c.catalogPlacement ||
            c.draftCampus ||
            c.studySuggestion),
      ),
    ) ||
    original.allocations.some((a) => a.courseId === id && a.confirmed) ||
    original.schedule.groups?.some((g) => g.courseIds.includes(id)) ||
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
    index.at(code, index.observed(from) ?? "", index.home(from)) !==
      undefined ||
    draftReservation(input, index, code, from, index.home(from))
  )
    throw Error("changed");
  if (move.visit) {
    if (campus === "COL" || input.catalog.campus === "COL")
      throw Error("changed");
    const draft = { term: before, homeCampus: campus, campus: "COL" as const };
    const offer = draftReservation(input, index, code, to, "COL", draft);
    if (!offer || offer.path || !offer.hours) throw Error("changed");
    const next = planSchema.parse(setSemesterCampus(plan, before, campus));
    const record = next.semesters
      .flatMap((s) => s.courses)
      .find((c) => c.id === id);
    if (!record) throw Error("changed");
    record.draftCampus = draft;
    // An imported estimate belongs to its source. Do not overwrite it
    // or attach a suggestion marker reserved for drafts with null hours.
    if (record.credits === null)
      record.studySuggestion = {
        kind: "season",
        term: before,
        observedTerm: offer.observedTerm,
      };
    next.reviewed = false;
    return { ...input, plan: next };
  }
  if (!draftReservation(input, index, code, to, campus)) throw Error("changed");
  return {
    ...input,
    plan: placeCourse(setSemesterCampus(plan, after, campus), id, after),
  };
}

type StudyJob = { input: StudyInput; preview: StudyPlan; move?: DraftMove };

export async function previewStudy(
  input: StudyInput,
  run: (input: StudyInput) => Promise<StudyPlan> | StudyPlan,
  original: Plan = input.plan,
  allowVisit = true,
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
  for (const to of periods) {
    if (to < from || (to === from && !allowVisit)) continue;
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
        best = { input: trial, preview: result, move };
      if (!result.gaps.length && !result.budget?.remaining) return best;
    }
    if (!move.visit && ++tried >= 3) break;
  }
  return best ?? unchanged;
}
