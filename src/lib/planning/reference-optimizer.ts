/**
 * Discrete constraint search over candidate terms. Capacities are stored in
 * millionths of a credit, so 1.5 and 0.5 never turn into whole-credit rows.
 * Each decision is one placement or an explicit omission. Only the frontier
 * is bounded. Every returned assignment still passes the same hard checks.
 */
export const scale = 1_000_000;
export const units = (hours: number) => Math.round(hours * scale);
export type Ordering = "before" | "together" | "by";
export type Predicate =
  | { op: "course"; code: string; order: Ordering }
  | { op: "all" | "any"; args: Predicate[] }
  | { op: "review"; message: string; cost?: number }
  | { op: "false" };
export type Slot = {
  at: number;
  amount: number;
  heavy: number;
  effort: number;
  depends: Predicate[];
  excludes: string[];
  review: string[];
  observedTerm: string;
  projected: boolean;
  minPrior?: number;
  timingCost?: number;
};
export type Variable = {
  code: string;
  path: string;
  priority: number;
  slots: Slot[];
};
export type Load = {
  amount: number;
  unverified?: number;
  heavy: number;
  effort: number;
  blocked: boolean;
};
type LockedConflict = {
  code: string;
  at: number;
  kind: "duplicate" | "standing" | "prior";
  detail: string;
};
export type PlacementProblem = {
  locked?: { code: string; slot: Slot }[];
  variables: Variable[];
  base: Load[];
  fixed: Record<string, number>;
  capacity: number;
  heavyLimit: number;
  prior?: number;
};
export type Selection = Record<string, Slot | null>;
export type Solution = {
  conflicts?: LockedConflict[];
  selection: Selection;
  loads: Load[];
  omitted: number;
  caution: number;
  score: number;
  limited: boolean;
  expanded: number;
};

const before = (at: number, other: number, order: Ordering) =>
  order === "before" ? other < at : order === "by" ? other <= at : other === at;
const impossible = Number.POSITIVE_INFINITY;
export function dependencies(pred: Predicate): string[] {
  if (pred.op === "course") return [pred.code];
  if (pred.op === "all" || pred.op === "any")
    return pred.args.flatMap(dependencies);
  return [];
}
function risk(
  pred: Predicate,
  slot: Slot,
  selection: Selection,
  problem: PlacementProblem,
  pending?: Map<string, Variable>,
): number {
  if (pred.op === "review") return pred.cost ?? 1;
  if (pred.op === "false") return impossible;
  if (pred.op === "course") {
    const met = (at: number) => before(slot.at, at, pred.order);
    const fixed = problem.fixed[pred.code];
    if (fixed !== undefined) return met(fixed) ? 0 : impossible;
    if (Object.hasOwn(selection, pred.code)) {
      const picked = selection[pred.code];
      return picked && met(picked.at) ? 0 : impossible;
    }
    return pending?.get(pred.code)?.slots.some((s) => met(s.at))
      ? 0
      : impossible;
  }
  if (!pred.args.length) return impossible;
  let value = pred.op === "any" ? impossible : 0;
  for (const arg of pred.args) {
    const next = risk(arg, slot, selection, problem, pending);
    if (pred.op === "all") {
      value += next;
      if (!Number.isFinite(value)) break;
    } else {
      value = Math.min(value, next);
      if (!value) break;
    }
  }
  return value;
}
export function reviewMessages(
  slot: Slot,
  selection: Selection,
  problem: PlacementProblem,
): string[] {
  function walk(p: Predicate): string[] {
    if (p.op === "review") return [p.message];
    if (p.op === "all") return p.args.flatMap(walk);
    if (p.op === "any") {
      const ordered = p.args
        .map((q) => ({ q, cost: risk(q, slot, selection, problem) }))
        .sort((a, b) => a.cost - b.cost);
      return ordered[0] && Number.isFinite(ordered[0].cost)
        ? walk(ordered[0].q)
        : [];
    }
    return [];
  }
  return [...new Set([...slot.review, ...slot.depends.flatMap(walk)])];
}

