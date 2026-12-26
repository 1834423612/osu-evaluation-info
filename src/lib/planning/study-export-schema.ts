import { z } from "zod";
import { exportSite } from "../timetable/export-name.ts";
import { studySourceUrl, catalogSource } from "./study-source-url.ts";
import { refCodeParts, referenceCampuses } from "./reference-model.ts";
import { searchReportSchema } from "./solver-status.ts";

const campus = z.enum(referenceCampuses);
const term = z.string().regex(/^1\d{2}[248]$/);
const code = z.string().refine((value) => !!refCodeParts(value));
const hours = z
  .number()
  .nonnegative()
  .refine(
    (n) =>
      Number.isSafeInteger(Math.round(n * 1e6)) &&
      n === Math.round(n * 1e6) / 1e6,
  );
const count = z.int().nonnegative();
const courseId = z.string().regex(/^c[1-9]\d*$/);
const reviewId = z.string().regex(/^r[1-9]\d*$/);
const sourceId = z.string().regex(/^s[1-9]\d*$/);
const unique = (values: string[]) => new Set(values).size === values.length;

// Guidance uses reviewed public pages. The graduate directory has a numeric
// program selector, never a general-purpose query string or tracking token.
const guidanceUrl = z
  .string()
  .refine((value) => studySourceUrl(value) === value);
const course = z.strictObject({
  code,
  title: z.string().nullable(),
  titleTerm: term.optional(),
  source: z.enum(["existing", "suggested", "practicum"]),
  campus,
  observedTerm: term.nullable(),
  credits: hours.nullable(),
  estimatedHours: hours.nullable(),
  needsReview: z.boolean(),
});
const semester = z.strictObject({
  term,
  label: z.string(),
  homeCampus: campus,
  published: z.boolean(),
  blocked: z.boolean(),
  knownCredits: hours,
  reservedHours: hours,
  totalLoad: hours.nullable(),
  courses: z.array(course),
});
const review = z.strictObject({
  blockedByExisting: z.boolean(),
  limited: z.boolean(),
  gaps: count,
  checks: count,
});
const base = {
  program: z.strictObject({
    code: z.string(),
    title: z.string(),
    career: z.string(),
    version: z.string(),
  }),
  degreeTarget: z
    .strictObject({
      credits: hours,
      basis: z.enum(["program", "estimate", "custom"]),
    })
    .nullable(),
  termCreditLimit: hours,
  entryGuidance: z.array(
    z.strictObject({
      title: z.string(),
      detail: z.string(),
      source: guidanceUrl,
    }),
  ),
};
const semestersInOrder = (rows: { term: string }[]) =>
  rows.every((row, i) => !i || row.term > rows[i - 1].term);
export const studyExportV1Schema = z.strictObject({
  schema: z.literal("waho.study-plan.v1"),
  ...base,
  review,
  terms: z.array(semester).refine(semestersInOrder),
  website: z.literal(exportSite).optional(),
});

const finding = z.strictObject({
  id: reviewId,
  code: z.enum([
    "forecast_only",
    "rule_conflict",
    "rule_incomplete",
    "degree_unmapped",
    "entry_pending",
    "specialization_pending",
    "standing_unknown",
    "visit_review",
    "visit_blocked",
    "hours_unknown",
    "load_exceeded",
    "last_window",
    "no_alternate_found",
    "search_incomplete",
    "section_unverified",
    "existing_conflict",
    "transition_review",
    "prerequisite_unmet",
    "credit_shortfall",
    "source_unavailable",
  ]),
  severity: z.enum(["block", "review", "risk", "info"]),
  terms: z.array(term).refine(unique),
  courses: z.array(code).refine(unique),
  sourceIds: z.array(sourceId).refine(unique),
  action: z.enum(["show_rule", "compare", "retry", "inspect", "ask_advisor"]),
});
const seasonHistory = z
  .strictObject({
    observations: z
      .array(
        z.strictObject({
          term,
          state: z.enum(["offered", "absent", "unknown", "ambiguous"]),
        }),
      )
      .length(3),
    known: count.max(3),
    observed: count.max(3),
    simulationOnly: z.boolean(),
    reason: z.enum([
      "published",
      "regular",
      "limited",
      "recent_absence",
      "old",
      "unavailable",
      "rule_season",
      "ambiguous",
    ]),
  })
  .refine(
    (v) =>
      v.known ===
        v.observations.filter(
          (r) => r.state === "offered" || r.state === "absent",
        ).length &&
      v.observed ===
        v.observations.filter((r) => r.state === "offered").length &&
      v.observations.every(
        (r, i) =>
          !i || Number(r.term) - Number(v.observations[i - 1].term) === 10,
      ),
  );
