import { finalGrades, reportedGrades } from "./final-grades.ts";
import { z } from "zod";
import exploration from "./exploration-snapshot.json" with { type: "json" };
import { academicTitle } from "./academic-text.ts";
import {
  calendarSchema,
  officialCalendarPresentationSchema,
} from "../calendar/model.ts";
export const REPORT_ROWS = 1000;
const title = z.string().max(400).transform(academicTitle).optional();

// Academic labels only; no identity fields, filenames, raw documents, notes or URLs.
const term = z
  .string()
  .regex(/^(?:Autumn|Spring|Summer) ?20\d{2}$/)
  .nullable();
const credits = z.number().min(0).max(99).nullable();
const reference = z.string().regex(/^[a-z0-9-]{1,80}$/);
const appliedVersion = z
  .string()
  .regex(/^(?:AU|SP|SU)20\d{2}$/)
  .nullable();
const source = z.enum([
  "student-plan",
  "standard-audit",
  "expanded-audit",
  "compact-audit",
  "manual",
]);
const auditMode = z.enum(["official", "planned", "unknown"]);
const pdfOrigin = z.enum(["export", "browser-print"]);
const studyTerm = z.string().regex(/^1[0-8]\d[248]$/);
export const explorationStartSchema = z.object({
  start: studyTerm,
  role: z.enum(["firstYear", "honorsOrAthlete", "change"]),
  code: z
    .string()
    .refine((code) => exploration.tracks.some((t) => t.code === code)),
});
const branchPath = z.string().regex(/^0(?:\.\d{6}){0,15}$/);
const regionalCampus = z.enum(["MNS", "LMA", "MRN", "NWK", "WST"]);
// Private scenario defaults only, scoped by the attached reference identity.
// Do not serialize self-assessed difficulty, interests, free text or progress.
export const studyGoalSchema = z
  .object({
    entry: studyTerm,
    start: studyTerm,
    graduation: studyTerm,
    summer: z.boolean(),
    campus: z.union([z.literal("COL"), regionalCampus]),
    move: studyTerm.or(z.literal("")),
    regional: z.array(regionalCampus).max(5),
    regionalFrom: studyTerm.or(z.literal("")),
    campusApproved: z.boolean(),
    admission: studyTerm.or(z.enum(["admitted", "pending"])),
    exploration: explorationStartSchema.optional(),
    specialization: studyTerm.or(z.enum(["admitted", "pending"])).optional(),
    entryPath: z
      .enum(["current_osu", "external_transfer", "unknown"])
      .optional(),
    visitMode: z.enum(["strict", "compare", "no_col", "no_travel"]).optional(),
    education: z.enum(["legacy", "auto", "new"]),
    tracks: z
      .record(branchPath, branchPath)
      .refine((t) => Object.keys(t).length <= 32),
    language: z.enum([
      "",
      "proficiency",
      "SPANISH",
      "FRENCH",
      "GERMAN",
      "CHINESE",
      "JAPANSE",
      "ITALIAN",
      "KOREAN",
      "ARABIC",
      "RUSSIAN",
      "ASL",
    ]),
    theme: z.string().regex(/^(?:T[2-8])?$/),
    connection: z.boolean(),
    recentEarthScience: z.boolean(),
    civicExempt: z.boolean(),
    complete: z.boolean(),
    forecast: z.boolean(),
    honors: z.boolean(),
    limit: z.number().min(1).max(30).multipleOf(0.5),
    target: z.number().min(1).max(300).optional(),
    // A v4 value awaiting correction. Never use this as a degree target.
    legacyTarget: z.number().positive().lt(1).optional(),
  })
  .strip()
  .refine(
    (goal) =>
      !goal.exploration ||
      (goal.exploration.start >= goal.entry &&
        goal.exploration.start <= goal.graduation),
  )
  .refine(
    (goal) => goal.target === undefined || goal.legacyTarget === undefined,
  );
