import { academicRows } from "./academic-evidence.ts";
import { periodLabel } from "./degree-policy.ts";
import { catalogSource } from "./study-source-url.ts";
import type { Locale } from "../i18n.ts";
import type { StudyInput, StudyPlan } from "./reference-solver.ts";
import { assessStudy } from "./study-assessment.ts";
import { relevantEntry } from "./college-entry.ts";
import { studyExport } from "./study-export.ts";
import {
  studyExportV2Schema,
  type StudyDocumentV2,
} from "./study-export-schema.ts";
export type { StudyDocumentV2 } from "./study-export-schema.ts";

export function studyExportV2(
  input: StudyInput,
  preview: StudyPlan,
  locale: Locale,
): StudyDocumentV2 {
  const base = studyExport(input, preview, locale);
  const assessment = assessStudy(input, preview, base.terms);
  const { search, counts, limits, coverage, certainty, apply } = assessment;
  const periods = new Set(base.terms.map((row) => row.term));
  const inScope = (term: string | null) =>
    term && periods.has(term) ? term : null;
  const findings: StudyDocumentV2["findings"] = assessment.findings.map(
    (issue, i) => ({
      id: "r" + (i + 1),
      code: issue.code,
      severity: issue.severity,
      action: issue.action,
      terms: [...new Set(issue.terms.filter((t) => periods.has(t)))],
      courses: [...issue.courses],
      sourceIds: [],
    }),
  );
  const sources: StudyDocumentV2["sources"] = [];
  const assumptions = new Set<StudyDocumentV2["assumptions"][number]>();
  if (base.degreeTarget?.basis === "estimate")
    assumptions.add("target_estimate");
  if (certainty !== "verified_in_scope")
    assumptions.add("eligibility_unconfirmed");
  if (base.review.limited && !limits.length)
    assumptions.add("limit_not_recorded");

  // IDs are local to this file. An earlier catalog observation identifies a
  // teaching campus and term, never a registration, account or database row.
  const records = academicRows(input.plan, undefined, "workload");
  function existingOrigin(term: string, code: string) {
    const matches = records.filter(
      (r) =>
        r.term === periodLabel(term) &&
        r.course.subject + " " + r.course.number === code &&
        !["withdrawn", "failed", "dropped"].includes(r.course.status),
    );
    if (matches.length !== 1) return "existing_unknown";
    const { course, source } = matches[0];
    if (course.studySuggestion?.term === periodLabel(term))
      return "accepted_suggestion";
    if (source?.source === "manual") return "manual";
    if (
      source &&
      [
        "student-plan",
        "standard-audit",
        "expanded-audit",
        "compact-audit",
      ].includes(source.source)
    )
      return "imported";
    return "existing_unknown";
  }
  let position = 0;
  const terms = base.terms.map((row) => ({
    ...row,
    courses: row.courses.map(
      (course): StudyDocumentV2["terms"][number]["courses"][number] => {
        const { code, campus, observedTerm } = course;
        const item = [...preview.picks, ...(preview.reservations ?? [])].find(
          (x) => x.code === code && x.term === row.term && x.campus === campus,
        );
        const h = item?.history;
        const kind =
          h && observedTerm && !input.catalog.terms.includes(observedTerm)
            ? "history"
            : "catalog";
        let sourceId: string | null = null;
        if (observedTerm) {
          const existing = sources.find(
            (s) =>
              s.kind === kind && s.campus === campus && s.term === observedTerm,
          );
          sourceId = existing?.id ?? "s" + (sources.length + 1);
          if (!existing)
            sources.push({
              id: sourceId,
              url: catalogSource,
              kind,
              term: observedTerm,
              campus,
            });
        }
        const reviewIds: string[] = [];
        for (const issue of findings) {
          if (
            !issue.courses.includes(code) ||
            (issue.terms.length && !issue.terms.includes(row.term))
          )
            continue;
          reviewIds.push(issue.id);
          if (sourceId && !issue.sourceIds.includes(sourceId))
            issue.sourceIds.push(sourceId);
        }
        if (course.estimatedHours !== null) assumptions.add("forecast_hours");
        return {
          ...course,
          ...(h && {
            history: {
              known: h.known,
              observed: h.observed,
              reason: h.reason,
              simulationOnly: h.simulationOnly,
              observations: h.observations.map(({ term, state }) => ({
                term,
                state,
              })),
            },
          }),
          id: "c" + ++position,
          origin:
            course.source === "existing"
              ? existingOrigin(row.term, code)
              : course.source,
          locked:
            course.source === "existing" ||
            !!input.options.adjustments?.some((e) =>
              e.kind === "pool"
                ? e.codes.includes(code)
                : e.code === code &&
                  (!("term" in e) || e.term === row.term) &&
                  (!("campus" in e) || e.campus === campus),
            ),
          sourceId,
          reviewIds,
          evidenceLevel:
            course.credits !== null
              ? "known_hours"
              : course.estimatedHours !== null
                ? "estimated_hours"
                : "unknown",
        };
      },
    ),
  }));
  const result = studyExportV2Schema.safeParse({
    locale,
    ...base,
    entryGuidance: relevantEntry(input, preview, locale).map(
      ({ title, detail, source }) => ({ title, detail, source }),
    ),
    schema: "waho.study-plan.v2",
    terms,
    sources,
    findings,
    assumptions: [...assumptions],
    review: {
      ...base.review,
      coverage,
      certainty,
      apply,
      targetTerm: inScope(assessment.targetTerm),
      witnessEndTerm: inScope(assessment.witnessEndTerm),
      flaggedCourses: counts.flaggedCourses,
      distinctIssues: counts.distinctIssues,
      search: {
        scope: search.scope,
        result: search.result,
        proof: search.proof,
        optimal: search.optimal,
        outputTruncated: search.outputTruncated,
        limitedBy: [...new Set(limits)],
      },
    },
    risks: (preview.risks ?? [])
      .filter((r) =>
        terms.some(
          (t) =>
            t.term === r.term && t.courses.some((c) => c.code === r.course),
        ),
      )
      .map((r) => ({
        course: r.course,
        term: r.term,
        ...(r.event === "forceTerm" && { destinationTerm: r.destinationTerm }),
        event: r.event,
        outcome: r.outcome,
        affected: [
          ...new Set(
            r.affected.filter((c) =>
              terms.some((t) => t.courses.some((row) => row.code === c)),
            ),
          ),
        ],
        ...(r.conditionalChain && { conditionalChain: true }),
        provenDelayTerms: r.provenDelayTerms,
      })),
  });
  if (!result.success) throw Error("invalid_study_export");
  return result.data;
}
