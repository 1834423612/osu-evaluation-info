import {
  academicYear,
  planSchema,
  type Plan,
  type PlanCourse,
} from "./model.ts";

/** An explicit placement should never disappear into a removed year. */
export function revealYear(schedule: Plan["schedule"], year: number) {
  if (!schedule.removedYears?.[year]) return schedule;
  const next = { ...schedule, removedYears: { ...schedule.removedYears } };
  delete next.removedYears[year];
  if (Object.keys(next.removedYears).length) return next;
  const visible = { ...schedule };
  delete visible.removedYears;
  return visible;
}
export function termOrder(a: string, b: string) {
  const seasons: Record<string, number> = { Spring: 0, Summer: 1, Autumn: 2 };
  const value = (s: string) =>
    Number(s.match(/20\d{2}/)?.[0] ?? 0) * 4 +
    (seasons[s.replace(/20\d{2}| /g, "")] ?? 0);
  return value(a) - value(b);
}
export function scheduledTerm(
  plan: Plan,
  courseId: string,
  original: string | null,
) {
  const placement = plan.schedule.placements.find(
    (p) => p.courseId === courseId,
  );
  return placement ? placement.term : original;
}

type Campus = NonNullable<Plan["schedule"]["campuses"]>[string];

/** Profile location is a planning default, never proof of attendance or a
 * reservation on an empty future semester. A specific semester takes priority. */
export function semesterCampusInfo(plan: Plan, term: string) {
  const selected = plan.schedule.campuses?.[term];
  const evidence = new Set<Campus>();
  let conflict = false;
  const valid = /^(Autumn|Spring|Summer)20\d{2}$/.test(term);
  if (valid) {
    for (const row of plan.semesters) {
      if (
        !(row.campus || row.campusConflict) ||
        row.term?.replaceAll(" ", "") !== term
      )
        continue;
      if (row.campusConflict) conflict = true;
      if (row.campus) evidence.add(row.campus);
    }
  }
  const dated = evidence.size > 0;
  if (valid && !dated && !conflict) {
    for (const doc of plan.documents) {
      if (
        doc.profileCampus &&
        !doc.transferTranscript &&
        doc.source !== "manual"
      )
        evidence.add(doc.profileCampus);
    }
  }
  const [first] = evidence;
  const suggested = !conflict && evidence.size === 1 ? first : undefined;
  return {
    campus: selected ?? suggested ?? ("COL" as Campus),
    source: selected
      ? "selected"
      : conflict || evidence.size > 1
        ? "conflict"
        : dated
          ? "semester"
          : suggested
            ? "profile"
            : "default",
    selected,
    suggested,
    evidence: [...evidence],
  } as const;
}

export function recordedSemesterCampus(plan: Plan, term: string) {
  const info = semesterCampusInfo(plan, term);
  return info.source === "selected" || info.source === "semester"
    ? info.campus
    : undefined;
}
export function semesterCampus(plan: Plan, term: string) {
  return (
    plan.schedule.campuses?.[term] ?? semesterCampusInfo(plan, term).campus
  );
}
/** A copied draft can select a catalog, but never substantiate its hours. */
export function courseCampus(
  plan: Plan,
  course: Pick<
    PlanCourse,
    "catalogPlacement" | "draftCampus" | "status" | "kind" | "personalResult"
  >,
  term: string,
): Campus {
  if (course.personalResult?.term === term && course.personalResult.campus)
    return course.personalResult.campus;
  const home = semesterCampus(plan, term);
  const placement = course.catalogPlacement ?? course.draftCampus;
  return course.status === "planned" &&
    course.kind === "course" &&
    (home === "COL" ||
      (!course.catalogPlacement && placement?.campus === "COL")) &&
    placement?.term === term &&
    placement.homeCampus === home
    ? placement.campus
    : home;
}

/** Transcript rows retain their original campus when a student changes
 * the board's home campus. Only a plan can carry a per-course override. */
export function academicCampus(
  plan: Plan,
  course: PlanCourse,
  term: string,
  semester: Plan["semesters"][number],
) {
  return (course.status === "completed" || course.status === "in-progress") &&
    semester.campus
    ? semester.campus
    : courseCampus(plan, course, term);
}