const programSchema = z
  .object({
    id: reference,
    documentId: reference,
    code: z
      .string()
      .regex(/^[A-Z][A-Z0-9&-]{0,39}$/)
      .nullable(),
    title,
    declaration: z.enum(["declared", "undeclared", "unknown"]),
    appliedVersion,
    catalogTerm: term,
    remainingCredits: z.number().min(0).max(999).nullable(),
    studyGoal: studyGoalSchema.optional(),
    reference: z
      .object({
        programId: z.number().int().positive(),
        career: z
          .string()
          .regex(/^[A-Z]{2,8}$/)
          .optional(),
        campuses: z
          .array(z.string().regex(/^[A-Z0-9]{2,8}$/))
          .max(24)
          .optional(),
        versionId: z.number().int().positive(),
        edition: z.string().regex(/^\d{8}-r\d{2}$/),
        treeId: z.string().regex(/^\d+\.[0-9a-f]{20}$/),
        label: z.string().regex(/^[a-zA-Z0-9 -]{1,48}$/),
        state: z.string().regex(/^[a-z_]{1,48}$/),
      })
      .strip()
      .optional(),
  })
  .strip();
const requirementSchema = z
  .object({
    id: reference,
    documentId: reference,
    programId: reference,
    parentId: reference.nullable(),
    hierarchyReviewed: z.boolean().optional(),
    referenceRule: z
      .object({
        path: z.string().regex(/^0(?:\.\d{6}){0,15}$/),
        children: z.number().int().min(0).max(1000).nullable(),
        grade: z
          .string()
          .regex(/^[A-FSU][+-]?$/)
          .nullable(),
        check: z.boolean(),
        review: z.boolean(),
        restricted: z.boolean().optional(),
        exactChildren: z.boolean().optional(),
        exactCourses: z.boolean().optional(),
        exactCredits: z.boolean().optional(),
        optional: z.boolean(),
        priority: z.number().finite().nullable(),
      })
      .strip()
      .optional(),
    title,
    reportedTerm: term.unwrap().optional(),
    auditConditions: z
      .object({
        grade: z
          .string()
          .regex(/^[A-FSU][+-]?$/)
          .optional(),
        gpa: z.number().min(0).max(4).optional(),
        differentSubjects: z.literal(true).optional(),
        passLimit: z.number().min(0).max(999).optional(),
        transferLimit: z.number().min(0).max(999).optional(),
        departments: z
          .array(z.string().regex(/^[A-Z&]{2,12}$/))
          .max(200)
          .optional(),
        excluded: z
          .array(
            z.string().regex(/^[A-Z][A-Z&]{1,11} \d{4}(?:\.\d{1,2})?[A-Z]?$/),
          )
          .max(3000)
          .optional(),
      })
      .strip()
      .optional(),
    reportedStatus: z
      .enum(["completed", "in-progress", "planned", "remaining"])
      .optional(),
    category: z
      .enum([
        "general",
        "launch",
        "writing",
        "math",
        "arts",
        "history",
        "science",
        "social",
        "diversity",
        "citizenship",
        "reflection",
        "core",
        "electives",
        "survey",
      ])
      .optional(),
    kind: z.enum(["all", "any", "credits", "courses", "unknown"]),
    minimumCredits: z.number().min(0).max(999).nullable(),
    minimumCourses: z.number().int().min(0).max(100).nullable(),
    alternatives: z
      .array(
        z
          .object({
            subject: z.string().regex(/^[A-Z][A-Z& ]{1,11}$/),
            number: z.string().regex(/^\d{4}(?:\.\d{1,2})?[A-Z]?$/),
            evidenceRole: z
              .enum(["observation", "option", "unknown"])
              .optional(),
          })
          .strip(),
      )
      .max(3000),
    page: z.number().int().min(1).max(200).nullable(),
  })
  .strip();