function slotRisk(
  code: string,
  slot: Slot,
  selection: Selection,
  problem: PlacementProblem,
  pending?: Map<string, Variable>,
  conflicts?: LockedConflict[],
) {
  let caution = slot.review.length;
  const clash = slot.excludes.find(
    (c) => c !== code && (Object.hasOwn(problem.fixed, c) || !!selection[c]),
  );
  if (clash) {
    conflicts?.push({ code, at: slot.at, kind: "duplicate", detail: clash });
    return impossible;
  }
  if (slot.minPrior) {
    let available = problem.prior ?? 0;
    for (let i = 0; i < slot.at; i++)
      available += problem.base[i].amount - (problem.base[i].unverified ?? 0);
    for (const selected of Object.values(selection))
      if (selected && selected.at < slot.at) available += selected.amount;
    // Keep a branch only when its remaining candidates could still reach
    // the threshold. An empty pending set gives the exact final test.
    if (available < slot.minPrior && pending)
      for (const v of pending.values()) {
        let maximum = 0;
        for (const s of v.slots)
          if (s.at < slot.at) maximum = Math.max(maximum, s.amount);
        available += maximum;
        if (available >= slot.minPrior) break;
      }
    if (available < slot.minPrior) {
      conflicts?.push({
        code,
        at: slot.at,
        kind: "standing",
        detail: String(slot.minPrior / scale),
      });
      return impossible;
    }
  }
  for (const dependency of slot.depends) {
    caution += risk(dependency, slot, selection, problem, pending);
    if (!Number.isFinite(caution)) {
      conflicts?.push({
        code,
        at: slot.at,
        kind: "prior",
        detail: [...new Set(dependencies(dependency))].join(", "),
      });
      return impossible;
    }
  }
  return caution;
}
function validation(
  selection: Selection,
  problem: PlacementProblem,
  pending?: Map<string, Variable>,
  invalid?: Set<string>,
) {
  let caution = 0;
  for (const [code, slot] of Object.entries(selection)) {
    if (!slot) continue;
    caution += slotRisk(code, slot, selection, problem, pending);
    if (!Number.isFinite(caution)) {
      invalid?.add(code);
      return impossible;
    }
  }
  // A lock is mandatory. Never place it in the frontier repair removal set.
  for (const { code, slot } of problem.locked ?? []) {
    caution += slotRisk(code, slot, selection, problem, pending);
    if (!Number.isFinite(caution)) return impossible;
  }
  return caution;
}
function add(loads: Load[], slot: Slot, problem: PlacementProblem) {
  const current = loads[slot.at];
  if (
    !current ||
    current.blocked ||
    current.amount + slot.amount > problem.capacity ||
    current.heavy + slot.heavy > problem.heavyLimit
  )
    return null;
  const next = loads.slice();
  next[slot.at] = {
    ...current,
    amount: current.amount + slot.amount,
    heavy: current.heavy + slot.heavy,
    effort: current.effort + slot.effort,
  };
  return next;
}
// Convex effort and credit penalties spread difficult work. A small, secondary
// term penalty brings prerequisites forward when the loads otherwise tie.
export function distributionCost(loads: Load[]) {
  return loads.reduce((sum, v, i) => {
    const tenths = Math.round((v.amount * 10) / scale);
    return sum + tenths * tenths + 400 * v.effort * v.effort + tenths * i;
  }, 0);
}

type Frontier = {
  selection: Selection;
  loads: Load[];
  omitted: number;
  caution: number;
  score: number;
  timing: number;
};
// At a frontier cut compare the best possible remaining coverage first.
// A perfectly balanced partial term can still leave a strict prerequisite
// in the final semester. This inexpensive lower bound detects branches
// where an unplaced course has already lost all of its possible terms.
function lostOptions(
  problem: PlacementProblem,
  state: Frontier,
  pending: Map<string, Variable>,
) {
  let lost = 0;
  const forbidden = new Set<string>();
  for (const slot of Object.values(state.selection))
    if (slot) for (const code of slot.excludes) forbidden.add(code);
  // Propagate domain loss along the prerequisite chain. A prerequisite
  // confined to the last term also rules out a strictly later dependent.
  // Consider a superset of still-possible concurrent enrolments in cycles.
  const possible = new Map(pending);
  for (const v of pending.values()) {
    const slots = forbidden.has(v.code)
      ? []
      : v.slots.filter((s) => {
          const base = state.loads[s.at];
          if (
            base.blocked ||
            base.amount + s.amount > problem.capacity ||
            base.heavy + s.heavy > problem.heavyLimit
          )
            return false;
          if (
            s.excludes.some(
              (c) =>
                c !== v.code &&
                (Object.hasOwn(problem.fixed, c) || !!state.selection[c]),
            )
          )
            return false;
          return s.depends.every((p) =>
            Number.isFinite(risk(p, s, state.selection, problem, possible)),
          );
        });
    if (!slots.length) lost++;
    if (slots.length !== v.slots.length) possible.set(v.code, { ...v, slots });
  }
  return lost;
}
function rank(a: Frontier, b: Frontier) {
  return a.omitted - b.omitted || a.caution - b.caution || a.score - b.score;
}
// Prefer scarce terms and long prerequisite chains, then the source order.
function sequence(variables: Variable[]) {
  const byCode = new Map(variables.map((v) => [v.code, v]));
  const out = new Map<string, Set<string>>();
  for (const v of variables) {
    for (const dep of new Set(
      v.slots.flatMap((s) => s.depends.flatMap(dependencies)),
    )) {
      if (!byCode.has(dep) || dep === v.code) continue;
      if (!out.has(dep)) out.set(dep, new Set());
      out.get(dep)!.add(v.code);
    }
  }
  const scores = new Map<string, number>();
  const depth = (code: string, seen: Set<string>): number => {
    if (seen.has(code) || seen.size > 32) return 0;
    if (scores.has(code)) return scores.get(code)!;
    const dependents = out.get(code);
    const score = dependents
      ? 1 +
        Math.max(
          ...[...dependents].map((c) => depth(c, new Set([...seen, code]))),
        )
      : 0;
    scores.set(code, score);
    return score;
  };
  for (const v of variables) depth(v.code, new Set());
  const ordered = [...variables].sort(
    (a, b) =>
      scores.get(b.code)! - scores.get(a.code)! ||
      a.slots.length - b.slots.length ||
      a.priority - b.priority ||
      a.code.localeCompare(b.code, "en"),
  );
  return { ordered, scores };
}

