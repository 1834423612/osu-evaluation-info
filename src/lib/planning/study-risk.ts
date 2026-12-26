import type { StudyPlan, StudyInput } from "./reference-solver.ts";
import { studySnapshot } from "./reference-solver.ts";
import { studyStamp } from "./study-session.ts";
import { policyVersion } from "./study-candidate.ts";
import {
  counterfactual,
  type Outcome,
  type StudyEvent,
} from "./study-counterfactual.ts";
import { rankRiskWindows } from "./study-risk-graph.ts";

export type StudyRisk = {
  course: string;
  // Keep links anchored to the original pick, even if a forced move times out.
  term: string;
  destinationTerm?: string;
  chain: string[];
  conditionalChain?: boolean;
  affected: string[];
  candidateTerms: string[];
  validatedTerms: string[];
  unexploredTerms: string[];
  ruledOutTerms: string[];
  latestCandidate: string | null;
  latestWitness: string | null;
  event: StudyEvent["kind"];
  outcome: Outcome;
  provenDelayTerms: number | null;
  lastTerm: string | null;
  reason?: string;
  key: string;
};
export type RiskRequest = { event: StudyEvent; extend?: boolean };
type Options = { deadline?: number; request?: RiskRequest; nodes?: number };
const sorted = (xs: string[]) => Array.from(new Set(xs)).sort();
export function probeRisks(
  input: StudyInput,
  preview: StudyPlan,
  { deadline = performance.now() + 1500, request, nodes = 60000 }: Options = {},
): StudyRisk[] {
  if (
    preview.key !== studySnapshot(input) ||
    preview.publication !== input.catalog.publication
  )
    throw Error("stale_preview");
  if (!request) deadline = Math.min(deadline, performance.now() + 1500) - 65;
  const graph = rankRiskWindows(input, preview);
  const seen = new Set<string>();
  const events: StudyEvent[] = request
    ? [request.event]
    : graph.flatMap((r): StudyEvent[] => {
        const group = r.group.slice().sort().join("|");
        if (!r.term || seen.has(group) || seen.size >= 3) return [];
        seen.add(group);
        return [{ kind: "missed", code: r.course, term: r.term }];
      });
  return events.map((event): StudyRisk => {
    const row = graph.find((x) => x.course === event.code);
    const candidates = sorted(row?.candidateTerms ?? []);
    const validated = new Set<string>(),
      ruledOut = new Set<string>();
    const selected = preview.picks.find((p) => p.code === event.code);
    if (
      selected &&
      preview.report?.proof === "witness" &&
      !preview.blockedByExisting &&
      !preview.gaps.length &&
      !preview.budget?.remaining &&
      !preview.degree?.some(
        (d) => d.state === "missing" || d.state === "partial",
      )
    )
      validated.add(selected.term);
    const extend = !!request?.extend;
    const result = counterfactual(input, preview, event, {
      deadline,
      nodes,
      extend,
    });
    const witness =
      result.outcome === "witness_on_time" ||
      result.outcome === "witness_later";
    if (
      witness &&
      ["forceTerm", "excludeTerm", "lostOffering"].includes(event.kind)
    ) {
      const placed = result.preview.picks.find((p) => p.code === event.code);
      if (placed && candidates.includes(placed.term))
        validated.add(placed.term);
    }
    // A missed-course witness is conditional on a different prefix. Do not promote
    // an excluded offering, or an incomplete search, to a proven time window.
    if (
      request &&
      event.kind === "forceTerm" &&
      result.outcome === "proved_no_in_horizon"
    )
      ruledOut.add(event.term);
    if (request && event.kind === "missed" && performance.now() < deadline) {
      for (const term of candidates
        .slice()
        .reverse()
        .filter((t) => !validated.has(t))
        .slice(0, 3)) {
        if (performance.now() >= deadline) break;
        const check = counterfactual(
          input,
          preview,
          { kind: "forceTerm", term, code: event.code },
          { deadline, nodes },
        );
        if (check.outcome === "witness_on_time") validated.add(term);
        if (check.outcome === "proved_no_in_horizon") ruledOut.add(term);
      }
    }
    const confirmed = sorted([...validated]);
    return {
      key: studyStamp([
        preview.key,
        preview.witness?.assignment,
        policyVersion,
        event,
        extend,
      ]),
      course: event.code,
      term: selected?.term ?? event.term,
      ...(event.kind === "forceTerm" && { destinationTerm: event.term }),
      event: event.kind,
      candidateTerms: candidates,
      validatedTerms: confirmed,
      ruledOutTerms: sorted([...ruledOut]),
      unexploredTerms: candidates.filter(
        (t) => !validated.has(t) && !ruledOut.has(t),
      ),
      latestCandidate: candidates.at(-1) ?? null,
      latestWitness: confirmed.at(-1) ?? null,
      affected: row?.affected ?? [],
      chain: row?.chain ?? [event.code],
      ...(row?.conditionalChain && { conditionalChain: true }),
      outcome: result.outcome,
      lastTerm: result.lastTerm,
      provenDelayTerms: result.provenDelayTerms,
      ...(result.reason && { reason: result.reason }),
    };
  });
}