export const courseSchema = z
  .object({
    id: reference.optional(),
    documentId: reference.optional(),
    subject: z
      .string()
      .regex(/^[A-Z][A-Z& ]{1,11}$/)
      .nullable(),
    number: z
      .string()
      .regex(/^\d{4}(?:\.\d{1,2})?[A-Z]?$/)
      .nullable(),
    title,
    term: term.optional(),
    section: z
      .string()
      .regex(/^[A-Z0-9]{1,8}$/)
      .optional(),
    session: z.enum(["1", "2"]).optional(),
    kind: z.enum(["course", "placeholder"]),
    evidenceRole: z.enum(["observation", "option", "unknown"]).optional(),
    credits,
    // Private workload estimate only. Never use it as enrollment, a catalog
    // match, earned credit, or hours for a result.
    pathwayEstimate: z
      .object({
        code: z
          .string()
          .regex(/^[A-Z][A-Z& ]{1,11} \d{4}(?:\.\d{1,2})?[A-Z]?$/),
        term: z.string().regex(/^(?:Autumn|Spring|Summer)20\d{2}$/),
        campus: z.enum(["COL", "MNS", "LMA", "MRN", "NWK", "WST"]),
        hours: z.number().min(0).max(99),
      })
      .optional(),
    // A local reminder only. It cannot certify hours or a rule assignment.
    studySuggestion: z
      .object({
        kind: z.enum(["season", "choice", "elective"]),
        term: z.string().regex(/^(?:Autumn|Spring|Summer)20\d{2}$/),
        observedTerm: z.string().regex(/^1\d{2}[248]$/),
        // Advisory context only. Eligibility is recomputed on every read.
        intent: z
          .object({
            programId: z.number().int().positive(),
            versionId: z.number().int().positive(),
            treeId: z.string().regex(/^\d+\.[0-9a-f]{20}$/),
            edition: z.string().regex(/^\d{8}-r\d{2}$/),
            path: branchPath,
          })
          .optional(),
      })
      .optional(),
    // A copied draft can retain the requested campus, never another
    // student's proof of credits or release-specific allocation.
    draftCampus: z
      .object({
        term: z.string().regex(/^(?:Autumn|Spring|Summer)20\d{2}$/),
        homeCampus: z.enum(["COL", "MNS", "LMA", "MRN", "NWK", "WST"]),
        campus: z.enum(["COL", "MNS", "LMA", "MRN", "NWK", "WST"]),
      })
      .refine((d) => (d.homeCampus === "COL") !== (d.campus === "COL"))
      .optional(),
    catalogPlacement: z
      .object({
        // Only an explicitly chosen, secondary offering can differ from
        // the semester's home campus. Both identities expire on a move.
        homeCampus: z
          .enum(["COL", "MNS", "LMA", "MRN", "NWK", "WST"])
          .optional(),
        term: z.string().regex(/^(?:Autumn|Spring|Summer)20\d{2}$/),
        campus: z.enum(["COL", "MNS", "LMA", "MRN", "NWK", "WST"]),
        career: z
          .string()
          .regex(/^[A-Za-z-]{2,24}$/)
          .optional(),
        hours: z.number().min(0).max(99),
      })
      .optional(),
    status: z.enum([
      "planned",
      "completed",
      "in-progress",
      "unknown",
      "withdrawn",
      "dropped",
      "failed",
    ]),
    // The original report and a private annotation are independent evidence.
    bdpGrade: z.enum(reportedGrades).optional(),
    personalResult: z
      .object({
        term: z.string().regex(/^(?:Autumn|Spring|Summer)20\d{2}$/),
        campus: z.enum(["COL", "MNS", "LMA", "MRN", "NWK", "WST"]).optional(),
        hours: z.number().min(0).max(99).optional(),
        grade: z.enum(finalGrades).optional(),
      })
      .optional(),
    userStatus: z
      .enum(["registered", "dropped-no-w", "withdrawn-w"])
      .optional(),
    repeated: z.boolean().optional(),
    page: z.number().int().min(1).max(200).nullable(),
  })
  .strip();
export function academicYear(term: string) {
  return Number(term.slice(-4)) - Number(!term.startsWith("Autumn"));
}
// v7 writers strip report dates, transcript scope and audit conditions on save.
// Stored plans and both write handshakes must advance together.
export const PLAN_SCHEMA_VERSION = 8;
export const planFormatHeaders = {
  "X-Waho-Planning-Format": String(PLAN_SCHEMA_VERSION),
} as const;

