import { exportSite } from "../timetable/export-name.ts";
import { localizedTermCode, type Locale } from "../i18n.ts";
import { academicRows, disputedAttempts } from "./academic-evidence.ts";
import {
  pathwayReference,
  type createPlanningCatalog,
} from "./course-catalog.ts";
import type { Plan } from "./model.ts";
import { refCodeParts, referenceCampuses } from "./reference-model.ts";
import type { StudyInput } from "./reference-solver.ts";
import { academicCampus, semesterCampusInfo } from "./schedule.ts";
import { semesterCatalogCode } from "./simulation.ts";
import { campusIndex } from "./study-campus.ts";
import type { StudyDocumentV2 } from "./study-export-v2.ts";
import { campusNotes, studyNotes } from "./study-export-notes.ts";

import { z } from "zod";
import { studySourceUrl } from "./study-source-url.ts";

const campus = z.enum(referenceCampuses).nullable();
const hours = z.number().nonnegative();
const scheduleCourse = z.strictObject({
  code: z.string().refine((s) => !!refCodeParts(s)),
  title: z.string().nullable(),
  titleTerm: z
    .string()
    .regex(/^1\d{2}[248]$/)
    .optional(),
  campus,
  credits: hours.nullable(),
  estimatedHours: hours.nullable(),
  needsReview: z.boolean(),
  status: z.enum([
    "completed",
    "in-progress",
    "planned",
    "existing",
    "suggested",
    "practicum",
  ]),
});
const scheduleTerm = z.strictObject({
  term: z.string().regex(/^1\d{2}[248]$/),
  label: z.string(),
  homeCampus: campus,
  knownCredits: hours,
  totalLoad: hours.nullable(),
  courses: z.array(scheduleCourse),
});
const scheduleSchema = z.strictObject({
  schema: z.literal("waho.semester-plan.v1"),
  locale: z.enum(["zh", "en"]),
  scope: z.enum(["scheduled", "with-completed"]),
  program: z
    .strictObject({
      code: z.string(),
      title: z.string(),
      career: z.string(),
      version: z.string(),
    })
    .nullable(),
  degreeTarget: z
    .strictObject({
      basis: z.enum(["estimate", "custom", "program"]),
      credits: hours,
    })
    .nullable(),
  termCreditLimit: hours.nullable(),
  terms: z.array(scheduleTerm),
  omittedUndated: z.int().nonnegative(),
  website: z.literal(exportSite).optional(),
  notes: z.array(
    z.strictObject({
      kind: z.enum(["campus", "entry", "check", "scenario"]),
      title: z.string(),
      detail: z.string(),
      url: z
        .string()
        .refine((s) => studySourceUrl(s) === s)
        .optional(),
    }),
  ),
});
export type ScheduleDocument = z.infer<typeof scheduleSchema>;
export type ScheduleCourse = z.infer<typeof scheduleCourse>;
export type ScheduleTerm = z.infer<typeof scheduleTerm>;

export function checkedSchedule(value: unknown): ScheduleDocument {
  const parsed = scheduleSchema.safeParse(value);
  if (!parsed.success) throw Error("invalid_schedule_export");
  return parsed.data;
}

type Peek = ReturnType<typeof createPlanningCatalog>["peek"];

function schedule(locale: Locale, full: boolean): ScheduleDocument {
  return {
    schema: "waho.semester-plan.v1",
    locale,
    scope: full ? "with-completed" : "scheduled",
    program: null,
    degreeTarget: null,
    termCreditLimit: null,
    terms: [],
    omittedUndated: 0,
    website: exportSite,
    notes: [],
  };
}

export function courseStatus(status: ScheduleCourse["status"], locale: Locale) {
  const names = {
    existing: ["Existing", "已有安排"],
    suggested: ["Suggested", "本次建议"],
    practicum: ["Practicum", "实习预留"],
    completed: ["Completed", "已修"],
    "in-progress": ["In progress", "在修"],
    planned: ["Planned", "已安排"],
  };
  return names[status][locale === "zh" ? 1 : 0];
}

export function termPalette(term: string) {
  return term.endsWith("8")
    ? { fill: "#ffead9", ink: "#843b0b", line: "#e48642" }
    : term.endsWith("2")
      ? { fill: "#d7f6e8", ink: "#155c49", line: "#2ca085" }
      : { fill: "#daedff", ink: "#235899", line: "#417dce" };
}

