import type { PlanningCandidate } from "./recommendation.ts";
import type { nextTermEvidence } from "./next-term-reference.ts";
import { scale, units } from "./reference-optimizer.ts";
import type { SearchReport } from "./solver-status.ts";

export const draftLimit = 24;
export const validHours = (hours: number) =>
  Number.isFinite(hours) &&
  hours >= 0 &&
  hours <= 99 &&
  units(hours) / scale === hours;

export type Demand = {
  count: number;
  amount: number;
  options: number;
  exactCredits?: boolean;
  exactCourses?: boolean;
};
type Allocation = { key: string; ruleId: string; marginalGain: number };
type Progress = {
  gain: number;
  scarce: number;
  allocation: Allocation[];
  limited: boolean;
};

/** Give scarce requirements first access to each distinct course. For mixed
 * count/credit floors keep alternate assignments until their gains are known.
 * A permitted secondary use contributes no extra workload. */
export function allocateTerm(
  items: PlanningCandidate[],
  demands: Map<string, Demand>,
  overlap: ReadonlyMap<string, ReadonlySet<string>> = new Map(),
): Progress {
  const eligible = items
    .filter((item) => item.ruleIds.length)
    .sort(
      (a, b) =>
        a.ruleIds.length - b.ruleIds.length ||
        b.credits! - a.credits! ||
        a.key.localeCompare(b.key),
    );
  const ids = [...new Set(eligible.flatMap((item) => item.ruleIds))].filter(
    (id) => demands.has(id),
  );
  if (
    !overlap.size &&
    ids.every((id) => {
      const demand = demands.get(id)!;
      return !demand.amount && !demand.exactCredits;
    })
  ) {
    // Augment the matching by one count slot at a time. A reroute must
    // leave every previously filled slot (including a scarce one) filled.
    const owner = new Map<string, string>();
    function augment(id: string, seen: Set<string>): boolean {
      for (const item of eligible) {
        if (seen.has(item.key) || !item.ruleIds.includes(id)) continue;
        seen.add(item.key);
        const old = owner.get(item.key);
        if (old === undefined || augment(old, seen)) {
          owner.set(item.key, id);
          return true;
        }
      }
      return false;
    }
    for (const id of ids.sort(
      (a, b) => demands.get(a)!.options - demands.get(b)!.options,
    )) {
      const slots = Math.min(demands.get(id)!.count, eligible.length);
      for (let n = 0; n < slots; n++) if (!augment(id, new Set())) break;
      if (owner.size === eligible.length) break;
    }
    return {
      gain: owner.size * scale,
      scarce: [...owner.values()].filter((id) => demands.get(id)!.options === 1)
        .length,
      allocation: [...owner].map(([key, ruleId]) => ({
        key,
        ruleId,
        marginalGain: 1,
      })),
      limited: false,
    };
  }
  const remaining = new Map<string, Demand>();
  const allocation: Allocation[] = [];
  let best: Progress = { gain: 0, scarce: 0, allocation: [], limited: false };
  let visits = 0;
  function assign(index: number, gain: number, scarce: number) {
    if (++visits > 1024) {
      best.limited = true;
      return;
    }
    if (index === eligible.length) {
      if (gain > best.gain || (gain === best.gain && scarce > best.scarce))
        best = {
          gain,
          scarce,
          allocation: [...allocation],
          limited: best.limited,
        };
      return;
    }
    const item = eligible[index];
    const hours = units(item.credits!);
    const possible = item.ruleIds
      .filter((id) => {
        const req = remaining.get(id) ?? demands.get(id);
        return (
          req &&
          (req.count > 0 || req.amount > 0) &&
          (!req.exactCredits || hours <= req.amount) &&
          (!req.exactCourses || req.count > 0)
        );
      })
      .sort((a, b) => demands.get(a)!.options - demands.get(b)!.options);
    if (!possible.length) return assign(index + 1, gain, scarce);
    for (const id of possible) {
      const uses = [
        id,
        ...possible.filter(
          (other) => other !== id && overlap.get(id)?.has(other),
        ),
      ];
      const saved = uses.map((key) => remaining.get(key));
      let added = 0,
        rare = 0;
      for (const key of uses) {
        const req = remaining.get(key) ?? demands.get(key)!;
        const delta = Math.max(
          req.count > 0 ? scale : 0,
          Math.min(req.amount, hours),
        );
        remaining.set(key, {
          ...req,
          count: Math.max(0, req.count - 1),
          amount: Math.max(0, req.amount - hours),
        });
        allocation.push({
          key: item.key,
          ruleId: key,
          marginalGain: delta / scale,
        });
        added += delta;
        rare += Number(req.options === 1);
      }
      assign(index + 1, gain + added, scarce + rare);
      allocation.length -= uses.length;
      uses.forEach((key, i) =>
        saved[i] ? remaining.set(key, saved[i]!) : remaining.delete(key),
      );
      if (best.limited) break;
    }
  }
  assign(0, 0, 0);
  return best;
}