const planObject = z
  .object({
    schemaVersion: z.literal(PLAN_SCHEMA_VERSION),
    schedule: z
      .object({
        calendars: z.array(calendarSchema).max(40).optional(),
        officialCalendarPresentation:
          officialCalendarPresentationSchema.optional(),
        groups: z
          .array(
            z
              .object({
                id: reference,
                kind: z.enum(["requirement", "alternatives"]),
                requirementId: reference.optional(),
                title,
                term,
                courseIds: z.array(reference).max(100),
                selectedCourseId: reference.nullable().optional(),
                credits: z
                  .record(reference, z.number().min(0).max(99))
                  .optional(),
              })
              .strip(),
          )
          .max(200)
          .optional(),
        // A reversible display preference only. The imported courses stay intact.
        hiddenUnassignedIds: z.array(reference).max(1000).optional(),
        // A removed year may contain generated terms, so an empty array is meaningful.
        removedYears: z
          .record(
            z.string().regex(/^(?:1999|20\d{2})$/),
            z
              .array(z.string().regex(/^(?:Autumn|Spring|Summer)20\d{2}$/))
              .max(3),
          )
          .refine((years) =>
            Object.entries(years).every(
              ([year, terms]) =>
                new Set(terms).size === terms.length &&
                terms.every((t) => academicYear(t) === Number(year)),
            ),
          )
          .optional(),
        sectionChoices: z
          .record(
            z.string().regex(/^(?:Autumn|Spring|Summer)20\d{2}$/),
            z.record(
              z.string().max(30),
              z.array(z.string().regex(/^[a-zA-Z0-9-]{1,80}$/)).max(12),
            ),
          )
          .optional(),
        simulationPreferences: z
          .record(
            z.string().regex(/^(?:Autumn|Spring|Summer)20\d{2}$/),
            z.object({
              compact: z.boolean(),
              buffer: z.number().int().min(0).max(120),
              blocked: z
                .array(
                  z
                    .object({
                      days: z
                        .array(z.number().int().min(0).max(6))
                        .min(1)
                        .max(7),
                      start: z.number().int().min(0).max(1439),
                      end: z.number().int().min(1).max(1440),
                    })
                    .refine((b) => b.start < b.end),
                )
                .max(30),
            }),
          )
          .optional(),
        campuses: z
          .record(
            z.string().regex(/^(?:Autumn|Spring|Summer)20\d{2}$/),
            z.enum(["COL", "MNS", "LMA", "MRN", "NWK", "WST"]),
          )
          .optional(),
        terms: z
          .array(z.string().regex(/^(?:Autumn|Spring|Summer)20\d{2}$/))
          .max(24),
        placements: z
          .array(z.object({ courseId: reference, term }).strip())
          .max(1000),
      })
      .strip()
      .default({ terms: [], placements: [] }),
    hiddenPrograms: z
      .array(z.string().regex(/^[A-Z][A-Z0-9&-]{0,39}$/))
      .max(100)
      .optional(),
    documents: z
      .array(
        z
          .object({
            id: reference,
            source,
            pdfOrigin,
            auditMode,
            catalogTerm: term,
            // Optional source metadata only. No file names, institution
            // names, student identifiers or local upload timestamps.
            asOf: z.iso.date().optional(),
            profileCampus: z
              .enum(["COL", "MNS", "LMA", "MRN", "NWK", "WST"])
              .optional(),
            transferTranscript: z.literal(true).optional(),
          })
          .strip(),
      )
      .max(40)
      .default([]),
    programs: z.array(programSchema).max(100).default([]),
    requirements: z.array(requirementSchema).max(6000).default([]),
    allocations: z
      .array(
        z
          .object({
            courseId: reference,
            requirementId: reference,
            confirmed: z.boolean(),
          })
          .strip(),
      )
      .max(12000)
      .default([]),
    pdfOrigin: z.enum(["export", "browser-print"]).default("export"),
    source: z.enum([
      "student-plan",
      "standard-audit",
      "expanded-audit",
      "compact-audit",
      "manual",
    ]),
    auditMode: z.enum(["official", "planned", "unknown"]),
    appliedVersion: z
      .string()
      .regex(/^(?:AU|SP|SU)20\d{2}$/)
      .nullable(),
    catalogTerm: term,
    semesters: z
      .array(
        z
          .object({
            documentId: reference.optional(),
            term,
            campus: z
              .enum(["COL", "MNS", "LMA", "MRN", "NWK", "WST"])
              .optional(),
            // Do not fall back to the BDP profile for a term with contradictory labels.
            campusConflict: z.literal(true).optional(),
            creditOrigin: z
              .enum(["institutional", "transfer", "exam", "unknown"])
              .optional(),
            reportedCredits: credits,
            courses: z.array(courseSchema).max(REPORT_ROWS),
          })
          .strip(),
      )
      .max(200),
    reviewed: z.boolean(),
  })
  .strip();
