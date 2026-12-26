import { assignmentCareer } from "./reference-model.ts";
import { prerequisiteHeading } from "../catalog/prerequisite-heading.ts";
import { createRequestPool } from "../catalog/request-pool.ts";
import type { CatalogCourse } from "../catalog/types";
import { courseAcademicCareers } from "../catalog/presentation.ts";
import {
  boardCourses,
  plannedPlacement,
  semesterCampus,
  type BoardCourse,
} from "./workspace.ts";
import { academicCampus, courseCampus } from "./schedule.ts";
import { semesterCatalogCode } from "./simulation.ts";
import type { Plan, PlanCourse } from "./model.ts";

export type PlanningCourseDetail = {
  course: CatalogCourse;
  sourceMode: "official" | "mirror";
  fetchedAt: string | null;
};
export type CreditRange = { min: number; max: number };
export type CourseLookup = {
  subject: string;
  number: string;
  term: string;
  campus: string;
  /** Compare on late assignments only. Never send the home campus to the catalog. */
  homeCampus?: string;
  career?: string;
  campuses?: string[];
};

export function catalogKey(query: CourseLookup) {
  return [query.subject, query.number, query.term, query.campus].join("|");
}

/** Public course identifiers only. No plan, source, program or student fields. */
export function catalogDetailUrl(query: CourseLookup) {
  if (
    !/^[A-Z][A-Z-]{0,19}$/.test(query.subject) ||
    !/^\d{3,5}(?:\.\d{1,3})?[A-Z]{0,2}$/.test(query.number) ||
    (query.term && !/^\d{4}$/.test(query.term)) ||
    !/^[A-Z]{2,8}$/.test(query.campus)
  )
    throw Error("Invalid course lookup");
  return (
    "/api/catalog/course?" +
    new URLSearchParams({
      subject: query.subject,
      catalog: query.number,
      term: query.term,
      campus: query.campus.toLowerCase(),
    })
  );
}

export function createPlanningCatalog(fetcher: typeof fetch) {
  const queue = createRequestPool<PlanningCourseDetail>({
    concurrency: 2,
    minStartIntervalMs: 300,
    maxQueued: 240,
    cacheMs: 10 * 60_000,
  });
  return {
    peek(query: CourseLookup) {
      const found = queue.peek(catalogKey(query));
      return found && matchesOffering(query, found.course) ? found : undefined;
    },
    read(query: CourseLookup, signal: AbortSignal) {
      const url = catalogDetailUrl(query);
      return queue.read(
        catalogKey(query),
        async (sharedSignal) => {
          const response = await fetcher(url, {
            signal: AbortSignal.any([
              sharedSignal,
              AbortSignal.timeout(30_000),
            ]),
          });
          if (!response.ok) throw Error("Course details unavailable");
          const data = await response.json();
          const course = data.course as CatalogCourse | undefined;
          if (
            !course ||
            course.subject.toUpperCase() !== query.subject ||
            course.catalogNumber.toUpperCase() !== query.number ||
            (course.campusCode &&
              course.campusCode.toUpperCase() !== query.campus) ||
            course.sections?.some(
              (section) =>
                (section.campusCode &&
                  section.campusCode.toUpperCase() !== query.campus) ||
                (section.termCode &&
                  course.termCode &&
                  section.termCode !== course.termCode),
            ) ||
            !Number.isFinite(course.creditsMin) ||
            !Number.isFinite(course.creditsMax) ||
            course.creditsMin < 0 ||
            course.creditsMax < course.creditsMin ||
            course.creditsMax > 99
          )
            throw Error("Course details unavailable");
          return {
            course,
            sourceMode: data.sourceMode === "mirror" ? "mirror" : "official",
            fetchedAt: data.snapshotAt ?? data.fetchedAt ?? null,
          };
        },
        { signal },
      );
    },
  };
}

