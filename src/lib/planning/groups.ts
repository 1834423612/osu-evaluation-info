import { auditPrograms } from "./audit-groups.ts";
import { planSchema, type Plan, type PlanCourse } from "./model.ts";
import { hasGroupResult, resultPlan } from "./course-results.ts";
import { allocationEvidence } from "./academic-evidence.ts";
import { planningPrograms, programKey, requirementCodes } from "./programs.ts";
import { requirementCatalogFilter } from "./requirement-search.ts";
import {
  courseCampus,
  placeCourse,
  placedCatalogEvidence,
} from "./schedule.ts";
import { assignmentCareer } from "./reference-model.ts";
import { requirementProgress } from "./snapshots.ts";
import {
  mayAllocate,
  referenceCoverages,
  referenceBranch,
} from "./reference-coverage.ts";
import {
  addPlanningCourse,
  boardCourses,
  semesterCampus,
  plannedPlacement,
} from "./workspace.ts";
export type CourseGroup = NonNullable<Plan["schedule"]["groups"]>[number];
export function actionableRequirements(plan: Plan) {
  // Common sections can occur under several degrees in the same report
  // and again in the other view. Offer each requirement only once here.
  const scores = new Map<string, number>();
  for (const r of plan.requirements)
    scores.set(r.programId, (scores.get(r.programId) ?? 0) + 1);
  const selected = new Map<string, string>();
  for (const degree of planningPrograms(plan)) {
    for (const p of auditPrograms(plan, degree)) {
      const key = programKey(plan, p, false);
      const previous = selected.get(key);
      if (!previous || (scores.get(p.id) ?? 0) > (scores.get(previous) ?? 0))
        selected.set(key, p.id);
    }
  }
  const programs = new Set(selected.values());
  const candidates = plan.requirements.filter(
    (r) =>
      programs.has(r.programId) &&
      mayAllocate(plan, r) &&
      (requirementCodes(r, plan).length ||
        requirementCatalogFilter(r.title ?? "") ||
        r.minimumCourses ||
        r.minimumCredits ||
        r.kind === "any") &&
      !/GPA|residency|total degree hours|unmatched/i.test(r.title ?? ""),
  );
  const ids = new Set(candidates.map((r) => r.id));
  const byId = new Map(plan.requirements.map((r) => [r.id, r]));
  return candidates.filter((r) => {
    let parent = r.parentId;
    while (parent) {
      if (ids.has(parent)) return false;
      parent = byId.get(parent)?.parentId ?? null;
    }
    return true;
  });
}
export function requirementCoverage(
  plan: Plan,
  requirementId: string,
): {
  count: number;
  credits: number;
  minimumCourses: number;
  minimumCredits: number;
  fulfilled: boolean;
  courses: Plan["semesters"][number]["courses"];
} {
  const rule = plan.requirements.find((r) => r.id === requirementId);
  if (rule?.referenceRule) {
    const result = referenceCoverages(plan, rule.programId).get(rule.id);
    if (result) return result;
  }
  const estimates = placedCatalogEvidence(plan);
  const descendantIds = new Set([requirementId]);
  for (let changed = true; changed;) {
    changed = false;
    for (const child of plan.requirements) {
      if (
        child.parentId &&
        descendantIds.has(child.parentId) &&
        !descendantIds.has(child.id)
      ) {
        descendantIds.add(child.id);
        changed = true;
      }
    }
  }
  const ids = new Set([
    ...plan.allocations
      .filter((a) => descendantIds.has(a.requirementId) && a.confirmed)
      .map((a) => a.courseId),
    ...(plan.schedule.groups ?? [])
      .filter((g) => g.requirementId && descendantIds.has(g.requirementId))
      .flatMap((g) => g.courseIds),
  ]);
  const courses = [
    ...new Map(
      [...allocationEvidence(plan).values()]
        .filter(
          (c) =>
            c.id &&
            ids.has(c.id) &&
            c.kind === "course" &&
            c.subject &&
            c.number &&
            ["completed", "in-progress", "planned"].includes(c.status),
        )
        .map((c) => [`${c.subject} ${c.number}`, c]),
    ).values(),
  ];
  const credits = courses.reduce(
    (sum, c) =>
      sum +
      (c.status === "planned"
        ? (estimates.get(c.id!)?.hours ?? 0)
        : (c.credits ?? 0)),
    0,
  );
  const children = plan.requirements.filter(
    (r) => r.parentId === requirementId,
  );
  const alternativeSatisfied: boolean | null =
    rule?.kind === "any" && children.length > 0
      ? children.some((child) => requirementCoverage(plan, child.id).fulfilled)
      : null;
  const count = rule?.minimumCourses ?? (rule?.minimumCredits ? 0 : 1);
  return {
    count: courses.length,
    credits,
    minimumCourses: count,
    minimumCredits: rule?.minimumCredits ?? 0,
    fulfilled:
      rule?.reportedStatus === "completed" ||
      (alternativeSatisfied ??
        (courses.length >= count && credits >= (rule?.minimumCredits ?? 0))),
    courses,
  };
}
export function reserveRequirement(
  plan: Plan,
  requirementId: string,
  term: string | null,
  id: () => string,
) {
  const rule = plan.requirements.find((r) => r.id === requirementId);
  if (!rule || !mayAllocate(plan, rule)) throw Error("Missing requirement");
  const groups = [...(plan.schedule.groups ?? [])];
  const existing = groups.find((g) => g.requirementId === requirementId);
  if (existing) groups[groups.indexOf(existing)] = { ...existing, term };
  else
    groups.push({
      id: id(),
      kind: "requirement",
      requirementId,
      title: rule.title,
      term,
      courseIds: [],
    });
  return planSchema.parse({ ...plan, schedule: { ...plan.schedule, groups } });
}
export function assignRequirement(
  plan: Plan,
  requirementId: string,
  code: { subject: string; number: string },
  term: string,
  credits: number | null,
  id: () => string,
  creditCampus?: string,
) {
  const rule = plan.requirements.find((r) => r.id === requirementId);
  if (!rule || !mayAllocate(plan, rule, code))
    throw Error("Course is outside the requirement");
  if (requirementProgress(plan, requirementId).state === "satisfied")
    return plan;
  const prepared = addPlanningCourse(plan, code, term, id, {
    keepPlannedPlacement: true,
  });
  const row = plannedPlacement(prepared, code);
  if (!row?.course.id || row.protectedRecord)
    throw Error("Missing eligible planned course");
  // A course can move to another campus while the catalog lookup is pending.
  const campus = courseCampus(prepared, row.course, row.term);
  const home = semesterCampus(prepared, row.term);
  if (creditCampus && creditCampus !== campus) credits = null;
  const courseId = row.course.id;
  if (rule.referenceRule) {
    const occupied = [
      ...(prepared.schedule.groups ?? [])
        .filter((g) => g.courseIds.includes(courseId))
        .map((g) => g.requirementId),
      ...prepared.allocations
        .filter((a) => a.courseId === courseId && a.confirmed)
        .map((a) => a.requirementId),
    ];
    if (
      occupied.some(
        (id) =>
          id !== requirementId &&
          prepared.requirements.some(
            (r) => r.id === id && r.programId === rule.programId,
          ),
      )
    )
      throw Error("Course already allocated to another part of this program");
  }
  const next = reserveRequirement(
    prepared,
    requirementId,
    row.term === "unassigned" ? null : row.term,
    id,
  );
  const record = next.semesters
    .flatMap((s) => s.courses)
    .find((c) => c.id === courseId)!;
  const program = next.programs.find((p) => p.id === rule.programId);
  if (
    row.term === "unassigned" ||
    row.term === "credit" ||
    (home !== "COL" && campus === "COL") ||
    (program?.reference?.campuses?.length &&
      !program.reference.campuses.includes(campus))
  )
    credits = null;
  const previous = placedCatalogEvidence(next).get(courseId);
  const career = assignmentCareer(program);
  if (previous?.career) {
    if (career && previous.career !== career) throw Error("placement_career");
    if (!career && credits !== null && previous.hours !== credits)
      throw Error("placement_changed");
    // A missing lookup cannot erase an already verified assignment.
    if (credits === null && !program?.reference) credits = previous.hours;
    if (credits === null) throw Error("placement_changed");
  }
  if (
    record.status === "planned" &&
    next.documents.some(
      (d) => d.id === record.documentId && d.source === "manual",
    )
  )
    record.credits = credits;
  record.catalogPlacement =
    credits === null
      ? undefined
      : {
          term: row.term,
          campus,
          ...(campus !== home && { homeCampus: home }),
          career: career ?? previous?.career,
          hours: credits,
        };
  if (credits === null && campus !== home)
    record.draftCampus = { term: row.term, homeCampus: home, campus };
  else delete record.draftCampus;
  next.schedule.groups = next.schedule.groups!.map((g) =>
    g.requirementId === requirementId
      ? {
          ...g,
          courseIds: [...new Set([...g.courseIds, courseId])],
          credits: {
            ...Object.fromEntries(
              Object.entries(g.credits ?? {}).filter(([id]) => id !== courseId),
            ),
            ...(credits === null ? {} : { [courseId]: credits }),
          },
        }
      : g,
  );
  next.allocations = next.allocations.filter(
    (a) => !(a.courseId === courseId && a.requirementId === requirementId),
  );
  next.allocations.push({
    courseId,
    requirementId,
    confirmed: true,
  });
  if (rule.referenceRule) {
    const coverage = referenceCoverages(next, rule.programId);
    const byId = new Map(next.requirements.map((r) => [r.id, r]));
    if (referenceBranch(byId, rule).some((r) => coverage.get(r.id)?.exceeds))
      throw Error("Course exceeds a required limit");
  }
  return planSchema.parse(next);
}
/** Rechecking updates existing allocations in place, without reassigning a
 * course, rebasing a group or modifying transcript data. */
