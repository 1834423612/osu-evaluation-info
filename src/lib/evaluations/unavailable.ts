import type { CourseEvaluationSummary, EvaluationSource } from "./types";
import { SCORING_POLICY } from "./scoring.ts";

export const unavailableSource: EvaluationSource = {
  provider: "OSU Explorance Blue",
  url: "https://osu.bluera.com/osubpi/fbview.aspx",
  mode: "unavailable",
  importedAt: null,
  latestTerm: null,
  coverage: null,
};

export function unavailableEvaluation(
  instructors: CourseEvaluationSummary["instructors"] = [],
): CourseEvaluationSummary {
  return {
    status: "unavailable",
    primary: null,
    metrics: [],
    instructors,
    source: { ...unavailableSource },
    methodologyVersion: SCORING_POLICY.version,
  };
}
