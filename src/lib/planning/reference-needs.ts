import type { RefNode, RefTree } from "./reference-model.ts";
import { minimums } from "./reference-plan.ts";
import { units } from "./reference-optimizer.ts";
export type StudyIssue = {
  path: string;
  title: string;
  kind:
    | "condition"
    | "check"
    | "unavailable"
    | "manual"
    | "duplicate"
    | "capacity"
    | "prior"
    | "unknown_load"
    | "locked"
    | "alternative"
    | "load_conflict"
    | "outside"
    | "campus"
    | "optional"
    | "limit"
    | "standing";
  detail?: string;
};
export type Estimate = {
  code: string;
  hours: number;
  amounts?: number[];
  fixed: boolean;
  rank: number;
  available: boolean;
};
type Need = { code: string; path: string; amount?: number };
export type Route = {
  needs: Need[];
  amount: number;
  count: number;
  cost: number;
  gaps: StudyIssue[];
  checks: StudyIssue[];
};
const blank = (): Route => ({
  needs: [],
  amount: 0,
  count: 0,
  cost: 0,
  gaps: [],
  checks: [],
});
function plus(a: Route, b: Route): Route | null {
  const used = new Set(a.needs.map((n) => n.code));
  if (b.needs.some((n) => used.has(n.code))) return null;
  return {
    needs: [...a.needs, ...b.needs],
    amount: a.amount + b.amount,
    count: a.count + b.count,
    cost: a.cost + b.cost,
    gaps: [...a.gaps, ...b.gaps],
    checks: [...a.checks, ...b.checks],
  };
}
function rank(a: Route, b: Route) {
  return (
    a.gaps.length - b.gaps.length ||
    a.cost - b.cost ||
    a.needs.length - b.needs.length ||
    a.checks.length - b.checks.length ||
    a.amount - b.amount
  );
}
export function ruleRoutes(
  tree: RefTree,
  estimates: Map<string, Estimate>,
  width = 10,
  pinned: ReadonlyMap<string, string> = new Map(),
) {
  // Reserve the full assigned subtree before selecting anything. Even when a
  // k-of-n parent follows another child, the pinned credit still counts
  // against its exact limits. Add these needs to the final route only once.
  const reserved = new Map<
    string,
    { count: number; amount: number; own: number }
  >();
  const placements = blank();
  for (const [code, path] of pinned) {
    const entry = estimates.get(code);
    if (!entry?.fixed || !entry.available) continue;
    const amount = units(entry.hours);
    placements.needs.push({ code, path });
    placements.count++;
    placements.amount += amount;
    for (let at = path; at; at = at.split(".").slice(0, -1).join(".")) {
      const item = reserved.get(at) ?? { count: 0, amount: 0, own: 0 };
      item.count++;
      item.amount += amount;
      if (at === path) item.own++;
      reserved.set(at, item);
    }
  }
  const children = new Map<string, RefNode[]>();
  for (const n of tree.nodes) {
    if (!n.parent) continue;
    if (!children.has(n.parent)) children.set(n.parent, []);
    children.get(n.parent)!.push(n);
  }
  let limited = false,
    operations = 0;
  function best(routes: Route[], n = width) {
    const seen = new Set<string>();
    const keep: Route[] = [];
    routes.sort(rank);
    for (const r of routes) {
      const signature =
        r.needs
          .map((req) => req.code + "@" + req.path + "@" + (req.amount ?? ""))
          .sort()
          .join("|") +
        "#" +
        r.gaps.map((g) => g.path).join(",");
      if (seen.has(signature)) continue;
      seen.add(signature);
      if (keep.length === n) {
        limited = true;
        break;
      }
      keep.push(r);
    }
    return keep;
  }
  // A k-of-n group is a bounded knapsack over DISTINCT child selections.
  // Do not fold a minimum child count into a course count or use the first
  // successful branch when a simultaneous credit floor is still unmet.
  function choose(
    groups: Route[][],
    n: RefNode,
    all: boolean,
    k: number,
    minCourses: number,
    minAmount: number,
  ) {
    type Partial = { route: Route; used: number };
    const { exactCredits, exactCourses, exactChildren } = minimums(n);
    const prior = reserved.get(n.path);
    minCourses -= prior?.count ?? 0;
    minAmount -= prior?.amount ?? 0;
    if (!all && !children.get(n.path)?.length)
      k = Math.max(0, k - (prior?.own ?? 0));
    const exceeds = (route: Route) =>
      (exactCourses && route.count > minCourses) ||
      (exactCredits && route.amount > minAmount);
    const met = (x: Partial) =>
      x.used >= k &&
      x.route.count >= minCourses &&
      x.route.amount >= minAmount &&
      !exceeds(x.route);
    const issue = (kind: StudyIssue["kind"]): StudyIssue => ({
      kind,
      path: n.path,
      title: n.title,
    });
    let active: Partial[] = [{ route: blank(), used: 0 }];
    if (exceeds(active[0].route))
      return [{ ...blank(), gaps: [issue("duplicate")] }];
    if (!all && met(active[0])) return [blank()];
    let done: Route[] = [];
    let truncated = false;
    for (const group of groups) {
      const pending = new Map<string, Partial[]>();
      function add(choice: Partial) {
        if (!all && met(choice)) {
          done.push(choice.route);
          return;
        }
        const key = [
          Math.min(k, choice.used),
          Math.min(minCourses, choice.route.count),
          Math.min(minAmount, choice.route.amount),
        ].join("/");
        if (!pending.has(key)) pending.set(key, []);
        pending.get(key)!.push(choice);
      }
      for (const a of active) {
        if (!all) add(a);
        // A credit floor cannot relax an exact count of selected groups.
        if (exactChildren && a.used >= k) continue;
        let found = false;
        for (const b of group) {
          if (++operations > 300000) {
            truncated = true;
            limited = true;
            break;
          }
          const joined = plus(a.route, b);
          if (!joined || exceeds(joined)) continue;
          found = true;
          add({ route: joined, used: a.used + 1 });
        }
        if (all && !found) {
          add({
            route: { ...a.route, gaps: [...a.route.gaps, issue("duplicate")] },
            used: a.used + 1,
          });
        }
        if (truncated) break;
      }
      if (truncated) break;
      active = [...pending.values()].flatMap((pool) => {
        pool.sort((a, b) => rank(a.route, b.route));
        if (pool.length > width) limited = true;
        return pool.slice(0, width);
      });
      if (active.length > 256) {
        limited = true;
        active.sort(
          (a, b) =>
            b.used - a.used ||
            b.route.amount - a.route.amount ||
            rank(a.route, b.route),
        );
        active.length = 256;
      }
      if (done.length > width * 4) done = best(done);
    }
    if (all && !truncated) done = active.filter(met).map((a) => a.route);
    if (!done.length) {
      const a =
        active.sort(
          (a, b) =>
            a.route.gaps.length - b.route.gaps.length ||
            b.used - a.used ||
            b.route.amount - a.route.amount ||
            rank(a.route, b.route),
        )[0]?.route ?? blank();
      done = [
        { ...a, gaps: [...a.gaps, issue(truncated ? "limit" : "unavailable")] },
      ];
    }
    return best(done);
  }

  function build(
    n: RefNode,
    inherited: ReadonlySet<string> = new Set(),
  ): Route[] {
    const limits = minimums(n);
    const check = (kind: StudyIssue["kind"], detail?: string): StudyIssue => ({
      kind,
      path: n.path,
      title: n.title,
      ...(detail ? { detail } : {}),
    });
    if (n.check || limits.optional) {
      return [{ ...blank(), checks: [check(n.check ? "check" : "optional")] }];
    }
    if (limits.restricted) {
      return [{ ...blank(), gaps: [check("manual")] }];
    }
    const banned = new Set([...inherited, ...n.excluded]);
    const branches = children.get(n.path) ?? [];
    const informational = branches.filter(
      (child) => child.check || minimums(child).optional,
    );
    const descendants = branches.filter(
      (child) => !informational.includes(child),
    );
    const options = [...new Set(n.options)].filter((code) => !banned.has(code));
    const groups: Route[][] = [];
    const metChildren: Route[] = [];
    for (const child of descendants) {
      const branches = build(child, banned);
      const done = reserved.has(child.path)
        ? branches.find((r) => !r.needs.length && !r.gaps.length)
        : undefined;
      if (done) metChildren.push(done);
      else groups.push(branches);
    }
    if (limits.exactChildren && metChildren.length > limits.children!)
      return [{ ...blank(), gaps: [check("duplicate")] }];
    const manual = limits.review || !!n.unresolved.length;
    const checks = informational
      .flatMap((child) => build(child, banned)[0].checks)
      .concat(metChildren.flatMap((r) => r.checks));
    if (manual) checks.push(check("condition", limits.grade ?? undefined));
    for (const code of options) {
      if (pinned.has(code)) continue;
      const entry = estimates.get(code);
      if (!entry?.available) continue;
      // One course, one choice. A change in fixed units between terms can
      // satisfy a different parent threshold. Keep its variants together so
      // the same code can never supply two distinct courses.
      groups.push(
        (entry.amounts ?? [units(entry.hours)]).map((amount) => ({
          ...blank(),
          needs: [{ code, path: n.path, ...(entry.amounts && { amount }) }],
          count: 1,
          amount,
          cost: entry.fixed ? 0 : 100 + entry.rank,
        })),
      );
    }
    if (!groups.length && !reserved.has(n.path)) {
      if (
        informational.length === branches.length &&
        informational.length &&
        limits.all &&
        !limits.courses &&
        !limits.credits &&
        !options.length
      )
        return [{ ...blank(), checks }];
      return [
        {
          ...blank(),
          gaps: [check(options.length ? "unavailable" : "manual")],
          checks,
        },
      ];
    }
    // A mixed parent/child pool needs a manual check. Never infer overlap.
    if (descendants.length && options.length) checks.push(check("condition"));
    const all =
      limits.all ||
      (descendants.length > 0 &&
        limits.children === null &&
        limits.credits === null &&
        limits.courses === null);
    const minimum = all
      ? groups.length
      : Math.max(
          0,
          (limits.children ?? (limits.courses || limits.credits ? 0 : 1)) -
            metChildren.length,
        );
    const routes = choose(
      groups,
      n,
      all,
      minimum,
      limits.courses ?? 0,
      units(limits.credits ?? 0),
    );
    if (!checks.length) return routes;
    return routes.map((r) => ({ ...r, checks: [...r.checks, ...checks] }));
  }
  const routes = build(tree.nodes[0]).map((route) => plus(placements, route)!);
  return { routes, limited };
}
