import { hasGroupResult, projectResults } from "./course-results.ts";
import { creditAuditCopies } from "./credit-origin.ts";
import {
  academicYear,
  planSchema,
  type Plan,
  type PlanCourse,
} from "./model.ts";
import {
  courseCampus,
  scheduledTerm,
  placeCourse,
  revealYear,
  termOrder,
  semesterCampus,
} from "./schedule.ts";

export function semesterLabel(term: string, locale: "en" | "zh") {
  if (term === "unassigned") return locale === "zh" ? "待安排" : "To arrange";
  if (term === "credit")
    return locale === "zh" ? "转学与考试学分" : "Transfer & exam credit";
  const match = term
    .replace(/ /g, "")
    .match(/^(Autumn|Spring|Summer)(20\d{2})$/);
  if (!match) return term;
  const season = { Autumn: "秋季", Spring: "春季", Summer: "夏季" };
  return locale === "zh"
    ? `${match[2]} ${season[match[1] as keyof typeof season]}`
    : `${match[1]} ${match[2]}`;
}

export function currentSemester(date = new Date()) {
  const month = date.getMonth();
  const season = month < 4 ? "Spring" : month < 8 ? "Summer" : "Autumn";
  return season + date.getFullYear();
}

export function nextSemester(date = new Date()) {
  const year = date.getFullYear(),
    month = date.getMonth();
  return month < 4
    ? `Summer${year}`
    : month < 8
      ? `Autumn${year}`
      : `Spring${year + 1}`;
}

// Separate audits can describe the same undated registration with different
// ids. Only equivalent observations share a board preference. Never identify
// attempts across terms, grades, repeats, campuses or different sections.
function auditCopies(plan: Plan) {
  const sources = new Set(
    plan.documents.filter((d) => d.source.endsWith("-audit")).map((d) => d.id),
  );
  const sets = new Map<string, string[]>();
  const copies = new Map<string, string[]>();
  for (const semester of plan.semesters) {
    if (
      semester.term ||
      (semester.creditOrigin && semester.creditOrigin !== "institutional")
    )
      continue;
    for (const c of semester.courses) {
      if (
        !c.id ||
        !c.subject ||
        !c.number ||
        c.term ||
        c.kind !== "course" ||
        !sources.has(c.documentId ?? semester.documentId ?? "") ||
        c.evidenceRole !== "observation" ||
        c.status !== "in-progress" ||
        c.repeated ||
        c.personalResult ||
        c.bdpGrade ||
        (c.userStatus && c.userStatus !== "registered")
      )
        continue;
      const key = JSON.stringify([
        c.subject,
        c.number,
        c.credits,
        semester.campus,
        c.section,
        c.session,
      ]);
      const group = sets.get(key) ?? [];
      group.push(c.id);
      sets.set(key, group);
      copies.set(c.id, group);
    }
  }
  return copies;
}

