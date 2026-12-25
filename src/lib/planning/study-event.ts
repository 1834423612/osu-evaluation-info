import type { Campus } from "./reference-model.ts";
import type { Experiment } from "./study-counterfactual.ts";

/** Filter eligible offerings before equivalent campuses are collapsed. Never alter catalog evidence. */
export function allowsExperiment(
  { event: e, prefix }: Experiment,
  code: string,
  term: string,
  campus: Campus,
) {
  if (e.kind === "missed") {
    const frozen = prefix.find((p) => p.code === code);
    if (frozen) return frozen.term === term && frozen.campus === campus;
    return term > e.term;
  }
  if (e.code !== code) return true;
  switch (e.kind) {
    case "forceTerm":
      return term === e.term && (!e.campus || campus === e.campus);
    case "excludeTerm":
      return term !== e.term;
    case "lostOffering":
      return term !== e.term || campus !== e.campus;
    default:
      return true;
  }
}
