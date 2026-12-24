import {
  units,
  type PlacementProblem,
  type Predicate,
  type Slot,
  type Ordering,
} from "./reference-optimizer.ts";

type Edge = { from: string; to: string; order: Ordering };
export type RouteTiming = {
  code: string;
  path: string;
  earliest: string | null;
  latest: string | null;
  offerings: number;
  slack: number | null;
  strictCycle: boolean;
  sameTerm: string[];
  unlocks: string[];
};

// Keep only edges present on every branch and in every usable offering.
// A review, an unselected OR arm or a fixed prior course is not a new need.
function common(branches: Edge[][]) {
  return (branches[0] ?? []).filter((edge) =>
    branches.every((group) =>
      group.some(
        (other) =>
          edge.from === other.from &&
          edge.to === other.to &&
          edge.order === other.order,
      ),
    ),
  );
}
function mandatory(p: Predicate, owner: string): Edge[] {
  if (p.op === "course") return [{ from: p.code, to: owner, order: p.order }];
  if (p.op === "all") return p.args.flatMap((child) => mandatory(child, owner));
  if (p.op === "any")
    return common(p.args.map((child) => mandatory(child, owner)));
  return [];
}
const occupied = (s: Slot) => s.amount + units(s.practicum?.hours ?? 0);
const matches = (a: number, b: number, order: Ordering) =>
  order === "before" ? a < b : order === "by" ? a <= b : a === b;

/** Necessary conditions for full coverage of this one route. Do not reuse
 * restricted domains when finding the best partial plan. An elective that
 * may be omitted never imposes an unconditional reverse constraint. */
export function fullRouteDomains(problem: PlacementProblem) {
  const { base, fixed, variables, capacity, heavyLimit } = problem;
  const must = new Set(
    variables
      .filter((v) => !v.path.startsWith("degree/elective/"))
      .map((v) => v.code),
  );
  const domains = new Map(
    variables.map((v) => [
      v.code,
      v.slots.filter((s) => {
        const load = base[s.at];
        return (
          load &&
          !load.blocked &&
          load.amount + (load.reserve ?? 0) + occupied(s) <= capacity &&
          load.heavy + s.heavy <= heavyLimit &&
          !s.excludes.some((c) => c !== v.code && Object.hasOwn(fixed, c)) &&
          !s.beforeCreditOf?.some((c) => fixed[c] <= s.at)
        );
      }),
    ]),
  );
  const edges: Edge[] = [];
  for (const code of must) {
    const rows = domains.get(code)!;
    const shared = common(
      rows.map((s) => [
        ...s.depends.flatMap((p) => mandatory(p, code)),
        ...(s.beforeCreditOf ?? []).map((c) => ({
          from: code,
          to: c,
          order: "before" as const,
        })),
      ]),
    );
    for (const e of shared) {
      if (!must.has(e.from) || !must.has(e.to)) continue;
      edges.push(e);
      if (e.order === "together")
        edges.push({ from: e.to, to: e.from, order: e.order });
    }
  }
  const next = new Map([...must].map((code) => [code, new Set<string>()]));
  for (const e of edges) next.get(e.from)!.add(e.to);
  // At most 180 variables. Mutual reachability gives SCCs, including pure
  // by-cycles whose members must share one term even across campuses.
  const downstream = new Map<string, Set<string>>();
  for (const code of must) {
    const seen = new Set([code]);
    for (const at of seen) for (const child of next.get(at)!) seen.add(child);
    downstream.set(code, seen);
  }
  const groups = new Map<string, string[]>();
  const strict = new Set<string>();
  for (const code of must) {
    if (groups.has(code)) continue;
    const group = [...downstream.get(code)!]
      .filter((c) => downstream.get(c)!.has(code))
      .sort();
    const cycle = edges.some(
      (e) =>
        e.order === "before" && group.includes(e.from) && group.includes(e.to),
    );
    for (const member of group) {
      groups.set(member, group);
      if (cycle) {
        strict.add(member);
        domains.set(member, []);
      }
    }
  }
  function support(p: Predicate, at: number): boolean {
    if (p.op === "review") return true;
    if (p.op === "false") return false;
    if (p.op === "course")
      return Object.hasOwn(fixed, p.code)
        ? matches(fixed[p.code], at, p.order)
        : !!domains.get(p.code)?.some((s) => matches(s.at, at, p.order));
    return (
      !!p.args.length &&
      (p.op === "all"
        ? p.args.every((q) => support(q, at))
        : p.args.some((q) => support(q, at)))
    );
  }
  const cohorts = [...new Set(groups.values())].filter((g) => g.length > 1);
  let changed = true;
  while (changed) {
    changed = false;
    function retain(code: string, filter: (s: Slot) => boolean) {
      const slots = domains.get(code)!;
      const kept = slots.filter(filter);
      if (kept.length !== slots.length) {
        changed = true;
        domains.set(code, kept);
      }
    }
    for (const code of domains.keys())
      retain(code, (s) => s.depends.every((p) => support(p, s.at)));
    for (const { from, to, order } of edges) {
      retain(from, (a) =>
        domains.get(to)!.some((b) => matches(a.at, b.at, order)),
      );
      retain(to, (b) =>
        domains.get(from)!.some((a) => matches(a.at, b.at, order)),
      );
    }
    for (const group of cohorts) {
      const allowed = base.map((load, i) => {
        let credits = load.amount + (load.reserve ?? 0),
          heavy = load.heavy;
        for (const member of group) {
          const slots = domains.get(member)!.filter((s) => s.at === i);
          if (!slots.length) return false;
          credits += Math.min(...slots.map(occupied));
          heavy += Math.min(...slots.map((s) => s.heavy));
        }
        return credits <= capacity && heavy <= heavyLimit;
      });
      for (const member of group) retain(member, (s) => allowed[s.at]);
    }
  }
  function timing(periods: string[]): RouteTiming[] {
    return variables
      .filter((v) => must.has(v.code))
      .map(({ code, path }) => {
        const choices = new Set(domains.get(code)!.map((s) => s.at));
        const early = Math.min(...choices),
          late = Math.max(...choices);
        const group = groups.get(code)!;
        return {
          code,
          path,
          earliest: periods[early] ?? null,
          latest: periods[late] ?? null,
          offerings: choices.size,
          slack: choices.size ? late - early : null,
          strictCycle: strict.has(code),
          sameTerm: group.length > 1 ? group : [],
          unlocks: choices.size
            ? [...downstream.get(code)!]
                .filter((c) => !group.includes(c) && domains.get(c)!.length)
                .sort()
            : [],
        };
      });
  }
  return { domains, timing };
}