export function boardCourses(plan: Plan) {
  const copies = auditCopies(plan);
  const { view, info, scoped } = projectResults(plan);
  const echoes = creditAuditCopies(view);
  const documents = new Map(plan.documents.map((d) => [d.id, d]));
  const rows = view.semesters.flatMap((semester) =>
    semester.courses
      .filter(
        (course) => course.evidenceRole !== "option" && !echoes.has(course),
      )
      .map((course) => ({
        course,
        ...(info.has(course) && { result: info.get(course) }),
        semester,
        source: documents.get(course.documentId ?? semester.documentId ?? ""),
        term: ["transfer", "exam"].includes(semester.creditOrigin ?? "")
          ? "credit"
          : ((course.id && course.status === "planned"
              ? scheduledTerm(
                  plan,
                  course.id,
                  semester.term ?? course.term ?? null,
                )
              : (semester.term ?? course.term ?? null)
            )?.replace(/ /g, "") ?? "unassigned"),
      })),
  );
  // Keep an independent dated attempt distinct from an award even if
  // neither has a letter grade yet. Matched audit postings are already gone.
  const datedCodes = new Set(
    rows
      .filter((r) => r.term !== "credit" && r.term !== "unassigned")
      .map((r) => r.course.subject + " " + r.course.number),
  );
  const identity = (row: (typeof rows)[number]) => {
    const value = row.course.subject + " " + row.course.number;
    if (row.term === "credit" && datedCodes.has(value))
      return value + "|credit";
    return scoped.has(value)
      ? value + "|" + row.term + "|" + (info.get(row.course)?.partition ?? "")
      : value;
  };
  // Recording a result scopes identities by term. An undated audit can still
  // echo that one registration. Fold only the display row, never its evidence.
  const dated = new Map<string, (typeof rows)[number] | null>();
  for (const r of rows) {
    const c = r.course;
    const code = c.subject + " " + c.number;
    if (c.kind !== "course" || r.term === "unassigned" || !scoped.has(code))
      continue;
    const prior = dated.get(code);
    if (
      prior === null ||
      r.term === "credit" ||
      c.repeated ||
      c.status !== "completed" ||
      c.evidenceRole !== "observation" ||
      r.result?.conflict ||
      (!c.bdpGrade && c.personalResult?.term !== r.term) ||
      (prior &&
        (identity(prior) !== identity(r) || prior.course.credits !== c.credits))
    ) {
      dated.set(code, null);
    } else if (!prior || c.personalResult) {
      dated.set(code, r);
    }
  }
  function auditEcho(row: (typeof rows)[number]) {
    const c = row.course;
    if (
      row.term !== "unassigned" ||
      !row.source?.source.endsWith("-audit") ||
      c.kind !== "course" ||
      c.evidenceRole !== "observation" ||
      c.status !== "in-progress" ||
      c.repeated ||
      c.personalResult ||
      c.bdpGrade ||
      c.userStatus
    )
      return false;
    const match = dated.get(c.subject + " " + c.number);
    if (!match) return false;
    const completed = match.course;
    const campus = completed.personalResult?.campus ?? match.semester.campus;
    return (
      (!row.semester.campus || row.semester.campus === campus) &&
      (!c.section || c.section === completed.section) &&
      (!c.session || c.session === completed.session) &&
      (c.credits === null || c.credits === completed.credits)
    );
  }
  // Audits repeat transcript facts under requirements. The semester document supplies placement.
  const placedCodes = new Set(
    rows
      .filter(
        (r) =>
          r.source?.source === "student-plan" || r.source?.source === "manual",
      )
      .filter((r) => r.course.subject && r.course.number)
      .map(identity),
  );
  // A draft cannot be moved or allocated over an imported credit, even
  // when the award is pending and its display row has a separate identity.
  const creditCodes = new Set(
    rows
      .filter((r) => r.term === "credit" && r.course.kind === "course")
      .map((r) => r.course.subject + " " + r.course.number),
  );
  const protectedCodes = new Set(
    rows
      .filter((r) => r.course.subject && r.course.number)
      .filter(
        (r) =>
          r.course.status === "completed" ||
          r.course.status === "in-progress" ||
          r.term === "credit",
      )
      .map(identity),
  );
  const resolved = new Map<string, PlanCourse["status"]>();
  const rank = {
    unknown: 0,
    withdrawn: 0,
    dropped: 0,
    failed: 0,
    planned: 1,
    "in-progress": 2,
    completed: 3,
  };
  for (const row of rows) {
    const key = identity(row);
    const status = row.course.status;
    if (
      row.course.subject &&
      rank[status] > rank[resolved.get(key) ?? "unknown"]
    )
      resolved.set(key, status);
  }
  const seen = new Set<string>();
  const alternatives = (plan.schedule.groups ?? []).filter(
    (g) => g.kind === "alternatives",
  );
  return rows
    .filter((r) => !auditEcho(r))
    .filter(
      (r) =>
        !alternatives.some(
          (g) =>
            r.course.id &&
            r.course.status === "planned" &&
            g.courseIds.includes(r.course.id) &&
            g.selectedCourseId !== r.course.id,
        ),
    )
    .map((r) => {
      const group = alternatives.find(
        (g) =>
          g.selectedCourseId === r.course.id && r.course.status === "planned",
      );
      return group && r.term !== "credit"
        ? { ...r, term: group.term?.replace(/ /g, "") ?? "unassigned" }
        : r;
    })
    .filter(
      (r) =>
        r.source?.source === "student-plan" ||
        r.source?.source === "manual" ||
        ((!placedCodes.has(identity(r)) ||
          ["withdrawn", "dropped", "failed"].includes(r.course.status)) &&
          r.course.kind === "course"),
    )
    .filter((r) => {
      // Each placeholder is a separate requirement slot, including legacy rows without IDs.
      if (r.course.kind === "placeholder") return true;
      const group =
        r.term === "unassigned" && r.course.id
          ? copies.get(r.course.id)
          : undefined;
      const key = group
        ? "audit:" + group[0]
        : `${identity(r)}${["withdrawn", "dropped", "failed"].includes(r.course.status) ? "|" + r.term + "|" + r.course.status : !r.result && r.course.repeated ? "|" + r.term + "|repeat" : ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((row) => ({
      ...row,
      course: {
        ...row.course,
        status:
          row.result ||
          ["withdrawn", "dropped", "failed"].includes(row.course.status)
            ? row.course.status
            : (resolved.get(identity(row)) ?? row.course.status),
      },
      protectedRecord:
        protectedCodes.has(identity(row)) ||
        (row.course.status === "planned" &&
          creditCodes.has(row.course.subject + " " + row.course.number)),
    }));
}

export type BoardCourse = ReturnType<typeof boardCourses>[number];

/** Protected transcript rows cannot be deleted from an imported report.
 * A student can dismiss them from To arrange without changing academic evidence. */
export function canHideUnassigned(row: BoardCourse) {
  return (
    row.term === "unassigned" &&
    row.course.kind === "course" &&
    !!row.course.id &&
    (row.protectedRecord ||
      ["failed", "withdrawn", "dropped"].includes(row.course.status))
  );
}

export function unassignedVisibility(plan: Plan, rows: BoardCourse[]) {
  const ids = new Set(plan.schedule.hiddenUnassignedIds);
  if (!ids.size) return { visible: rows, hidden: [] as BoardCourse[] };
  const copies = auditCopies(plan);
  const hidden = rows.filter((r) => {
    const id = r.course.id;
    return (
      id &&
      canHideUnassigned(r) &&
      (ids.has(id) || copies.get(id)?.some((other) => ids.has(other)))
    );
  });
  const excluded = new Set(hidden);
  return { visible: rows.filter((r) => !excluded.has(r)), hidden };
}

export function setUnassignedHidden(plan: Plan, id: string, hide: boolean) {
  const rows = boardCourses(plan).filter(canHideUnassigned);
  const related = new Set(auditCopies(plan).get(id) ?? [id]);
  if (!rows.some((r) => related.has(r.course.id!))) return plan;
  const ids = new Set(plan.schedule.hiddenUnassignedIds);
  for (const other of related) {
    if (hide) ids.add(other);
    else ids.delete(other);
  }
  const hiddenUnassignedIds = [...ids];
  const schedule = { ...plan.schedule };
  if (hiddenUnassignedIds.length)
    schedule.hiddenUnassignedIds = hiddenUnassignedIds;
  else delete schedule.hiddenUnassignedIds;
  return planSchema.parse({ ...plan, schedule });
}

export function plannedPlacement(
  plan: Plan,
  code: { subject: string; number: string },
) {
  return boardCourses(plan).find(
    (row) =>
      row.course.kind === "course" &&
      row.course.status === "planned" &&
      row.course.subject === code.subject &&
      row.course.number === code.number,
  );
}

export function assignmentCampus(
  plan: Plan,
  code: { subject: string; number: string },
  targetTerm: string,
) {
  const row = plannedPlacement(plan, code);
  return row
    ? courseCampus(plan, row.course, row.term)
    : semesterCampus(plan, targetTerm);
}

export function addPlanningCourse(
  plan: Plan,
  code: { subject: string; number: string },
  term: string | null,
  id: () => string,
  { keepPlannedPlacement = false }: { keepPlannedPlacement?: boolean } = {},
) {
  const attempts = boardCourses(plan);
  if (
    term &&
    attempts.some(
      ({ course, term: at }) =>
        at === term.replaceAll(" ", "") &&
        course.number === code.number &&
        course.subject === code.subject &&
        (course.personalResult || course.bdpGrade),
    )
  )
    throw Error("result_attempt_exists");
  const visible = keepPlannedPlacement && plannedPlacement(plan, code);
  const existing =
    visible ||
    boardCourses({
      ...plan,
      schedule: {
        ...plan.schedule,
        groups: plan.schedule.groups?.filter((g) => g.kind !== "alternatives"),
      },
    }).find(
      (r) =>
        !["withdrawn", "dropped", "failed"].includes(r.course.status) &&
        r.course.kind === "course" &&
        r.course.subject === code.subject &&
        r.course.number === code.number,
    );
  if (existing) {
    if (
      existing.protectedRecord ||
      existing.course.status === "completed" ||
      existing.course.status === "in-progress" ||
      existing.term === "credit"
    )
      throw Error("Course already completed or in progress");
    let courseId = existing.course.id;
    if (!courseId) {
      // Version-one records may predate IDs. Assign the existing observation an ID in place.
      const original = existing.semester.courses.find(
        (c) =>
          !c.id &&
          c.kind === "course" &&
          c.subject === code.subject &&
          c.number === code.number &&
          c.evidenceRole !== "option" &&
          !["withdrawn", "dropped", "failed"].includes(c.status),
      );
      if (!original) throw Error("Missing source course");
      courseId = id();
      plan = {
        ...plan,
        semesters: plan.semesters.map((s) =>
          s !== existing.semester
            ? s
            : {
                ...s,
                courses: s.courses.map((c) =>
                  c === original ? { ...c, id: courseId } : c,
                ),
              },
        ),
      };
    }
    if (visible) return plan;
    if (
      plan.schedule.groups?.some(
        (g) =>
          g.kind === "alternatives" &&
          g.courseIds.includes(courseId) &&
          hasGroupResult(plan, g),
      )
    )
      throw Error("group_result");
    const next = placeCourse(plan, courseId, term);
    next.schedule.groups = next.schedule.groups?.map((g) =>
      g.kind === "alternatives" && g.courseIds.includes(courseId)
        ? { ...g, selectedCourseId: courseId, term }
        : g,
    );
    return next;
  }
  const document = plan.documents.find(
    (d) =>
      d.source === "manual" &&
      !plan.programs.some((p) => p.documentId === d.id && p.reference),
  ) ?? {
    id: id(),
    source: "manual" as const,
    pdfOrigin: "export" as const,
    auditMode: "unknown" as const,
    catalogTerm: null,
  };
  const course: PlanCourse = {
    subject: code.subject,
    number: code.number,
    id: id(),
    documentId: document.id,
    kind: "course",
    evidenceRole: "observation",
    credits: null,
    status: "planned",
    repeated:
      attempts.some(
        (r) =>
          r.course.subject === code.subject &&
          r.course.number === code.number &&
          ["withdrawn", "dropped", "failed"].includes(r.course.status),
      ) || undefined,
    page: null,
  };
  const group = plan.semesters.findIndex(
    (s) =>
      s.documentId === document.id && s.term === term && s.courses.length < 100,
  );
  return planSchema.parse({
    ...plan,
    reviewed: false,
    documents: plan.documents.some((d) => d.id === document.id)
      ? plan.documents
      : [...plan.documents, document],
    semesters:
      group >= 0
        ? plan.semesters.map((s, i) =>
            i === group ? { ...s, courses: [...s.courses, course] } : s,
          )
        : [
            ...plan.semesters,
            {
              documentId: document.id,
              term,
              reportedCredits: null,
              creditOrigin: "unknown",
              courses: [course],
            },
          ],
    schedule: {
      ...(term ? revealYear(plan.schedule, academicYear(term)) : plan.schedule),
      terms: [
        ...new Set([...plan.schedule.terms, ...(term ? [term] : [])]),
      ].sort(termOrder),
    },
  });
}

export { semesterCampus } from "./schedule.ts";

export function removeEmptySemester(plan: Plan, term: string) {
  if (
    boardCourses(plan).some((row) => row.term === term) ||
    plan.schedule.groups?.some((g) => g.term?.replace(/ /g, "") === term)
  )
    return plan;
  const campuses = { ...plan.schedule.campuses };
  delete campuses[term];
  const sectionChoices = { ...plan.schedule.sectionChoices };
  const simulationPreferences = { ...plan.schedule.simulationPreferences };
  delete sectionChoices[term];
  delete simulationPreferences[term];
  return planSchema.parse({
    ...plan,
    schedule: {
      ...plan.schedule,
      terms: plan.schedule.terms.filter((value) => value !== term),
      campuses,
      sectionChoices,
      simulationPreferences,
    },
    semesters: plan.semesters.filter(
      (s) => s.term?.replace(/ /g, "") !== term || s.courses.length > 0,
    ),
  });
}
