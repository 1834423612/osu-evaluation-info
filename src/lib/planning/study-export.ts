import { exportSite } from "../timetable/export-name.ts";
import type { StudyInput, StudyPlan } from "./reference-solver.ts";
import { localizedTermCode, type Locale } from "../i18n.ts";
import { academicRows } from "./academic-evidence.ts";
import { collegeEntry } from "./college-entry.ts";
import { periodLabel } from "./degree-policy.ts";
import { studyDegreeTarget } from "./degree-targets.ts";
import type { Campus } from "./reference-model.ts";
import { academicCampus, staleDraftScope } from "./schedule.ts";
import { studyExportV1Schema } from "./study-export-schema.ts";
import { campusIndex } from "./study-campus.ts";

type ExportCourse = {
  code: string;
  title: string | null;
  source: "existing" | "suggested" | "practicum";
  campus: Campus;
  observedTerm: string | null;
  credits: number | null;
  estimatedHours: number | null;
  needsReview: boolean;
};

// The preview and the download share this allowlist. Even existing courses
// get titles only from the scoped public catalog, never from a private report.
export function studyTerms(
  input: StudyInput,
  preview: StudyPlan,
  locale: Locale,
) {
  const { plan } = input;
  const catalog = campusIndex(input);
  const conflicts = new Set<string>();
  const recorded = academicRows(plan, conflicts, "workload");
  return preview.terms.map((row) => {
    const { term, knownCredits, blocked, reservedHours = 0 } = row;
    const homeCampus = catalog.home(term);
    const courses: ExportCourse[] = [];
    for (const { course, term: scheduled, semester } of recorded) {
      if (
        scheduled !== periodLabel(term) ||
        !course.subject ||
        !course.number ||
        ["withdrawn", "failed", "dropped"].includes(course.status)
      )
        continue;
      const code = course.subject + " " + course.number;
      const campus = academicCampus(plan, course, scheduled, semester);
      const reserved = preview.reservations?.find(
        (r) => r.term === term && r.code === code && r.campus === campus,
      );
      const offering = catalog.at(
        code,
        reserved?.offeringHistory?.curriculumTerm ??
          reserved?.observedTerm ??
          term,
        campus,
      );
      const existing = !conflicts.has(code + "|" + scheduled)
        ? catalog.existingHours(course, term, campus)
        : null;
      let credits: number | null = null;
      if (course.status === "planned") {
        if (
          !reserved &&
          !conflicts.has(code + "|" + scheduled) &&
          !course.studySuggestion &&
          (!course.catalogPlacement ||
            course.catalogPlacement.hours === offering?.credits) &&
          catalog.accepts(term, campus, course.draftCampus) &&
          !staleDraftScope(plan, course, scheduled, homeCampus)
        )
          credits = existing;
      } else if (
        course.status === "completed" ||
        course.status === "in-progress"
      ) {
        credits = course.credits ?? existing;
      }
      courses.push({
        code,
        title: offering?.title ?? null,
        campus,
        source: "existing",
        observedTerm: reserved?.observedTerm ?? offering?.term ?? null,
        credits,
        estimatedHours: reserved?.hours ?? null,
        needsReview:
          blocked ||
          credits === null ||
          (course.status === "planned" && !offering?.verifiedRules),
      });
    }
    for (const pick of preview.picks) {
      if (pick.term !== term) continue;
      const { code, campus = homeCampus, observedTerm, credits } = pick;
      courses.push({
        code,
        title:
          catalog.at(
            code,
            pick.offeringHistory?.curriculumTerm ?? observedTerm,
            campus,
          )?.title ?? null,
        campus,
        source: "suggested",
        observedTerm,
        credits,
        estimatedHours: pick.estimatedHours ?? null,
        needsReview:
          credits === null || !!pick.conditional || !!pick.review.length,
      });
    }
    if (row.practicum) {
      const { code, seminar } = row.practicum;
      const campus =
        courses.find((c) => c.code === seminar)?.campus ?? homeCampus;
      courses.push({
        code,
        title: catalog.at(code, term, campus)?.title ?? null,
        campus,
        source: "practicum",
        observedTerm: null,
        credits: null,
        estimatedHours: reservedHours,
        needsReview: true,
      });
    }
    return {
      term,
      label: localizedTermCode(term, locale),
      homeCampus,
      published: catalog.terms.includes(term),
      blocked,
      knownCredits,
      reservedHours,
      totalLoad: blocked ? null : Number((row.load + reservedHours).toFixed(6)),
      courses,
    };
  });
}

export function studyExport(
  input: StudyInput,
  preview: StudyPlan,
  locale: Locale,
) {
  const { tree, options } = input;
  const target =
    preview.budget && options.degree
      ? {
          credits: preview.budget.goal,
          basis: options.degree.target
            ? "custom"
            : studyDegreeTarget(tree, options.degree, options.honors).verified
              ? "program"
              : "estimate",
        }
      : null;
  // Enforce scalar types even for the legacy download. A malformed worker
  // field could otherwise smuggle nested data through a public property.
  const result = studyExportV1Schema.safeParse({
    schema: "waho.study-plan.v1",
    program: {
      code: tree.program.code,
      title: tree.program.title,
      career: tree.program.career,
      version: tree.version.label,
    },
    degreeTarget: target,
    termCreditLimit: options.limit,
    review: {
      blockedByExisting: !!preview.blockedByExisting,
      limited: preview.limited,
      gaps: preview.gaps.length,
      checks: preview.checks.length,
    },
    terms: studyTerms(input, preview, locale),
    website: exportSite,
    entryGuidance: collegeEntry(input, preview, locale).map(
      ({ title, detail, source }) => ({ title, detail, source }),
    ),
  });
  // Validation details may contain untrusted field names.
  if (!result.success) throw Error("invalid_study_export");
  return result.data;
}

export type StudyDocument = ReturnType<typeof studyExport>;

// Each term has two lines for its heading and at least one line of content.
// Split only a semester that cannot fit on a fresh US Letter sheet.
export function studyPages<T extends { courses: unknown[] }>(
  terms: T[],
  lines: (course: T["courses"][number]) => 1 | 2 = () => 1,
) {
  const pages: (T & { continued: boolean })[][] = [];
  const capacity = 22;
  let free = 0;
  for (const row of terms) {
    let start = 0;
    do {
      let cost = row.courses.length ? 2 : 3;
      let end = start;
      while (end < row.courses.length) {
        const next = lines(row.courses[end]);
        if (cost + next > capacity) break;
        cost += next;
        end++;
      }
      if (cost > free) {
        pages.push([]);
        free = capacity;
      }
      const courses = row.courses.slice(start, end);
      pages[pages.length - 1].push({ ...row, courses, continued: start > 0 });
      free -= cost;
      start = end;
    } while (start < row.courses.length);
  }
  return pages;
}