// Project one dated attempt at a time. Never copy report titles, grades,
// identifiers, section choices, notes or a personal plan name into the file.
export function semesterExport(
  plan: Plan,
  locale: Locale,
  full: boolean,
  peek?: Peek,
) {
  const result = schedule(locale, full);
  const conflicts = new Set<string>();
  const disputes = disputedAttempts(plan);
  const terms = new Map<string, ScheduleTerm>();
  const seen = new Set<string>();
  for (const { term: date, course, semester } of academicRows(
    plan,
    conflicts,
    "workload",
  )) {
    const { subject, number, status } = course;
    if (
      !subject ||
      !number ||
      course.kind !== "course" ||
      !(
        status === "in-progress" ||
        status === "planned" ||
        (status === "completed" && full)
      )
    )
      continue;
    const code = subject + " " + number;
    if (!refCodeParts(code)) continue;
    const key = code + "|" + date;
    if (!/^(Autumn|Spring|Summer)20\d{2}$/.test(date) || conflicts.has(key)) {
      result.omittedUndated++;
      continue;
    }
    if (seen.has(key)) continue;
    seen.add(key);
    const term = semesterCatalogCode(date);
    const home = semesterCampusInfo(plan, date);
    const planned = status === "planned";
    const campus =
      semester.campusConflict ||
      (home.source === "conflict" && !semester.campus)
        ? null
        : planned || semester.campus || course.personalResult?.campus
          ? academicCampus(plan, course, date, semester)
          : home.source === "semester" || home.source === "selected"
            ? home.campus
            : null;
    const row = terms.get(term) ?? {
      term,
      label: localizedTermCode(term, locale),
      homeCampus:
        home.source === "conflict" ||
        (!planned && (home.source === "default" || home.source === "profile"))
          ? null
          : home.campus,
      knownCredits: 0,
      totalLoad: 0,
      courses: [] as ScheduleCourse[],
    };
    terms.set(term, row);
    if (!row.homeCampus && planned && home.source !== "conflict")
      row.homeCampus = home.campus;
    const placement = course.catalogPlacement;
    const validPlacement =
      placement &&
      placement.term === date &&
      placement.campus === campus &&
      (!placement.homeCampus || placement.homeCampus === home.campus);
    const offering = campus
      ? peek?.({
          subject,
          number,
          campus,
          term,
          career: validPlacement ? placement.career : undefined,
        })?.course
      : null;
    const fixed =
      offering && offering.creditsMin === offering.creditsMax
        ? offering.creditsMin
        : null;
    const credits = disputes.has(key) ? null : planned ? fixed : course.credits;
    const estimatedHours =
      planned && credits === null && campus && !offering
        ? validPlacement
          ? placement.hours
          : pathwayReference(course, date, campus)
        : null;
    const value = credits ?? estimatedHours;
    row.knownCredits = Number((row.knownCredits + (credits ?? 0)).toFixed(6));
    row.totalLoad =
      row.totalLoad === null || value === null
        ? null
        : Number((row.totalLoad + value).toFixed(6));
    row.courses.push({
      code,
      status,
      campus,
      title:
        typeof offering?.title === "string"
          ? offering.title.trim() || null
          : null,
      credits,
      estimatedHours,
      needsReview: credits === null || !campus,
    });
  }
  result.terms = [...terms.values()].sort((a, b) =>
    a.term.localeCompare(b.term),
  );
  result.notes = campusNotes(result.terms, locale);
  return checkedSchedule(result);
}

// The solver's terms own their rows and their loads. Including prior records
// only prepends/appends dated attempts outside that range and annotates matches.
// Current preview edits always take precedence over the saved semester board.
export function scheduleForStudy(
  doc: StudyDocumentV2,
  input?: StudyInput,
  peek?: Peek,
): ScheduleDocument {
  const locale =
    doc.locale ?? (doc.terms.some((t) => /季/.test(t.label)) ? "zh" : "en");
  const result = schedule(locale, !!input);
  result.program = {
    code: doc.program.code,
    title: doc.program.title,
    career: doc.program.career,
    version: doc.program.version,
  };
  result.degreeTarget = doc.degreeTarget && {
    basis: doc.degreeTarget.basis,
    credits: doc.degreeTarget.credits,
  };
  result.termCreditLimit = doc.termCreditLimit;
  const index = input ? campusIndex(input) : null;
  const board = input ? semesterExport(input.plan, locale, true, peek) : null;
  const dates = new Set(doc.terms.map((t) => t.term));
  const records = new Map(board?.terms.map((t) => [t.term, t]));
  result.terms = doc.terms.map(
    ({ term, label, homeCampus, knownCredits, totalLoad, courses }) => ({
      term,
      label,
      homeCampus,
      knownCredits,
      totalLoad,
      courses: courses.map(
        ({
          code,
          title,
          campus,
          source,
          credits,
          estimatedHours,
          needsReview,
        }) => {
          const recorded =
            source === "existing"
              ? records
                  .get(term)
                  ?.courses.find((c) => c.code === code && c.campus === campus)
              : null;
          const parts = refCodeParts(code);
          const publicTitle =
            title?.trim() ||
            recorded?.title ||
            (parts &&
              peek?.({ ...parts, campus, term })?.course.title?.trim()) ||
            null;
          return {
            code,
            title: publicTitle,
            campus,
            credits,
            estimatedHours,
            needsReview,
            status: recorded?.status ?? source,
          };
        },
      ),
    }),
  );
  if (board) {
    result.omittedUndated = board.omittedUndated;
    for (const row of board.terms) {
      if (dates.has(row.term)) continue;
      const courses = row.courses.filter(
        (c) => c.status === "completed" || c.status === "in-progress",
      );
      if (!courses.length) continue;
      for (const c of courses)
        if (!c.title && c.campus)
          c.title = index?.at(c.code, row.term, c.campus)?.title ?? null;
      const knownCredits = Number(
        courses.reduce((sum, c) => sum + (c.credits ?? 0), 0).toFixed(6),
      );
      result.terms.push({
        ...row,
        courses,
        knownCredits,
        totalLoad: courses.every((c) => c.credits !== null)
          ? knownCredits
          : null,
      });
    }
    result.terms.sort((a, b) => a.term.localeCompare(b.term));
  }
  result.notes = [
    ...campusNotes(result.terms, locale),
    ...studyNotes(doc, locale),
  ];
  return checkedSchedule(result);
}