function validatePlan(plan: z.infer<typeof planObject>, ctx: z.RefinementCtx) {
  const documents = new Set(plan.documents.map((d) => d.id));
  const programs = new Map(plan.programs.map((p) => [p.id, p]));
  const requirements = new Map(plan.requirements.map((r) => [r.id, r]));
  const courses = plan.semesters.flatMap((s) => s.courses).filter((c) => c.id);
  const courseIds = new Set(courses.map((c) => c.id));
  const issue = () =>
    ctx.addIssue({
      code: "custom",
      message: "Invalid or duplicate planning reference",
    });
  if (
    documents.size !== plan.documents.length ||
    programs.size !== plan.programs.length ||
    requirements.size !== plan.requirements.length ||
    courseIds.size !== courses.length
  )
    issue();
  if (
    new Set(plan.schedule.terms).size !== plan.schedule.terms.length ||
    new Set(plan.schedule.placements.map((p) => p.courseId)).size !==
      plan.schedule.placements.length
  )
    issue();
  for (const p of plan.schedule.placements)
    if (
      !courseIds.has(p.courseId) ||
      (p.term && !plan.schedule.terms.includes(p.term.replace(/ /g, "")))
    )
      issue();
  const groupIds = new Set<string>();
  for (const group of plan.schedule.groups ?? []) {
    if (
      groupIds.has(group.id) ||
      group.courseIds.some((id) => !courseIds.has(id)) ||
      (group.requirementId && !requirements.has(group.requirementId)) ||
      (group.selectedCourseId &&
        !group.courseIds.includes(group.selectedCourseId))
    )
      issue();
    groupIds.add(group.id);
  }
  for (const p of plan.programs)
    if (!documents.has(p.documentId) || (p.studyGoal && !p.reference)) issue();
  for (const s of plan.semesters) {
    if (s.term && (s.creditOrigin === "transfer" || s.creditOrigin === "exam"))
      issue();
    if (s.documentId && !documents.has(s.documentId)) issue();
    for (const c of s.courses) {
      if (c.documentId && !documents.has(c.documentId)) issue();
      if (
        c.studySuggestion &&
        (c.catalogPlacement ||
          c.kind !== "course" ||
          c.status !== "planned" ||
          c.credits !== null)
      )
        issue();
    }
  }
  for (const r of plan.requirements) {
    const ref = programs.get(r.programId)?.reference;
    if (
      !!ref !== !!r.referenceRule ||
      (r.referenceRule &&
        (r.reportedStatus !== undefined ||
          r.reportedTerm !== undefined ||
          r.auditConditions !== undefined ||
          r.hierarchyReviewed ||
          r.alternatives.some((a) => a.evidenceRole !== "option")))
    )
      issue();
    if (r.referenceRule) {
      const parent = r.parentId
        ? requirements.get(r.parentId)?.referenceRule
        : null;
      if (
        parent
          ? r.referenceRule.path.split(".").slice(0, -1).join(".") !==
            parent.path
          : r.referenceRule.path !== "0"
      )
        issue();
    }
    if (
      !documents.has(r.documentId) ||
      programs.get(r.programId)?.documentId !== r.documentId
    )
      issue();
    const seen = new Set([r.id]);
    let parent = r.parentId;
    while (parent) {
      const node = requirements.get(parent);
      if (!node || seen.has(parent) || node.programId !== r.programId) {
        issue();
        break;
      }
      seen.add(parent);
      parent = node.parentId;
    }
  }
  for (const a of plan.allocations)
    if (!courseIds.has(a.courseId) || !requirements.has(a.requirementId))
      issue();
}
function migrateProgram(program: unknown) {
  if (!program || typeof program !== "object" || !("studyGoal" in program))
    return program;
  const goal = program.studyGoal;
  if (!goal || typeof goal !== "object" || !("target" in goal)) return program;
  const { target, ...settings } = goal;
  return typeof target === "number" && target > 0 && target < 1
    ? { ...program, studyGoal: { ...settings, legacyTarget: target } }
    : program;
}
function migrateVersion(value: unknown) {
  if (
    value &&
    typeof value === "object" &&
    "schemaVersion" in value &&
    (value.schemaVersion === 1 ||
      value.schemaVersion === 2 ||
      value.schemaVersion === 3 ||
      value.schemaVersion === 4 ||
      value.schemaVersion === 5 ||
      value.schemaVersion === 6 ||
      value.schemaVersion === 7)
  )
    return {
      ...value,
      schemaVersion: PLAN_SCHEMA_VERSION,
      ...("programs" in value && Array.isArray(value.programs)
        ? { programs: value.programs.map(migrateProgram) }
        : {}),
    };
  return value;
}
// A scenario is a separate, bounded plan, never a recursive workspace tree.
const scenarioSchema = z
  .object({
    id: reference,
    title: z.string().trim().min(1).max(60),
    plan: z.preprocess(migrateVersion, planObject.superRefine(validatePlan)),
  })
  .strip();