/** Rotate across the narrowest buckets before revisiting broad pools. */
export function orderCandidates(candidates: PlanningCandidate[]) {
  const buckets = new Map<string, PlanningCandidate[]>();
  for (const item of candidates)
    for (const id of item.ruleIds.length ? item.ruleIds : [""]) {
      const bucket = buckets.get(id) ?? [];
      bucket.push(item);
      buckets.set(id, bucket);
    }
  const ordered = new Set<PlanningCandidate>();
  let active = [...buckets.values()].sort((a, b) => a.length - b.length);
  for (let i = 0; active.length; i++) {
    for (const bucket of active) ordered.add(bucket[i]);
    active = active.filter((bucket) => i + 1 < bucket.length);
  }
  return [...ordered];
}

type Evidence = ReturnType<typeof nextTermEvidence>;
type TermState = {
  items: PlanningCandidate[];
  amount: number;
  quant: number;
  progress: Progress;
  support: number;
  score: number;
  tie: string;
};
function compare(a: TermState, b: TermState) {
  return (
    b.progress.gain - a.progress.gain ||
    b.progress.scarce - a.progress.scarce ||
    b.support - a.support ||
    b.score - a.score ||
    b.amount - a.amount ||
    a.tie.localeCompare(b.tie)
  );
}

export function searchTermBundles(input: {
  candidates: PlanningCandidate[];
  demands: Map<string, Demand>;
  reference?: Evidence | null;
  existing: ReadonlySet<string>;
  existingCredits: number;
  existingQuantitative: number;
  maxCredits: number;
  maxQuantitative: number;
  quantitative: Set<string>;
  exclusive: Set<string | undefined>[];
  unresolved: boolean;
  confirmedEligibility?: boolean;
}) {
  const { candidates, demands, reference, existing, quantitative, exclusive } =
    input;
  const capacity = units(input.maxCredits);
  const limited = new Set<SearchReport["limitedBy"][number]>();
  if (reference?.limited) limited.add("route");
  if (input.unresolved) limited.add("missing_evidence");
  const counters = { expanded: 0, pruned: 0, rejected: 0, peakFrontier: 1 };
  const rank = new Map(candidates.map((c, i) => [c.key, i]));
  const byCode = new Map(candidates.map((c) => [c.key, c]));
  const ordered = new Set<PlanningCandidate>();
  function include(key: string) {
    const item = byCode.get(key);
    if (!item || ordered.has(item)) return;
    ordered.add(item);
    for (const code of reference?.depends.get(key) ?? []) include(code);
  }
  for (const key of reference?.lockDependencies ?? []) include(key);
  for (const item of orderCandidates(candidates)) include(item.key);
  const width = ordered.size <= 12 ? 4096 : 128;
  const initial: TermState = {
    items: [],
    amount: units(input.existingCredits),
    quant: input.existingQuantitative,
    progress: { gain: 0, scarce: 0, limited: false, allocation: [] },
    support: 0,
    score: 0,
    tie: "",
  };
  let worst: TermState | undefined;
  let beam = [initial],
    draftLimitReached = false;
  const valid = new Map<string, TermState>();
  const keep = (state: TermState) => {
    if (
      state.items.length &&
      (!reference || reference.evaluate(state.items.map((item) => item.key)))
    )
      valid.set(state.tie, state);
  };
  // Every state retains its exact course set. Equal credits and progress do
  // not imply equal future exclusions, routes, co-requisites or class times.
  for (const item of ordered) {
    if (counters.expanded >= 50_000) {
      limited.add("nodes");
      break;
    }
    const conflicts = exclusive.filter((group) => group.has(item.key));
    const next = [...beam];
    for (const state of beam) {
      if (counters.expanded >= 50_000) {
        limited.add("nodes");
        break;
      }
      counters.expanded++;
      const amount = state.amount + units(item.credits!);
      const quant = state.quant + Number(quantitative.has(item.subject));
      if (amount > capacity || quant > input.maxQuantitative) {
        counters.rejected++;
        continue;
      }
      if (state.items.length >= draftLimit) {
        draftLimitReached = true;
        continue;
      }
      if (
        conflicts.some(
          (group) =>
            state.items.some((c) => group.has(c.key)) ||
            [...existing].some((k) => group.has(k)),
        ) ||
        (reference &&
          state.items.some(
            (c) =>
              reference.exclusions.get(item.key)?.includes(c.key) ||
              reference.exclusions.get(c.key)?.includes(item.key),
          ))
      ) {
        counters.rejected++;
        continue;
      }
      const items = [...state.items, item];
      const keys = items.map((c) => c.key);
      const route = reference?.routeFor(keys);
      if (reference && !route) {
        counters.rejected++;
        continue;
      }
      const progress = allocateTerm(
        route
          ? items.map((c) => ({
              ...c,
              ruleIds: c.ruleIds.filter((id) => route.get(c.key) === id),
            }))
          : items,
        demands,
      );
      if (progress.limited) limited.add("nodes");
      const assigned = new Set(progress.allocation.map((x) => x.key));
      // Explicitly planned/manual choices and necessary co-requisites may
      // still consume workload without receiving a second progress award.
      const support = reference
        ? items.filter(
            (c) =>
              reference.lockDependencies.has(c.key) ||
              reference.depends.get(c.key)?.some((dep) => keys.includes(dep)),
          ).length
        : 0;
      const score = items.reduce(
        (sum, c) =>
          sum + (assigned.has(c.key) || !c.ruleIds.length ? c.score : -1),
        0,
      );
      const candidate = {
        items,
        amount,
        quant,
        progress,
        support,
        score,
        tie: keys.join("|"),
      };
      next.push(candidate);
      // Preserve a verified fallback even if the frontier fills up with
      // incomplete co-requisite pairs. Keep a separate pool of alternatives.
      if (valid.size < 128 || compare(candidate, worst!) < 0) {
        keep(candidate);
        if (valid.size >= 128) {
          const ranked = [...valid.values()].sort(compare);
          if (ranked.length > 128) valid.delete(ranked.pop()!.tie);
          worst = ranked.at(-1);
        }
      }
    }
    if (next.length > width) {
      limited.add("beam");
      counters.pruned += next.length - width;
      next.sort(compare);
      next.length = width;
      if (!next.includes(initial)) next[next.length - 1] = initial;
    }
    beam = next;
    counters.peakFrontier = Math.max(counters.peakFrontier, beam.length);
  }
  const ranked = [...valid.values()].sort(compare);
  const bundles = ranked.map((state) => ({
    confirmed: reference
      ? reference.evaluate(state.items.map((c) => c.key)) === "eligible"
      : !!input.confirmedEligibility &&
        state.items.every((c) => c.eligibility === "eligible"),
    progress: state.progress.gain,
    scarcity: state.progress.scarce,
    support: state.support,
    score: state.score,
    items: [...state.items].sort((a, b) => rank.get(a.key)! - rank.get(b.key)!),
    credits: state.amount / scale,
    quantitative: state.quant,
    allocation: state.progress.allocation,
  }));
  return { bundles, limited, counters, draftLimitReached };
}

