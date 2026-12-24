import {
  knowledgeHints,
  knowledgeScope,
  termOrdinal,
  type KnowledgeHint,
} from "./knowledge.ts";
import type { StudyInput } from "./reference-profile.ts";
import {
  placementAt,
  validateAssignment,
  reviewMessages,
  type PlacementProblem,
  type Selection,
  type Slot,
} from "./reference-optimizer.ts";
import { createMixCost } from "./study-mix.ts";

export type SequenceRequest = {
  enabled: true;
  release?: string;
  hints?: unknown;
};
type Order = Extract<KnowledgeHint, { kind: "example_sequence" }>;
export type SequenceReview = {
  status: "ready" | "review";
  release?: string;
  conflicts: string[];
  changes: (Order & { previous: string[]; current: string[] })[];
};

function season(term: string) {
  const season = term[3] === "2" ? "SP" : term[3] === "4" ? "SU" : "AU";
  return season + "20" + term.slice(1, 3);
}
function target(input: StudyInput) {
  const { program, version } = input.tree;
  const scope = knowledgeScope.safeParse({
    program: program.code,
    version: String(version.id),
    track: "all",
    population: "all",
    career: program.career,
    campus: input.catalog.campus,
    requirementTerm: version.label,
  });
  if (!scope.success || !input.catalog.publication) return null;
  return {
    scope: scope.data,
    term: season(input.options.start),
    referenceEdition: input.tree.edition,
    catalogPublication: input.catalog.publication,
  };
}

// Only public program-level dimensions. Never send the private choice set,
// grades, track preferences, individual courses, plan IDs or student state.
export async function loadSequence(
  input: StudyInput,
  signal: AbortSignal,
  transport: typeof fetch = fetch,
): Promise<SequenceRequest> {
  const expected = target(input);
  const review = { enabled: true as const };
  if (!expected) return review;
  const params = new URLSearchParams({
    ...expected.scope,
    term: expected.term,
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      signal.throwIfAborted();
      const response = await transport("/api/planning/knowledge?" + params, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
        mode: "same-origin",
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        referrerPolicy: "no-referrer",
      });
      if (!response.ok || response.redirected) return review;
      const value = await response.json();
      signal.throwIfAborted();
      const release = value?.knowledgeRelease;
      if (
        typeof release !== "string" ||
        !/^[a-f0-9]{64}$/.test(release) ||
        value.hasMore
      )
        return review;
      if (
        value.referenceEdition !== expected.referenceEdition ||
        value.catalogPublication !== expected.catalogPublication
      )
        continue;
      const context = { ...expected, knowledgeRelease: release };
      const items = knowledgeHints(value, context).filter(
        (x) => x.kind !== "workload",
      );
      return { enabled: true, release, hints: { ...context, items } };
    } catch {
      signal.throwIfAborted();
      return review;
    }
  }
  return review;
}

export function sequenceEvidence(
  input: StudyInput,
): { release?: string; items: KnowledgeHint[] } | undefined {
  if (input.sequence?.enabled !== true) return;
  const { release, hints } = input.sequence;
  const context = target(input);
  if (!release || !/^[a-f0-9]{64}$/.test(release) || !context)
    return { items: [] };
  return {
    release,
    items: knowledgeHints(hints, {
      ...context,
      knowledgeRelease: release,
    }).filter((h) => h.kind !== "workload"),
  };
}

// A reviewed example is the final timing tie-breaker. Only exchange two
// equal-load published slots in the selected route. Keep all admissions,
// course identities, campus, periods, hard caps, risk and prior rules intact.
export function reviewSequence(
  input: StudyInput,
  problem: PlacementProblem,
  selection: Selection,
  periods: string[],
  uncertain: (s: Selection) => Set<string>,
) {
  const evidence = sequenceEvidence(input);
  if (!evidence) return;
  const { release, items } = evidence;
  const conflicts = new Set(
    items.filter((h) => h.kind === "conflict").map((h) => h.course),
  );
  const hints = items.filter((h): h is Order => h.kind === "example_sequence");
  const changes: SequenceReview["changes"] = [];
  const byCode = new Map(problem.variables.map((v) => [v.code, v]));
  const campus = input.catalog.campus;
  const mix = createMixCost(problem);
  const signed = (slot: Slot) =>
    JSON.stringify({
      ...slot,
      at: undefined,
      observedTerm: undefined,
      timingCost: undefined,
    });
  const clean = (slot: Slot) =>
    slot.campus === campus &&
    !slot.projected &&
    !slot.practicum &&
    !slot.review.length;
  const approved = (row: Order, at: number) => {
    const t = termOrdinal(season(periods[at]));
    return termOrdinal(row.from) <= t && t < termOrdinal(row.untilExclusive);
  };
  const used = new Set<string>();
  for (const row of hints) {
    const { course: a, before: b } = row;
    const first = selection[a],
      second = selection[b];
    if (
      !first ||
      !second ||
      !clean(first) ||
      !clean(second) ||
      !approved(row, first.at) ||
      !approved(row, second.at)
    )
      continue;
    if (
      hints.some(
        (o) =>
          o.course === b &&
          o.before === a &&
          approved(o, first.at) &&
          approved(o, second.at),
      )
    ) {
      conflicts.add(a);
      conflicts.add(b);
      continue;
    }
    if (
      first.at <= second.at ||
      conflicts.has(a) ||
      conflicts.has(b) ||
      used.has(a) ||
      used.has(b)
    )
      continue;
    const left = placementAt(byCode.get(a)!, second.at, campus),
      right = placementAt(byCode.get(b)!, first.at, campus);
    if (
      !left ||
      !right ||
      signed(first) !== signed(left) ||
      signed(second) !== signed(right) ||
      first.amount !== second.amount ||
      first.heavy !== second.heavy ||
      first.effort !== second.effort ||
      (first.timingCost ?? 0) + (second.timingCost ?? 0) !==
        (left.timingCost ?? 0) + (right.timingCost ?? 0)
    )
      continue;
    const trial = { ...selection, [a]: left, [b]: right };
    const next = Object.entries(trial).flatMap(([code, s]) =>
      s ? [[code, s] as const] : [],
    );
    if (
      (mix && mix(trial) !== mix(selection)) ||
      !validateAssignment(
        problem,
        Object.fromEntries(next.map(([c, s]) => [c, s.at])),
        Object.fromEntries(next.map(([c, s]) => [c, s.campus])),
      ) ||
      [
        ...next.map(([, s]) => s),
        ...(problem.locked ?? []).map((l) => l.slot),
      ].some(
        (s) =>
          reviewMessages(s, trial, problem).length ||
          reviewMessages(s, selection, problem).length,
      )
    )
      continue;
    const prior = uncertain(selection),
      after = uncertain(trial);
    if (
      prior.has(a) ||
      prior.has(b) ||
      prior.size !== after.size ||
      [...prior].some((c) => !after.has(c))
    )
      continue;
    selection[a] = left;
    selection[b] = right;
    used.add(a);
    used.add(b);
    changes.push({
      ...row,
      previous: [periods[first.at], periods[second.at]],
      current: [periods[left.at], periods[right.at]],
    });
  }
  const review: SequenceReview = {
    release,
    status: conflicts.size || !hints.length ? "review" : "ready",
    conflicts: [...conflicts],
    changes,
  };
  return review;
}