export const planSchema = z
  .preprocess(
    migrateVersion,
    planObject.extend({
      scenarios: z.array(scenarioSchema).max(20).optional(),
    }),
  )
  .superRefine(validatePlan)
  .superRefine((plan, ctx) => {
    if (
      new Set(plan.scenarios?.map((scenario) => scenario.id)).size !==
      (plan.scenarios?.length ?? 0)
    )
      ctx.addIssue({ code: "custom", message: "Duplicate independent plan" });
  });
export type Plan = z.infer<typeof planSchema>;
// Old clients strip fields they do not know. Only the current format may replace
// a cloud workspace; reading/importing older backups remains supported.
const currentWriter = z.object({
  schemaVersion: z.literal(PLAN_SCHEMA_VERSION),
});
const uploadVersion = currentWriter.extend({
  scenarios: z
    .array(z.object({ plan: currentWriter }))
    .max(20)
    .optional(),
});
export const planUploadSchema = z
  .unknown()
  .refine((value) => uploadVersion.safeParse(value).success, {
    message: "Refresh to the current planning format before syncing",
  })
  .pipe(planSchema);
export type PlanCourse = z.infer<typeof courseSchema>;
export function emptyPlan(): Plan {
  return {
    schemaVersion: PLAN_SCHEMA_VERSION,
    schedule: { terms: [], placements: [] },
    documents: [],
    programs: [],
    requirements: [],
    allocations: [],
    pdfOrigin: "export",
    source: "manual",
    auditMode: "unknown",
    appliedVersion: null,
    catalogTerm: null,
    semesters: [],
    reviewed: false,
  };
}
export function serializePlan(input: unknown): string {
  const plan = planSchema.parse(input);
  return JSON.stringify(plan, null, 2);
}
export const PLAN_STORAGE_KEY = "course-atlas:private-planning:v1";
export function savePlan(storage: Pick<Storage, "setItem">, input: unknown) {
  storage.setItem(PLAN_STORAGE_KEY, serializePlan(input));
}
export function loadPlan(storage: Pick<Storage, "getItem">): Plan | null {
  const raw = storage.getItem(PLAN_STORAGE_KEY);
  return raw ? planSchema.parse(JSON.parse(raw)) : null;
}
export function courseSearchHref(course: PlanCourse): string | null {
  const value = courseSchema.parse(course);
  if (value.kind !== "course" || !value.subject || !value.number) return null;
  return "/?" + new URLSearchParams({ q: `${value.subject} ${value.number}` });
}