type Bundle = ReturnType<typeof searchTermBundles>["bundles"][number];
/** Compare real, already retained routes. Do not offer an untested single
 * course swap when changing one option also forces a different prerequisite. */
export function explainTermChoice(selected: Bundle, alternatives: Bundle[]) {
  const codes = new Set(selected.items.map((c) => c.key));
  for (const other of alternatives) {
    if (other.items.length !== codes.size) continue;
    const diff = other.items.filter((c) => !codes.has(c.key));
    if (diff.length !== 1) continue;
    const alternate = diff[0];
    const current = selected.items.find(
      (c) => !other.items.some((o) => o.key === c.key),
    );
    if (
      !current ||
      !current.ruleIds.some((id) => alternate.ruleIds.includes(id))
    )
      continue;
    const changes = ["progress", "scarcity", "support"] as const;
    const main = changes.find((k) => selected[k] !== other[k]);
    const factors: {
      name:
        | (typeof changes)[number]
        | "credits"
        | keyof NonNullable<PlanningCandidate["breakdown"]>["factors"];
      delta: number;
    }[] = [];
    if (main)
      factors.push({
        name: main,
        delta:
          (selected[main] - other[main]) / (main === "progress" ? scale : 1),
      });
    else if (selected.score !== other.score) {
      const before = current.breakdown?.factors,
        after = alternate.breakdown?.factors;
      const assigned = (b: Bundle, course: string) =>
        b.allocation.some((a) => a.key === course);
      if (!assigned(selected, current.key) || !assigned(other, alternate.key)) {
        factors.push({
          name: "requirement",
          delta: selected.score - other.score,
        });
      } else if (before && after) {
        for (const name of Object.keys(before) as (keyof typeof before)[]) {
          const delta = before[name] - after[name];
          if (delta) factors.push({ name, delta });
        }
      }
    } else if (selected.credits !== other.credits)
      factors.push({
        name: "credits",
        delta: selected.credits - other.credits,
      });
    return {
      current: current.key,
      alternate: alternate.key,
      other: other.items.map((c) => c.key),
      factors: factors
        .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
        .slice(0, 3),
      creditChange: other.credits - selected.credits,
      quantitativeChange: other.quantitative - selected.quantitative,
    };
  }
}