// Improve bounded results without relaxing hard constraints. In particular a
// standing or corequisite test may have ruled out a partial branch. Retry each
// omission against the complete selection, then move a single prerequisite or
// competing course. Preserve the previous solution if no move is better.
function refine(problem: PlacementProblem, initial: Frontier, limit: number) {
  let best = initial,
    examined = 0;
  const byCode = new Map(problem.variables.map((v) => [v.code, v]));
  function attempt(selection: Selection) {
    examined++;
    const caution = validation(selection, problem);
    if (!Number.isFinite(caution)) return;
    let loads = problem.base,
      omitted = 0,
      timing = 0;
    for (const slot of Object.values(selection)) {
      if (!slot) {
        omitted++;
        continue;
      }
      const next = add(loads, slot, problem);
      if (!next) return;
      loads = next;
      timing += slot.timingCost ?? 0;
    }
    const proposed = {
      selection,
      loads,
      omitted,
      caution,
      timing,
      score: distributionCost(loads) + timing,
    };
    if (rank(proposed, best) < 0) best = proposed;
  }
  for (let pass = 0; pass < 3 && examined < limit; pass++) {
    const start = best;
    const missing = problem.variables.filter((v) => !best.selection[v.code]);
    for (const v of missing) {
      if (examined >= limit) break;
      if (best.selection[v.code]) continue;
      const original = best;
      for (const slot of v.slots)
        attempt({ ...original.selection, [v.code]: slot });
      if (best !== original) continue;
      for (const slot of v.slots) {
        if (examined >= limit) break;
        // No placement can earn more than all earlier terms at their caps.
        if (
          slot.minPrior &&
          (problem.prior ?? 0) + slot.at * problem.capacity < slot.minPrior
        )
          continue;
        const relevant = new Set(slot.depends.flatMap(dependencies));
        for (const [code, current] of Object.entries(original.selection)) {
          if (!current || examined >= limit) continue;
          if (!relevant.has(code) && !slot.minPrior && current.at !== slot.at)
            continue;
          for (const replacement of byCode.get(code)!.slots) {
            if (replacement.at === current.at || examined >= limit) continue;
            attempt({
              ...original.selection,
              [v.code]: slot,
              [code]: replacement,
            });
          }
        }
      }
    }
    // Once all exact enrollments fit, smooth peaks without increasing risk.
    for (const v of problem.variables) {
      const original = best,
        chosen = original.selection[v.code];
      if (!chosen || examined >= limit) continue;
      for (const slot of v.slots) {
        if (slot.at !== chosen.at && examined < limit)
          attempt({ ...original.selection, [v.code]: slot });
      }
    }
    if (start === best) break;
  }
  return { best, examined };
}