export function staleDraftScope(
  plan: Plan,
  course: PlanCourse,
  term: string,
  home: Campus,
) {
  if (course.status !== "planned") return false;
  const draft = course.draftCampus;
  return !!(
    (course.studySuggestion && course.studySuggestion.term !== term) ||
    (draft &&
      (draft.term !== term ||
        draft.homeCampus !== home ||
        draft.homeCampus !== semesterCampus(plan, term) ||
        draft.campus !== courseCampus(plan, course, term)))
  );
}

function plannedTerms(plan: Plan) {
  const terms = new Map<string, string | null>();
  for (const semester of plan.semesters) {
    for (const c of semester.courses)
      if (c.id && c.status === "planned" && c.kind === "course")
        terms.set(c.id, (semester.term ?? c.term)?.replace(/ /g, "") ?? null);
  }
  for (const p of plan.schedule.placements)
    if (terms.has(p.courseId))
      terms.set(p.courseId, p.term?.replace(/ /g, "") ?? null);
  for (const g of plan.schedule.groups ?? [])
    if (
      g.kind === "alternatives" &&
      g.selectedCourseId &&
      terms.has(g.selectedCourseId)
    )
      terms.set(g.selectedCourseId, g.term?.replace(/ /g, "") ?? null);
  return terms;
}

/** A manual estimate describes a specific catalog lookup. Verify it on read
 * as well as on edits, since snapshots can be merged with other campus maps. */
export function placedCatalogEvidence(plan: Plan) {
  const terms = plannedTerms(plan);
  const current = new Map<
    string,
    NonNullable<PlanCourse["catalogPlacement"]>
  >();
  for (const semester of plan.semesters)
    for (const c of semester.courses) {
      const evidence = c.catalogPlacement;
      if (
        c.id &&
        evidence &&
        !c.studySuggestion &&
        terms.get(c.id) === evidence.term &&
        evidence.campus === courseCampus(plan, c, evidence.term) &&
        (!evidence.homeCampus ||
          (evidence.homeCampus === "COL" &&
            evidence.campus !== "COL" &&
            semesterCampus(plan, evidence.term) === evidence.homeCampus))
      )
        current.set(c.id, evidence);
    }
  return current;
}

function invalidatePlacements(plan: Plan, ids: ReadonlySet<string>): Plan {
  if (!ids.size) return plan;
  const manual = new Set(
    plan.documents.filter((d) => d.source === "manual").map((d) => d.id),
  );
  return {
    ...plan,
    semesters: plan.semesters.map((s) => ({
      ...s,
      courses: s.courses.map((c) => {
        if (
          !c.id ||
          !ids.has(c.id) ||
          c.status !== "planned" ||
          c.kind !== "course"
        )
          return c;
        // Preserve every original imported value. Only manual local estimates expire.
        const updated = { ...c };
        if (manual.has(c.documentId ?? s.documentId ?? "")) {
          if (c.catalogPlacement) updated.credits = null;
          if (c.draftCampus || c.catalogPlacement?.homeCampus)
            delete updated.section;
        }
        delete updated.catalogPlacement;
        delete updated.draftCampus;
        delete updated.studySuggestion;
        return updated;
      }),
    })),
    schedule: {
      ...plan.schedule,
      groups: plan.schedule.groups?.map((g) =>
        g.credits
          ? {
              ...g,
              credits: Object.fromEntries(
                Object.entries(g.credits).filter(([id]) => !ids.has(id)),
              ),
            }
          : g,
      ),
    },
  };
}

/** Confirmation at the current default still needs an explicit selection.
 * Only an actual campus change can invalidate a course lookup or section. */
