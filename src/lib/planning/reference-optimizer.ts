/**
 * Discrete constraint search over candidate terms. Capacities are stored in
 * millionths of a credit, so 1.5 and 0.5 never turn into whole-credit rows.
 * Each decision is one placement or an explicit omission. Only the frontier
 * is bounded. Every returned assignment still passes the same hard checks.
 */
import { createMixCost, type ExistingWork } from "./study-mix.ts";
export const scale = 1_000_000;
export const units = (hours: number) => Math.round(hours * scale);
export function exceedsStudyLimit(
  term: { load: number; reservedHours?: number; heavy: number },
  { limit, heavyLimit }: { limit: number; heavyLimit: number },
) {
  return (
    term.heavy > heavyLimit ||
    units(term.load) + units(term.reservedHours ?? 0) > units(limit)
  );
}
export type Ordering = "before" | "together" | "by";
export type Predicate =
  | { op: "course"; code: string; order: Ordering }
  | { op: "all" | "any"; args: Predicate[] }
  | { op: "review"; message: string; cost?: number; reason?: string }
  | { op: "false" };
export type Slot = {
  project?: boolean;
  areas?: import("./study-preferences.ts").Domain[];
  practicum?: import("./degree-practicum.ts").FieldReserve;
  demands?: import("./study-preferences.ts").Demand[];
  discount?: number;
  campus?: import("./reference-model.ts").Campus;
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
  introductory?: boolean;
  beforeCreditOf?: string[];
};
export type Variable = {
  supplemental?: boolean;
  code: string;
  path: string;
  priority: number;
  slots: Slot[];
};
export type Load = {
  /** Reserved workload is never part of standing or earned hours. */
  reserve?: number;
  amount: number;
  unverified?: number;
  /** Deduplicated, dated reservations only. Usable inside a projection, never as proof. */
  tentativePrior?: number;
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
  preferredCapacity?: number;
  existingMix?: ExistingWork[];
  locked?: { code: string; slot: Slot }[];
  variables: Variable[];
  base: Load[];
  fixed: Record<string, number>;
  capacity: number;
  heavyLimit: number;
  prior?: number;
  betweenTerms?: number[];
  guided?: boolean;
  summers?: number[];
};
export type Selection = Record<string, Slot | null>;
export type Solution = {
  limits?: Array<"nodes" | "memory" | "time" | "beam">;
  peakFrontier?: number;
  rejected?: number;
  pruned?: number;
  timing?: number;
  loadCost?: number;
  mixCost?: number;
  unfinished?: boolean;
  conflicts?: LockedConflict[];
  selection: Selection;
  loads: Load[];
  omitted: number;
  requiredMissing: number;
  caution: number;
  score: number;
  limited: boolean;
  expanded: number;
};

const before = (at: number, other: number, order: Ordering) =>
  order === "before" ? other < at : order === "by" ? other <= at : other === at;
const impossible = Number.POSITIVE_INFINITY;
const reserved = (s: Slot) => (s.practicum ? units(s.practicum.hours) : 0);
const occupied = (l: Load) => l.amount + (l.reserve ?? 0);
const demand = (s: Slot) => s.amount + reserved(s);
export function dependencies(pred: Predicate): string[] {
  if (pred.op === "course") return [pred.code];
  if (pred.op === "all" || pred.op === "any")
    return pred.args.flatMap(dependencies);
  return [];
}
/** If catalog editions disagree on a prerequisite alternative, prefer a
 * member valid in every available term. Only adjust candidates' ordering.
 * Never add an alias, discard an enrollment, or change an offering's rules. */