/** Shared by simulation and export. Never infer a semester for a credit bucket. */
export function planningCourseLookup(
  plan: Plan,
  row: BoardCourse,
): CourseLookup | null {
  const { course, term } = row;
  if (course.kind !== "course" || !course.subject || !course.number)
    return null;
  return {
    subject: course.subject,
    number: course.number,
    term: /^(Autumn|Spring|Summer)20\d{2}$/.test(term)
      ? semesterCatalogCode(term)
      : "",
    campus:
      course.status === "in-progress"
        ? academicCampus(plan, course, term, row.semester)
        : courseCampus(plan, course, term),
  };
}

export function semesterCourseLookups(plan: Plan, term: string) {
  const queries = new Map<string, CourseLookup>();
  for (const row of boardCourses(plan)) {
    if (
      row.term !== term ||
      row.course.userStatus === "withdrawn-w" ||
      row.course.userStatus === "dropped-no-w" ||
      ["withdrawn", "dropped", "failed"].includes(row.course.status)
    )
      continue;
    const query = planningCourseLookup(plan, row);
    if (!query?.term) continue;
    const key = query.subject + " " + query.number;
    if (!queries.has(key)) queries.set(key, query);
  }
  return [...queries.values()];
}

/** Use the actual placement retained by assignRequirement, including pinned campuses. */
export function assignmentLookup(
  plan: Plan,
  requirementId: string,
  code: { subject: string; number: string },
  targetTerm: string,
): CourseLookup {
  const row = plannedPlacement(plan, code);
  const placement = row?.term ?? targetTerm;
  const home = semesterCampus(plan, placement);
  const campus = row ? courseCampus(plan, row.course, placement) : home;
  const rule = plan.requirements.find((r) => r.id === requirementId);
  const program =
    rule &&
    plan.programs.find(
      (p) => p.id === rule.programId && p.documentId === rule.documentId,
    );
  return {
    subject: code.subject,
    number: code.number,
    campus,
    ...(campus !== home && { homeCampus: home }),
    term:
      placement === "unassigned" || placement === "credit"
        ? ""
        : semesterCatalogCode(placement.replace(/ /g, "")),
    career: assignmentCareer(program),
    campuses: program?.reference?.campuses,
  };
}

const levels = new Map([
  ["UGRD", "Undergraduate"],
  ["GRAD", "Graduate"],
  ["PROF", "Professional"],
]);
/** Merged course records do not identify which level owns the stated credit range. */
export function matchesOffering(query: CourseLookup, course: CatalogCourse) {
  if (
    !query.term ||
    course.archive ||
    course.termCode !== query.term ||
    course.campusCode !== query.campus ||
    course.subject !== query.subject ||
    course.catalogNumber !== query.number ||
    !course.sections?.length ||
    (query.campuses?.length && !query.campuses.includes(query.campus))
  )
    return false;
  const careers = new Set(
    courseAcademicCareers(course).map((c) => levels.get(c) ?? c),
  );
  if (
    careers.size !== 1 ||
    (query.career && !careers.has(levels.get(query.career) ?? query.career))
  )
    return false;
  const ids = new Set(
    [course.courseId, ...(course.courseIds ?? [])].filter(Boolean),
  );
  const offerings = new Set<string>();
  for (const s of course.sections) {
    if (
      (s.termCode && s.termCode !== query.term) ||
      (s.campusCode && s.campusCode !== query.campus)
    )
      return false;
    if (s.courseId) ids.add(s.courseId);
    if (s.courseOfferingNumber) offerings.add(s.courseOfferingNumber);
  }
  return ids.size <= 1 && offerings.size <= 1;
}

/** A variable offering needs the student's chosen credits. Only a fixed catalog value confirms a quota. */
export async function fixedCatalogCredits(
  reader: ReturnType<typeof createPlanningCatalog>,
  query: CourseLookup,
  signal: AbortSignal = new AbortController().signal,
): Promise<number | null> {
  try {
    if (!query.term || signal.aborted) return null;
    const { course } = await reader.read(query, signal);
    if (signal.aborted || !matchesOffering(query, course)) return null;
    return course.creditsMin === course.creditsMax ? course.creditsMin : null;
  } catch {
    return null;
  }
}