export function refreshAssignment(
  plan: Plan,
  courseId: string,
  proof: NonNullable<PlanCourse["catalogPlacement"]>,
) {
  const row = boardCourses(plan).find((r) => r.course.id === courseId);
  const home = semesterCampus(plan, proof.term);
  if (
    !row ||
    row.protectedRecord ||
    row.course.status !== "planned" ||
    row.course.draftCampus?.campus === "COL" ||
    row.term !== proof.term ||
    courseCampus(plan, row.course, row.term) !== proof.campus ||
    (proof.homeCampus &&
      (proof.homeCampus !== home || proof.campus === home)) ||
    (row.course.catalogPlacement?.career &&
      row.course.catalogPlacement.career !== proof.career)
  )
    throw Error("placement_changed");
  const ids = new Set(
    plan.allocations
      .filter((a) => a.courseId === courseId && a.confirmed)
      .map((a) => a.requirementId),
  );
  for (const g of plan.schedule.groups ?? [])
    if (g.requirementId && g.courseIds.includes(courseId))
      ids.add(g.requirementId);
  const rules = plan.requirements.filter(
    (r) => ids.has(r.id) && r.referenceRule,
  );
  if (!rules.length) throw Error("placement_changed");
  for (const r of rules) {
    const program = plan.programs.find((p) => p.id === r.programId);
    const campuses = program?.reference?.campuses;
    if (
      !program ||
      !mayAllocate(plan, r, row.course) ||
      !proof.career ||
      proof.career !== assignmentCareer(program) ||
      (campuses?.length && !campuses.includes(proof.campus))
    )
      throw Error("placement_changed");
  }
  const next = planSchema.parse({ ...plan, reviewed: false });
  const course = next.semesters
    .flatMap((s) => s.courses)
    .find((c) => c.id === courseId)!;
  course.catalogPlacement = {
    ...proof,
    ...(proof.campus !== home && { homeCampus: home }),
  };
  delete course.draftCampus;
  if (row.source?.source === "manual") course.credits = proof.hours;
  for (const g of next.schedule.groups ?? [])
    if (g.requirementId && g.courseIds.includes(courseId))
      g.credits = { ...g.credits, [courseId]: proof.hours };
  const byId = new Map(next.requirements.map((r) => [r.id, r]));
  for (const r of rules) {
    const coverage = referenceCoverages(next, r.programId);
    if (referenceBranch(byId, r).some((item) => coverage.get(item.id)?.exceeds))
      throw Error("assignment_limit");
  }
  return planSchema.parse(next);
}