export function optimizePlacement(
  problem: PlacementProblem,
  width = 96,
): Solution {
  const { ordered, scores } = sequence(problem.variables);
  const pending = new Map(ordered.map((v) => [v.code, v]));
  if (
    pending.size !== ordered.length ||
    ordered.some((v) => Object.hasOwn(problem.fixed, v.code)) ||
    !Number.isInteger(width) ||
    width < 1
  )
    throw Error("invalid_placement_problem");
  let pool: Frontier[] = [
    {
      selection: {},
      loads: problem.base,
      omitted: 0,
      caution: 0,
      timing: 0,
      score: distributionCost(problem.base),
    },
  ];
  let limited = false,
    expanded = 0;
  function blocked(remaining?: Map<string, Variable>): Solution {
    // Report the unsatisfied checks on the unchanged plan. If search was
    // bounded this is not a proof that no feasible schedule exists.
    const conflicts: LockedConflict[] = [];
    for (const { code, slot } of problem.locked ?? [])
      slotRisk(code, slot, {}, problem, remaining, conflicts);
    if (!conflicts.length) throw Error("invalid_frontier");
    return {
      selection: {},
      loads: problem.base,
      omitted: ordered.length,
      caution: 0,
      score: distributionCost(problem.base),
      limited,
      expanded,
      conflicts,
    };
  }
  pool[0].caution = validation({}, problem, pending);
  if (!Number.isFinite(pool[0].caution)) return blocked(pending);
  for (const v of ordered) {
    pending.delete(v.code);
    const next: Frontier[] = [];
    for (const state of pool) {
      for (const slot of [...v.slots, null]) {
        expanded++;
        const loads = slot ? add(state.loads, slot, problem) : state.loads;
        if (!loads) continue;
        const selection = { ...state.selection, [v.code]: slot };
        const caution = validation(selection, problem, pending);
        if (!Number.isFinite(caution)) continue;
        const timing = state.timing + (slot?.timingCost ?? 0);
        next.push({
          selection,
          loads,
          omitted: state.omitted + (slot ? 0 : 1),
          caution,
          timing,
          score: distributionCost(loads) + timing,
        });
      }
    }
    // Retain a feasible partial solution even when an earlier choice made a
    // later corequisite impossible for every other member of the frontier.
    if (!next.length && !limited) return blocked();
    if (!next.length) {
      for (const state of pool) {
        const selection: Selection = { ...state.selection, [v.code]: null };
        const invalid = new Set<string>();
        let caution = validation(selection, problem, pending, invalid);
        while (!Number.isFinite(caution) && invalid.size) {
          for (const code of invalid) selection[code] = null;
          invalid.clear();
          caution = validation(selection, problem, pending, invalid);
        }
        if (!Number.isFinite(caution)) continue;
        let loads = problem.base,
          timing = 0,
          omitted = 0;
        for (const slot of Object.values(selection)) {
          if (!slot) {
            omitted++;
            continue;
          }
          loads = add(loads, slot, problem)!;
          timing += slot.timingCost ?? 0;
        }
        next.push({
          selection,
          loads,
          omitted,
          caution,
          timing,
          score: distributionCost(loads) + timing,
        });
      }
    }
    if (!next.length) return blocked();
    // A balanced half-built schedule can strand every capstone. Use chain
    // length as a search heuristic only, never as a published objective.
    if (next.length > width && pending.size) {
      const depth = scores.get(v.code) ?? 0;
      const assessments = new Map(
        next.map((state) => [
          state,
          state.omitted + lostOptions(problem, state, pending),
        ]),
      );
      next.sort(
        (a, b) =>
          assessments.get(a)! - assessments.get(b)! ||
          a.omitted - b.omitted ||
          a.caution - b.caution ||
          a.score -
            b.score +
            9000 *
              depth *
              ((a.selection[v.code]?.at ?? 0) - (b.selection[v.code]?.at ?? 0)),
      );
    } else next.sort(rank);
    if (next.length > width) {
      limited = true;
      next.length = width;
    }
    pool = next;
  }
  const { best, examined } = limited
    ? refine(problem, pool[0], 3000)
    : { best: pool[0], examined: 0 };
  expanded += examined;
  if (!Number.isFinite(validation(best.selection, problem)))
    throw Error("invalid_result");
  return { ...best, limited, expanded };
}

/** Validate after worker transfer, ignoring all client-provided units and rules. */
export function validateAssignment(
  problem: PlacementProblem,
  assignment: Record<string, number>,
) {
  const selection: Selection = {};
  let loads = problem.base;
  if (Object.keys(assignment).length > problem.variables.length) return false;
  for (const v of problem.variables) {
    if (!Object.hasOwn(assignment, v.code)) {
      selection[v.code] = null;
      continue;
    }
    const chosen = v.slots.find((s) => s.at === assignment[v.code]);
    if (!chosen || Object.hasOwn(problem.fixed, v.code)) return false;
    const updated = add(loads, chosen, problem);
    if (!updated) return false;
    loads = updated;
    selection[v.code] = chosen;
  }
  return (
    Object.keys(assignment).every(
      (k) => Object.hasOwn(selection, k) && !!selection[k],
    ) && Number.isFinite(validation(selection, problem))
  );
}