export function seasonStableSupport(slots: Slot[]) {
  const preferred = new Set<string>();
  const unique = new Map(
    slots.map((s) => [s.campus + "|" + s.observedTerm, s]),
  );
  if (unique.size < 2) return preferred;
  const entries = [...unique.values()];
  const available = entries.map(
    (s) => new Set(s.depends.flatMap(dependencies)),
  );
  function visit(p: Predicate) {
    if (p.op === "all") for (const child of p.args) visit(child);
    if (p.op !== "any" || !p.args.every((a) => a.op === "course")) return;
    const codes = p.args.map((a) => a.code);
    if (
      codes.length < 2 ||
      !codes.some((c) => available.some((other) => !other.has(c)))
    )
      return;
    for (const code of codes)
      if (available.every((other) => other.has(code))) preferred.add(code);
  }
  for (const s of entries) for (const p of s.depends) visit(p);
  return preferred;
}

/** Necessary conditions before trimming a large elective pool. Propagate
 * impossibility through chains while retaining cycles with a feasible
 * simultaneous slot. Leave the original slots for final checks/diagnostics. */
export function potentiallyReachable(
  slots: Map<string, Slot[]>,
  fixed: Record<string, number>,
  base: Load[],
  capacity: number,
  heavyLimit: number,
) {
  const possible = new Map(
    [...slots].map(([code, choices]) => [
      code,
      choices.filter(
        (s) =>
          !base[s.at].blocked &&
          occupied(base[s.at]) + demand(s) <= capacity &&
          base[s.at].heavy + s.heavy <= heavyLimit &&
          !s.excludes.some((c) => Object.hasOwn(fixed, c)),
      ),
    ]),
  );
  function feasible(pred: Predicate, at: number): boolean {
    if (pred.op === "review") return true;
    if (pred.op === "false") return false;
    if (pred.op === "course") {
      const old = fixed[pred.code];
      if (old !== undefined) return before(at, old, pred.order);
      return !!possible
        .get(pred.code)
        ?.some((s) => before(at, s.at, pred.order));
    }
    return pred.op === "all"
      ? pred.args.every((p) => feasible(p, at))
      : pred.args.some((p) => feasible(p, at));
  }
  // Stop early on exceptionally deep dependency graphs. A false positive
  // here is still tested by the complete per-route placement validator.
  for (let pass = 0; pass <= base.length + 2; pass++) {
    let changed = false;
    for (const [code, choices] of possible) {
      const kept = choices.filter((s) =>
        s.depends.every((p) => feasible(p, s.at)),
      );
      if (kept.length !== choices.length) {
        possible.set(code, kept);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return possible;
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
    const fixed = problem.fixed[pred.code];
    if (fixed !== undefined)
      return before(slot.at, fixed, pred.order) ? 0 : impossible;
    const picked = selection[pred.code];
    if (picked !== undefined)
      return picked && before(slot.at, picked.at, pred.order) ? 0 : impossible;
    const options = pending?.get(pred.code);
    if (options)
      for (const candidate of options.slots)
        if (before(slot.at, candidate.at, pred.order)) return 0;
    return impossible;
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
/** Plan the stated path first. If a student is already planning every
 * course in a normal route we cannot schedule its successor earlier by
 * presuming a waiver, a graduate standing or instructor permission. */
export function plannedPath(p: Predicate, selected: Set<string>): Predicate {
  if (p.op !== "all" && p.op !== "any") return p;
  const args = p.args.map((a) => plannedPath(a, selected));
  if (p.op === "all") return { ...p, args };
  const ordinary = (q: Predicate): boolean => {
    if (q.op === "course") return selected.has(q.code);
    if (q.op === "review")
      return q.reason !== "permission" && q.reason !== "standing";
    if (q.op === "false") return false;
    return q.op === "any" ? q.args.some(ordinary) : q.args.every(ordinary);
  };
  const explicit = args.some(
    (a) => dependencies(a).some((c) => selected.has(c)) && ordinary(a),
  );
  return {
    ...p,
    args: explicit
      ? args.filter(
          (a) =>
            a.op !== "review" ||
            (a.reason !== "permission" && a.reason !== "standing"),
        )
      : args,
  };
}

/** Exact branch that the solver used, rather than all listed OR options. */
export function supportingCourses(
  slot: Slot,
  selection: Selection,
  problem: PlacementProblem,
) {
  function walk(p: Predicate): string[] {
    if (p.op === "course") return [p.code];
    if (p.op === "all") return p.args.flatMap(walk);
    if (p.op === "any") {
      const ordered = p.args
        .map((arg) => ({ arg, cost: risk(arg, slot, selection, problem) }))
        .sort((a, b) => a.cost - b.cost);
      if (ordered.length && Number.isFinite(ordered[0].cost))
        return walk(ordered[0].arg);
    }
    return [];
  }
  return [...new Set(slot.depends.flatMap(walk))];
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
  const reverse = slot.beforeCreditOf?.find(
    (c) => (problem.fixed[c] ?? selection[c]?.at ?? Infinity) <= slot.at,
  );
  const clash =
    reverse ??
    slot.excludes.find(
      (c) => c !== code && (Object.hasOwn(problem.fixed, c) || !!selection[c]),
    );
  if (clash) {
    conflicts?.push({ code, at: slot.at, kind: "duplicate", detail: clash });
    return impossible;
  }
  if (slot.minPrior) {
    let available =
      (problem.prior ?? 0) +
      (problem.betweenTerms?.[slot.at] ?? 0) +
      (problem.base[slot.at].tentativePrior ?? 0);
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
    occupied(current) + demand(slot) > problem.capacity ||
    current.heavy + slot.heavy > problem.heavyLimit
  )
    return null;
  const next = loads.slice();
  next[slot.at] = {
    ...current,
    amount: current.amount + slot.amount,
    ...(slot.practicum && { reserve: (current.reserve ?? 0) + reserved(slot) }),
    heavy: current.heavy + slot.heavy,
    effort: current.effort + slot.effort,
  };
  return next;
}
// Convex effort and credit penalties spread difficult work. A small, secondary
// term penalty brings prerequisites forward when the loads otherwise tie.
export function distributionCost(loads: Load[]) {
  return loads.reduce((sum, v, i) => {
    const tenths = Math.round((occupied(v) * 10) / scale);
    return sum + tenths * tenths + 400 * v.effort * v.effort + tenths * i;
  }, 0);
}

function balance(loads: Load[], problem: PlacementProblem) {
  const preferred = problem.preferredCapacity;
  const base =
    distributionCost(loads) +
    (preferred
      ? loads.reduce(
          (cost, v) =>
            cost + Math.max(0, (occupied(v) - preferred) / scale) ** 2 * 2000,
          0,
        )
      : 0);
  if (!problem.guided) return base;
  // Shape well-supported full time plans. A short horizon, a low student
  // limit or an already-light final term is not a reason to add a course.
  const target = Math.min(12, problem.capacity / scale);
  return (
    base +
    loads.reduce((n, v, i) => {
      if (v.blocked || problem.summers?.includes(i)) return n;
      const h = occupied(v) / scale;
      return (
        n +
        Math.max(0, target - h) ** 2 * 4000 +
        Math.max(0, h - 16) ** 2 * 2000 +
        Math.max(0, h - 17) ** 2 * 1500
      );
    }, 0)
  );
}

type Frontier = {
  selection: Selection;
  loads: Load[];
  omitted: number;
  requiredMissing: number;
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
  dependents: ReadonlySet<string>,
) {
  let lost = 0;
  const forbidden = new Set<string>();
  const after = new Map<string, number>();
  for (const slot of Object.values(state.selection))
    if (slot) {
      for (const code of slot.excludes) forbidden.add(code);
      for (const code of slot.beforeCreditOf ?? [])
        after.set(code, Math.max(after.get(code) ?? -1, slot.at));
    }
  // Propagate domain loss along the prerequisite chain. A prerequisite
  // confined to the last term also rules out a strictly later dependent.
  // Consider a superset of still-possible concurrent enrolments in cycles.
  const possible = new Map(pending);
  for (const v of pending.values()) {
    const referenced = dependents.has(v.code);
    if (!referenced && !required(v)) continue;
    const feasible = (s: Slot) => {
      if (
        (after.get(v.code) ?? -1) >= s.at ||
        s.beforeCreditOf?.some(
          (c) =>
            (problem.fixed[c] ?? state.selection[c]?.at ?? Infinity) <= s.at,
        )
      )
        return false;
      const base = state.loads[s.at];
      if (
        base.blocked ||
        occupied(base) + demand(s) > problem.capacity ||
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
    };
    // A terminal variable has no downstream consumer of its surviving
    // terms. For these variables a single available slot is sufficient.
    if (!referenced) {
      if (forbidden.has(v.code) || !v.slots.some(feasible)) lost++;
      continue;
    }
    const slots = forbidden.has(v.code) ? [] : v.slots.filter(feasible);
    if (!slots.length && required(v)) lost++;
    if (slots.length !== v.slots.length) possible.set(v.code, { ...v, slots });
  }
  return lost;
}
// Filling remaining hours must never reduce coverage of a degree need.
const required = (v: Variable) => !v.path.startsWith("degree/elective/");
function rank(a: Frontier, b: Frontier) {
  return (
    a.requiredMissing - b.requiredMissing ||
    a.omitted - b.omitted ||
    a.caution - b.caution ||
    a.score - b.score
  );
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
  // A credit exclusion can impose the same ordering as a prerequisite.
  // Establish the earlier course first so a narrow frontier cannot strand
  // it behind an otherwise unconstrained higher-numbered course.
  for (const v of variables) {
    for (const later of new Set(
      v.slots.flatMap((s) => s.beforeCreditOf ?? []),
    )) {
      if (later === v.code || !byCode.has(later)) continue;
      if (!out.has(v.code)) out.set(v.code, new Set());
      out.get(v.code)!.add(later);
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
  const launch = (v: Variable) =>
    v.slots.length > 0 && v.slots.every((s) => s.introductory);
  const ordered = [...variables].sort(
    (a, b) =>
      Number(a.path.startsWith("degree/elective/")) -
        Number(b.path.startsWith("degree/elective/")) ||
      Number(launch(b)) - Number(launch(a)) ||
      scores.get(b.code)! - scores.get(a.code)! ||
      a.slots.length - b.slots.length ||
      a.priority - b.priority ||
      a.code.localeCompare(b.code, "en"),
  );
  return { ordered, scores, dependents: new Set(out.keys()) };
}

// Improve bounded results without relaxing hard constraints. In particular a
// standing or corequisite test may have ruled out a partial branch. Retry each
// omission against the complete selection, then move a single prerequisite or
// competing course. Preserve the previous solution if no move is better.
function refine(
  problem: PlacementProblem,
  initial: Frontier,
  limit: number,
  mix: ReturnType<typeof createMixCost>,
  deadline: number,
) {
  let best = initial,
    examined = 0;
  const byCode = new Map(problem.variables.map((v) => [v.code, v]));
  function attempt(selection: Selection) {
    if (examined >= limit) return;
    if (deadline !== Infinity && performance.now() >= deadline) {
      limit = examined;
      return;
    }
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
      requiredMissing: problem.variables.filter(
        (v) => required(v) && !selection[v.code],
      ).length,
      caution,
      timing,
      score: balance(loads, problem) + timing + (mix?.(selection) ?? 0),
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
          (problem.prior ?? 0) +
            (problem.betweenTerms?.[slot.at] ?? 0) +
            slot.at * problem.capacity <
            slot.minPrior
        )
          continue;
        const relevant = new Set([
          ...slot.depends.flatMap(dependencies),
          ...(slot.beforeCreditOf ?? []),
        ]);
        for (const [code, current] of Object.entries(original.selection)) {
          if (!current || examined >= limit) continue;
          if (
            !relevant.has(code) &&
            !current.beforeCreditOf?.includes(v.code) &&
            !slot.minPrior &&
            current.at !== slot.at
          )
            continue;
          for (const replacement of byCode.get(code)!.slots) {
            if (replacement === current || examined >= limit) continue;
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
        if (slot !== chosen && examined < limit)
          attempt({ ...original.selection, [v.code]: slot });
      }
    }
    if (problem.variables.length < 65) {
      // Swap a flexible class for a time-sensitive one when neither fits
      // on its own. Every improved solution gets a full constraint check.
      const bucket = problem.variables;
      for (let i = 0; i < bucket.length && examined < limit; i++) {
        const a = bucket[i];
        for (let j = i + 1; j < bucket.length && examined < limit; j++) {
          const b = bucket[j];
          const left = best.selection[a.code],
            right = best.selection[b.code];
          if (!left || !right || left.at === right.at) continue;
          // A home section may fail a prerequisite where an explicitly
          // selected regional section works. Check each feasible pair
          // against the same assignment, within the shared search limit.
          const before = best.selection;
          for (const one of a.slots) {
            if (one.at !== right.at || examined >= limit) continue;
            for (const two of b.slots) {
              if (two.at !== left.at || examined >= limit) continue;
              if (
                !mix &&
                demand(one) === demand(two) &&
                demand(left) === demand(right) &&
                demand(one) === demand(left) &&
                left.effort === right.effort &&
                one.effort === left.effort &&
                two.effort === right.effort &&
                (one.timingCost ?? 0) + (two.timingCost ?? 0) >=
                  (left.timingCost ?? 0) + (right.timingCost ?? 0)
              )
                continue;
              attempt({ ...before, [a.code]: one, [b.code]: two });
            }
          }
        }
      }
    }
    if (start === best) break;
  }
  return { best, examined };
}

export function optimizePlacement(
  problem: PlacementProblem,
  width = 96,
  {
    nodes = 200000,
    frontier = 50000,
    deadline = Infinity,
    alternatives,
  }: {
    alternatives?: (solution: Solution) => boolean;
    nodes?: number;
    frontier?: number;
    deadline?: number;
  } = {},
): Solution {
  const { ordered, scores, dependents } = sequence(problem.variables);
  const mix = createMixCost(problem);
  const pending = new Map(ordered.map((v) => [v.code, v]));
  if (
    pending.size !== ordered.length ||
    ordered.some((v) => Object.hasOwn(problem.fixed, v.code)) ||
    !Number.isInteger(width) ||
    width < 1 ||
    !Number.isSafeInteger(nodes) ||
    nodes < 0 ||
    !Number.isSafeInteger(frontier) ||
    frontier < 1 ||
    Number.isNaN(deadline)
  )
    throw Error("invalid_placement_problem");
  let pool: Frontier[] = [
    {
      selection: {},
      loads: problem.base,
      omitted: 0,
      requiredMissing: 0,
      caution: 0,
      timing: 0,
      score: balance(problem.base, problem),
    },
  ];
  let limited = false,
    expanded = 0;
  const limits = new Set<NonNullable<Solution["limits"]>[number]>();
  let peakFrontier = 1,
    rejected = 0,
    pruned = 0;
  const stats = () => ({ limits: [...limits], peakFrontier, rejected, pruned });
  // Any retained prefix must still satisfy all locks, including reverse
  // dependencies, with every unexamined variable explicitly omitted.
  function stop(
    reason: "memory" | "time" | "nodes",
    next: Frontier[],
  ): Solution {
    limits.add(reason);
    let best: Frontier | undefined;
    for (const candidates of [next, pool]) {
      for (const state of candidates.slice(0, 16)) {
        const selection: Selection = {};
        let omitted = 0,
          requiredMissing = 0;
        for (const item of ordered) {
          selection[item.code] = state.selection[item.code] ?? null;
          if (!selection[item.code]) {
            omitted++;
            if (required(item)) requiredMissing++;
          }
        }
        const caution = validation(selection, problem);
        if (!Number.isFinite(caution)) continue;
        const candidate = {
          ...state,
          selection,
          omitted,
          requiredMissing,
          caution,
          score:
            balance(state.loads, problem) +
            state.timing +
            (mix?.(selection) ?? 0),
        };
        if (!best || rank(candidate, best) < 0) best = candidate;
      }
    }
    return {
      ...(best ?? {
        selection: {},
        loads: problem.base,
        omitted: ordered.length,
        requiredMissing: ordered.filter(required).length,
        caution: 0,
        score: balance(problem.base, problem),
        unfinished: true,
      }),
      ...stats(),
      limited: true,
      expanded,
    };
  }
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
      requiredMissing: ordered.filter(required).length,
      caution: 0,
      score: balance(problem.base, problem),
      limited,
      expanded,
      conflicts,
      ...stats(),
    };
  }
  pool[0].caution = validation({}, problem, pending);
  if (!Number.isFinite(pool[0].caution)) return blocked(pending);
  for (const v of ordered) {
    pending.delete(v.code);
    const next: Frontier[] = [];
    for (const state of pool) {
      for (const slot of [...v.slots, null]) {
        if (expanded >= nodes) return stop("nodes", next);
        if (next.length >= frontier) return stop("memory", next);
        if (deadline !== Infinity && performance.now() >= deadline)
          return stop("time", next);
        expanded++;
        const loads = slot ? add(state.loads, slot, problem) : state.loads;
        if (!loads) {
          rejected++;
          continue;
        }
        const selection = { ...state.selection, [v.code]: slot };
        const caution = validation(selection, problem, pending);
        if (!Number.isFinite(caution)) {
          rejected++;
          continue;
        }
        const timing = state.timing + (slot?.timingCost ?? 0);
        peakFrontier = Math.max(peakFrontier, next.length + 1);
        next.push({
          selection,
          loads,
          omitted: state.omitted + (slot ? 0 : 1),
          requiredMissing: state.requiredMissing + Number(!slot && required(v)),
          caution,
          timing,
          score:
            (pending.size
              ? distributionCost(loads)
              : balance(loads, problem) + (mix?.(selection) ?? 0)) + timing,
        });
      }
    }
    // Retain a feasible partial solution even when an earlier choice made a
    // later corequisite impossible for every other member of the frontier.
    if (!next.length && !limited) return blocked();
    if (!next.length) {
      for (const state of pool) {
        if (expanded >= nodes) return stop("nodes", next);
        if (next.length >= frontier) return stop("memory", next);
        if (deadline !== Infinity && performance.now() >= deadline)
          return stop("time", next);
        expanded++;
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
          requiredMissing: ordered.filter(
            (item) => required(item) && selection[item.code] === null,
          ).length,
          caution,
          timing,
          score:
            (pending.size
              ? distributionCost(loads)
              : balance(loads, problem) + (mix?.(selection) ?? 0)) + timing,
        });
      }
    }
    if (!next.length) return blocked();
    // A balanced half-built schedule can strand every capstone. Use chain
    // length as a search heuristic only, never as a published objective.
    if (next.length > width && pending.size) {
      limits.add("beam");
      pruned += next.length - width;
      const depth = scores.get(v.code) ?? 0;
      // Rank once using the best case (no lost domains). Since a loss
      // only makes a candidate worse, after width lossless candidates no
      // unseen entry can reach the beam. Keep insertion order on ties.
      const secondary = (a: Frontier, b: Frontier) =>
        a.requiredMissing - b.requiredMissing ||
        a.omitted - b.omitted ||
        a.caution - b.caution ||
        a.score -
          b.score +
          9000 *
            depth *
            ((a.selection[v.code]?.at ?? 0) - (b.selection[v.code]?.at ?? 0));
      next.sort(secondary);
      limited = true;
      let good = 0;
      const assessments = new Map<Frontier, number>();
      for (let i = 0; i < next.length; i++) {
        if (deadline !== Infinity && performance.now() >= deadline)
          return stop("time", next);
        const state = next[i];
        const lost = lostOptions(problem, state, pending, dependents);
        assessments.set(state, state.requiredMissing + lost);
        if (lost === 0 && ++good === width) {
          next.length = i + 1;
          break;
        }
      }
      if (next.length > width)
        next.sort(
          (a, b) =>
            assessments.get(a)! - assessments.get(b)! || secondary(a, b),
        );
    } else next.sort(rank);
    if (next.length > width) {
      // All final states have already received their complete objective.
      // Returning the best one loses no unfinished branches.
      if (pending.size) limited = true;
      next.length = width;
    }
    pool = next;
  }
  const { best, examined } = limited
    ? refine(problem, pool[0], Math.min(3000, nodes - expanded), mix, deadline)
    : { best: pool[0], examined: 0 };
  expanded += examined;
  if (limited && expanded >= nodes) limits.add("nodes");
  if (deadline !== Infinity && performance.now() >= deadline)
    limits.add("time");
  if (!Number.isFinite(validation(best.selection, problem)))
    throw Error("invalid_result");
  // The refined winner need not be the only valid assignment. Let the
  // caller check retained final states without running the search again.
  if (alternatives)
    for (const state of pool) {
      if (state === best || state.requiredMissing > best.requiredMissing)
        continue;
      if (deadline !== Infinity && performance.now() >= deadline) {
        limits.add("time");
        break;
      }
      if (!Number.isFinite(validation(state.selection, problem))) continue;
      if (
        !alternatives({
          ...state,
          ...stats(),
          limited,
          expanded,
          loadCost: balance(state.loads, problem),
          mixCost: mix?.(state.selection) ?? 0,
        })
      )
        break;
    }
  return {
    ...best,
    ...stats(),
    limited,
    expanded,
    loadCost: balance(best.loads, problem),
    mixCost: mix?.(best.selection) ?? 0,
  };
}

/** A time alone is ambiguous when two campuses offer the same course
 * with different hours or constraints. Recheck the exact observed choice. */
export function placementAt(v: Variable, at: number, campus?: Slot["campus"]) {
  const rows = v.slots.filter(
    (s) => s.at === at && (!campus || s.campus === campus),
  );
  return rows.length === 1 ? rows[0] : undefined;
}
/** Validate after worker transfer, ignoring all client-provided units and rules. */
export function validateAssignment(
  problem: PlacementProblem,
  assignment: Record<string, number>,
  campuses: Record<string, Slot["campus"]> = {},
) {
  return !!replayAssignment(problem, assignment, campuses);
}

export function replayAssignment(
  problem: PlacementProblem,
  assignment: Record<string, number>,
  campuses: Record<string, Slot["campus"]> = {},
) {
  const selection: Selection = {};
  let loads = problem.base;
  if (Object.keys(assignment).length > problem.variables.length) return false;
  for (const v of problem.variables) {
    if (!Object.hasOwn(assignment, v.code)) {
      selection[v.code] = null;
      continue;
    }
    const chosen = placementAt(v, assignment[v.code], campuses[v.code]);
    if (!chosen || Object.hasOwn(problem.fixed, v.code)) return false;
    const updated = add(loads, chosen, problem);
    if (!updated) return false;
    loads = updated;
    selection[v.code] = chosen;
  }
  if (
    !Object.keys(assignment).every(
      (k) => Object.hasOwn(selection, k) && !!selection[k],
    )
  )
    return false;
  const caution = validation(selection, problem);
  if (!Number.isFinite(caution)) return false;
  const missing = problem.variables.filter((v) => !selection[v.code]);
  return {
    selection,
    loads,
    caution,
    omitted: missing.length,
    requiredMissing: missing.filter(required).length,
    expanded: 0,
    limited: false,
    score: balance(loads, problem),
  } satisfies Solution;
}