export function unlinkReference(
  plan: Plan,
  requirementId: string,
  courseId: string,
): Plan {
  if (!plan.requirements.some((r) => r.id === requirementId && r.referenceRule))
    return plan;
  return planSchema.parse({
    ...plan,
    reviewed: false,
    allocations: plan.allocations.filter(
      (a) => a.courseId !== courseId || a.requirementId !== requirementId,
    ),
    schedule: {
      ...plan.schedule,
      groups: plan.schedule.groups?.flatMap((g) => {
        if (
          g.requirementId !== requirementId ||
          !g.courseIds.includes(courseId)
        )
          return [g];
        const courseIds = g.courseIds.filter((id) => id !== courseId);
        const credits = g.credits ? { ...g.credits } : undefined;
        if (credits) delete credits[courseId];
        return courseIds.length ? [{ ...g, courseIds, credits }] : [];
      }),
    },
  });
}

export function toggleAlternative(
  plan: Plan,
  groupId: string,
  courseId: string,
) {
  const group = plan.schedule.groups?.find(
    (g) => g.id === groupId && g.kind === "alternatives",
  );
  if (
    !group ||
    !group.courseIds.includes(courseId) ||
    hasGroupResult(plan, group)
  )
    return plan;
  return {
    ...plan,
    schedule: {
      ...plan.schedule,
      groups: plan.schedule.groups?.map((g) =>
        g === group
          ? {
              ...g,
              selectedCourseId:
                g.selectedCourseId === courseId ? null : courseId,
            }
          : g,
      ),
    },
  };
}