export function setSemesterCampuses(
  plan: Plan,
  choices: Record<string, Campus>,
): Plan {
  const entries = Object.entries(choices).filter(
    ([term, campus]) => plan.schedule.campuses?.[term] !== campus,
  );
  if (!entries.length) return plan;
  const changed = new Set(
    entries
      .filter(([term, campus]) => semesterCampus(plan, term) !== campus)
      .map(([term]) => term),
  );
  const ids = new Set(
    [...plannedTerms(plan)]
      .filter(([, t]) => t && changed.has(t))
      .map(([id]) => id),
  );
  const next = invalidatePlacements(plan, ids);
  const sections = { ...next.schedule.sectionChoices };
  for (const term of changed) delete sections[term];
  return planSchema.parse({
    ...next,
    reviewed: changed.size ? false : plan.reviewed,
    schedule: {
      ...next.schedule,
      ...(next.schedule.sectionChoices && { sectionChoices: sections }),
      campuses: { ...next.schedule.campuses, ...choices },
    },
  });
}
export function setSemesterCampus(
  plan: Plan,
  term: string,
  campus: Campus,
): Plan {
  return setSemesterCampuses(plan, { [term]: campus });
}
export function placeCourse(
  plan: Plan,
  courseId: string,
  term: string | null,
): Plan {
  const semester = plan.semesters.find((s) =>
    s.courses.some((c) => c.id === courseId),
  );
  const course = semester?.courses.find((c) => c.id === courseId);
  const protectedRecord =
    course?.subject &&
    course.number &&
    plan.semesters.some((entry) =>
      entry.courses.some(
        (record) =>
          record.evidenceRole !== "option" &&
          record.subject === course.subject &&
          record.number === course.number &&
          (record.status === "completed" ||
            record.status === "in-progress" ||
            entry.creditOrigin === "transfer" ||
            entry.creditOrigin === "exam"),
      ),
    );
  if (
    protectedRecord ||
    !course ||
    course.personalResult ||
    course.evidenceRole === "option" ||
    ["withdrawn", "dropped", "failed"].includes(course.status) ||
    course.status === "completed" ||
    course.status === "in-progress" ||
    semester?.creditOrigin === "transfer" ||
    semester?.creditOrigin === "exam"
  )
    throw Error("Course cannot be moved");
  const before = plannedTerms(plan).get(courseId);
  const updated =
    before === (term?.replace(/ /g, "") ?? null)
      ? plan
      : invalidatePlacements(plan, new Set([courseId]));
  // A section selected on a secondary campus cannot become a home-campus
  // constraint if the course is later brought back to this semester.
  if (
    updated !== plan &&
    before &&
    (course.draftCampus || course.catalogPlacement?.homeCampus) &&
    updated.schedule.sectionChoices?.[before]
  ) {
    const choices = { ...updated.schedule.sectionChoices[before] };
    delete choices[`${course.subject} ${course.number}`];
    updated.schedule.sectionChoices = {
      ...updated.schedule.sectionChoices,
      [before]: choices,
    };
  }
  return planSchema.parse({
    ...updated,
    reviewed: false,
    schedule: {
      ...(term
        ? revealYear(updated.schedule, academicYear(term))
        : updated.schedule),
      terms: [
        ...new Set([...plan.schedule.terms, ...(term ? [term] : [])]),
      ].sort(termOrder),
      placements: [
        ...plan.schedule.placements.filter((p) => p.courseId !== courseId),
        { courseId, term },
      ],
      groups: updated.schedule.groups?.map((group) =>
        group.kind === "alternatives" && group.selectedCourseId === courseId
          ? { ...group, term }
          : group,
      ),
    },
  });
}
/** A lower bound for a semester, never a degree-credit total. */
export function semesterCredits(courses: PlanCourse[]) {
  const credits = new Map<string, Set<number | null>>();
  let placeholders = 0;
  for (const c of courses) {
    if (["withdrawn", "dropped", "failed"].includes(c.status)) continue;
    if (c.kind === "placeholder") {
      placeholders++;
      continue;
    }
    if (c.evidenceRole !== "observation") continue;
    const key = c.subject && c.number ? c.subject + " " + c.number : c.id;
    if (!key) continue;
    const values = credits.get(key) ?? new Set<number | null>();
    values.add(c.credits);
    credits.set(key, values);
  }
  let known = 0,
    unknown = placeholders;
  for (const values of credits.values()) {
    if (values.size === 1 && !values.has(null)) known += [...values][0]!;
    else unknown++;
  }
  return { known, unknown, distinctCourses: credits.size, placeholders };
}