const detailedCourse = course.extend({
  history: seasonHistory.optional(),
  id: courseId,
  origin: z.enum([
    "existing_unknown",
    "accepted_suggestion",
    "manual",
    "imported",
    "suggested",
    "practicum",
  ]),
  locked: z.boolean().optional(),
  reviewIds: z.array(reviewId).refine(unique),
  sourceId: sourceId.nullable(),
  evidenceLevel: z.enum(["known_hours", "estimated_hours", "unknown"]),
});
const risk = z.strictObject({
  course: code,
  term,
  destinationTerm: term.optional(),
  event: z.enum([
    "excludeTerm",
    "missed",
    "forceTerm",
    "lostOffering",
    "admissionDelayed",
    "removePin",
  ]),
  outcome: z.enum([
    "witness_on_time",
    "witness_later",
    "proved_no_in_horizon",
    "incomplete",
    "not_applicable",
  ]),
  affected: z.array(code).refine(unique),
  conditionalChain: z.boolean().optional(),
  provenDelayTerms: count.nullable(),
});
export const studyExportV2Schema = z
  .strictObject({
    schema: z.literal("waho.study-plan.v2"),
    locale: z.enum(["zh", "en"]).optional(),
    ...base,
    review: review.extend({
      coverage: z.enum(["covered", "partial", "unknown", "invalid"]),
      certainty: z.enum([
        "verified_in_scope",
        "conditional",
        "insufficient",
        "blocked",
      ]),
      apply: z.enum(["ready", "acknowledge", "scenario_only", "blocked"]),
      targetTerm: term.nullable(),
      witnessEndTerm: term.nullable(),
      flaggedCourses: count,
      distinctIssues: count,
      search: searchReportSchema
        .pick({
          scope: true,
          result: true,
          proof: true,
          optimal: true,
          limitedBy: true,
          outputTruncated: true,
        })
        .refine((s) => unique(s.limitedBy)),
    }),
    terms: z
      .array(semester.extend({ courses: z.array(detailedCourse) }))
      .refine(semestersInOrder),
    sources: z.array(
      z.strictObject({
        id: sourceId,
        url: z.literal(catalogSource).optional(),
        kind: z.enum(["catalog", "history"]),
        term,
        campus,
      }),
    ),
    assumptions: z
      .array(
        z.enum([
          "forecast_hours",
          "target_estimate",
          "eligibility_unconfirmed",
          "limit_not_recorded",
        ]),
      )
      .refine(unique),
    findings: z.array(finding),
    risks: z.array(risk),
    website: z.literal(exportSite).optional(),
  })
  .superRefine((doc, ctx) => {
    const invalid = (key: string) =>
      ctx.addIssue({
        code: "custom",
        message: "Invalid study export reference",
        path: [key],
      });
    const periods = new Set(doc.terms.map((row) => row.term));
    const sources = new Map(doc.sources.map((s) => [s.id, s]));
    const findings = new Map(doc.findings.map((f) => [f.id, f]));
    const courses = doc.terms.flatMap((row) => row.courses);
    if (sources.size !== doc.sources.length) invalid("sources");
    if (findings.size !== doc.findings.length) invalid("findings");
    if (!unique(courses.map((c) => c.id))) invalid("terms");
    if (
      doc.review.distinctIssues !== findings.size ||
      doc.review.flaggedCourses !==
        courses.filter((c) => c.needsReview).length ||
      [doc.review.targetTerm, doc.review.witnessEndTerm].some(
        (t) => t !== null && !periods.has(t),
      )
    )
      invalid("review");
    for (const f of findings.values()) {
      if (
        f.terms.some((t) => !periods.has(t)) ||
        f.sourceIds.some((id) => !sources.has(id))
      )
        invalid("findings");
    }
    for (const row of doc.terms)
      for (const c of row.courses) {
        // An observation may legitimately predate the planning horizon.
        const source = c.sourceId && sources.get(c.sourceId);
        if (
          c.observedTerm !== null
            ? !source ||
              source.term !== c.observedTerm ||
              source.campus !== c.campus ||
              source.term > row.term
            : !!c.sourceId
        )
          invalid("sources");
        if (
          (c.history &&
            (c.credits !== null ||
              c.history.observations.some(
                (r) => r.term >= row.term || r.term[3] !== row.term[3],
              ))) ||
          (source && source.kind === "history" && !c.history)
        )
          invalid("sources");
        if (
          (c.source === "existing"
            ? ![
                "existing_unknown",
                "accepted_suggestion",
                "manual",
                "imported",
              ].includes(c.origin) || c.locked === false
            : c.origin !== c.source) ||
          (c.credits !== null && c.estimatedHours !== null) ||
          c.evidenceLevel !==
            (c.credits !== null
              ? "known_hours"
              : c.estimatedHours !== null
                ? "estimated_hours"
                : "unknown")
        )
          invalid("terms");
        for (const id of c.reviewIds) {
          const issue = findings.get(id);
          if (
            !issue ||
            !issue.courses.includes(c.code) ||
            (issue.terms.length && !issue.terms.includes(row.term))
          )
            invalid("findings");
        }
      }
    for (const r of doc.risks) {
      if (
        (r.event === "forceTerm"
          ? !r.destinationTerm || !periods.has(r.destinationTerm)
          : r.destinationTerm !== undefined) ||
        !doc.terms.some(
          (t) =>
            t.term === r.term && t.courses.some((c) => c.code === r.course),
        ) ||
        r.affected.some((code) => !courses.some((c) => c.code === code)) ||
        (r.provenDelayTerms !== null &&
          r.outcome !== "witness_on_time" &&
          r.outcome !== "witness_later")
      )
        invalid("risks");
    }
  });

// Strict dispatch only. Reading a legacy document never fabricates reasons,
// evidence or an authorization to apply it.
export const studyExportSchema = z.discriminatedUnion("schema", [
  studyExportV1Schema,
  studyExportV2Schema,
]);
export function parseStudyExport(value: unknown) {
  const result = studyExportSchema.safeParse(value);
  if (!result.success) throw Error("invalid_study_export");
  return result.data;
}
export type StudyDocumentV2 = z.infer<typeof studyExportV2Schema>;