export function removeCourseGroup(plan: Plan, groupId: string): Plan {
  const group = plan.schedule.groups?.find((g) => g.id === groupId);
  if (!group) return plan;
  if (hasGroupResult(plan, group)) throw Error("group_result");
  const ref =
    group.requirementId &&
    plan.requirements.some(
      (r) => r.id === group.requirementId && r.referenceRule,
    );
  return planSchema.parse({
    ...plan,
    reviewed: false,
    allocations: ref
      ? plan.allocations.filter(
          (a) =>
            a.requirementId !== group.requirementId ||
            !group.courseIds.includes(a.courseId),
        )
      : plan.allocations,
    schedule: {
      ...plan.schedule,
      groups: plan.schedule.groups?.filter((g) => g.id !== group.id),
    },
  });
}

export function createAlternativeGroup(
  plan: Plan,
  courseIds: string[],
  term: string,
  id: () => string,
) {
  const eligible = new Set(
    resultPlan(plan)
      .semesters.flatMap((s) => s.courses)
      .filter((c) => c.id && c.kind === "course" && c.status === "planned")
      .map((c) => c.id),
  );
  const used = new Set(
    (plan.schedule.groups ?? []).flatMap((g) => g.courseIds),
  );
  const unique = [...new Set(courseIds)];
  if (
    unique.length < 2 ||
    unique.some((id) => !eligible.has(id) || used.has(id))
  )
    throw Error("Select at least two ungrouped planned courses");
  return planSchema.parse({
    ...plan,
    schedule: {
      ...plan.schedule,
      groups: [
        ...(plan.schedule.groups ?? []),
        {
          id: id(),
          kind: "alternatives",
          term,
          courseIds: unique,
          selectedCourseId: null,
        },
      ],
    },
  });
}

export function moveCourseGroup(plan: Plan, id: string, term: string | null) {
  const group = plan.schedule.groups?.find((g) => g.id === id);
  if (!group) return plan;
  if (hasGroupResult(plan, group)) throw Error("group_result");
  let next = plan;
  for (const courseId of group.courseIds) {
    const course = next.semesters
      .flatMap((s) => s.courses)
      .find((c) => c.id === courseId);
    if (course?.status === "planned") next = placeCourse(next, courseId, term);
  }
  return {
    ...next,
    schedule: {
      ...next.schedule,
      groups: next.schedule.groups?.map((g) =>
        g.id === id ? { ...g, term } : g,
      ),
    },
  };
}

/** Removing a member keeps its course and restores its individual placement. */
export function editAlternativeGroup(
  plan: Plan,
  groupId: string,
  courseId: string,
  include: boolean,
) {
  const group = plan.schedule.groups?.find(
    (item) => item.id === groupId && item.kind === "alternatives",
  );
  if (!group) throw Error("Missing alternative group");
  if (hasGroupResult(plan, group)) throw Error("group_result");
  const course = resultPlan(plan)
    .semesters.flatMap((semester) => semester.courses)
    .find((item) => item.id === courseId);
  if (
    include &&
    (!course ||
      course.status !== "planned" ||
      course.kind !== "course" ||
      plan.schedule.groups?.some(
        (item) => item.id !== groupId && item.courseIds.includes(courseId),
      ))
  )
    throw Error("Course unavailable for this group");
  const next =
    !include && course?.status === "planned"
      ? placeCourse(plan, courseId, group.term)
      : plan;
  return planSchema.parse({
    ...next,
    schedule: {
      ...next.schedule,
      groups: next.schedule.groups?.map((item) =>
        item.id === groupId
          ? {
              ...item,
              courseIds: include
                ? [...new Set([...item.courseIds, courseId])]
                : item.courseIds.filter((id) => id !== courseId),
              selectedCourseId:
                !include && item.selectedCourseId === courseId
                  ? null
                  : item.selectedCourseId,
            }
          : item,
      ),
    },
  });
}