/** Workload display only, scoped to the original draft and placement. */
export function pathwayReference(
  course: PlanCourse,
  term: string,
  campus: string,
) {
  const ref = course.pathwayEstimate;
  if (
    !ref ||
    course.kind !== "course" ||
    course.evidenceRole !== "observation" ||
    course.status !== "planned" ||
    course.userStatus ||
    course.personalResult ||
    course.bdpGrade ||
    course.catalogPlacement ||
    course.studySuggestion ||
    course.credits !== null ||
    ref.term !== term ||
    ref.campus !== campus ||
    ref.code !== course.subject + " " + course.number
  )
    return null;
  return ref.hours;
}

export function planningCredits(
  course: Pick<PlanCourse, "kind" | "credits">,
  detail?: PlanningCourseDetail,
): { range: CreditRange | null; source: "catalog" | "record" | "unknown" } {
  // An academic record's earned credits remain distinct from a planning estimate.
  if (course.kind === "course" && detail)
    return {
      range: { min: detail.course.creditsMin, max: detail.course.creditsMax },
      source: "catalog",
    };
  return {
    range:
      course.credits === null
        ? null
        : { min: course.credits, max: course.credits },
    source: course.credits === null ? "unknown" : "record",
  };
}

export function creditLabel(range: CreditRange | null) {
  if (!range) return "";
  return range.min === range.max
    ? String(range.min)
    : `${range.min}–${range.max}`;
}

/** Keep the full wording for conjunctions, grades and standing. Codes are navigation aids. */
export function prerequisiteText(description: string) {
  const heading = prerequisiteHeading(description);
  return heading ? description.slice(heading.start).trim() : null;
}

/** Only an explicit numeric "or above/higher" range permits a higher same-subject record. */
export function matchesPrerequisite(
  reference: { subject: string; number: string },
  course: Pick<PlanCourse, "subject" | "number">,
  wording: string,
) {
  if (course.subject !== reference.subject || !course.number) return false;
  if (course.number === reference.number) return true;
  const number = reference.number.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (
    new RegExp(`\\b${number}\\s+or\\s+(?:above|higher)\\b`, "i").test(
      wording,
    ) &&
    Number.isFinite(Number(course.number)) &&
    Number(course.number) >= Number(reference.number)
  );
}

/** Navigation references only. Preserve the original text for logical conditions. */
export function prerequisiteReferences(
  text: string,
  ownSubject: string,
  subjects: { code: string; title: string }[],
) {
  const aliases = new Map<string, string>();
  aliases.set(ownSubject.toLowerCase(), ownSubject);
  for (const subject of subjects)
    for (const name of [subject.code, subject.title])
      aliases.set(name.toLowerCase(), subject.code);
  const names = [...aliases.keys()]
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const explicit = new RegExp(
    "(?:^|[^a-z])(" + names.join("|") + ")\\s*$",
    "i",
  );
  const prerequisites = text.split(
    /\b(?:not open|repeatability|credit for)\b/i,
  )[0];
  const references = new Map<string, { subject: string; number: string }>();
  let subject = ownSubject;
  let previousEnd = 0;
  for (const match of prerequisites.matchAll(
    /\b\d{4}(?:\.\d{1,2})?[A-Z]?\b/gi,
  )) {
    const between = prerequisites.slice(previousEnd, match.index);
    if (/\bprereq(?:uisites?)?\b/i.test(between)) subject = ownSubject;
    const prefix = between.match(explicit);
    if (prefix) subject = aliases.get(prefix[1].toLowerCase())!;
    const number = match[0].toUpperCase();
    references.set(subject + number, { subject, number });
    previousEnd = match.index + match[0].length;
  }
  return [...references.values()];
}
