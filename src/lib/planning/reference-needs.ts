import type { RefNode, RefTree } from "./reference-model.ts";
import type { ReportedGrade } from "./final-grades.ts";
import { gradeIssue } from "./reference-grades.ts";
import { minimums } from "./reference-plan.ts";
import { units } from "./reference-optimizer.ts";
export type StudyIssue = {
  path: string;
  title: string;
  kind:
    | "condition"
    | "check"
    | "unavailable"
    | "practicum"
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
    | "distribution"
    | "standing";
  distribution?: {
    metric: "credits" | "courses";
    comparison: "at_most" | "at_least" | "exactly";
    actual: number;
    target: number;
    selector: string;
    codes: string[];
  };
  /** The child choice/count was met, but its total is short before optional pools. */
  creditOnly?: boolean;
  /** Alternatives in a single unmet choice, never separate obligations. */
  options?: string[];
  detail?: string;
};
export type Estimate = {
  code: string;
  grade?: ReportedGrade;
  hours: number;
  amounts?: number[];
  fixed: boolean;
  rank: number;
  available: boolean;
};
type Need = {
  code: string;
  path: string;
  amount?: number;
  supplemental?: boolean;
  reused?: true;
};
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
  guided = false,
  poolRisk?: (route: Route) => number,
  selections?: ReadonlyMap<string, ReadonlySet<string>>,
) {
  const nodes = new Map(tree.nodes.map((n) => [n.path, n]));
  // Evaluate a posted attempt in the context of this specific path. A C-
  // can still contribute to an unrelated branch with no grade floor.
  function unmetGrade(code: string, path: string) {
    const grade = estimates.get(code)?.grade;
    if (!grade) return;
    for (let at = path; at; at = at.split(".").slice(0, -1).join(".")) {
      const constraint = nodes
        .get(at)
        ?.rules.find(
          (r) => r.kind === "mingrade" && gradeIssue(grade, r.grade),
        );
      if (constraint?.grade) return constraint.grade;
    }
  }
  if (pinned.size)
    pinned = new Map(
      [...pinned].filter(([code, path]) => !unmetGrade(code, path)),
    );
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
  // Sharing across distinct groups only. An unrestricted parent never
  // licenses reuse twice *inside* that same group. A credit floor still sees
  // just one seat. A suggested overlap is a review item, not an allocation.
  const share = guided
    ? tree.nodes
        .filter((n) =>
          n.rules.some(
            (r) =>
              r.kind === "dc" &&
              r.comparison === "unlimited_in_scope" &&
              /^Courses may double count without any limit with other requirements\b/i.test(
                r.wording,
              ),
          ),
        )
        .map((n) => n.path)
    : [];
  const within = (path: string, scope: string) =>
    path === scope || path.startsWith(scope + ".");
  const mayShare = (left: string, right: string) =>
    share.some((scope) => within(left, scope) !== within(right, scope));
  // At the first common parent, the previously linked seat already
  // contributes to the credit and course totals via reserved. Its second
  // use can satisfy that child's choice, once, subject to the same review
  // as a newly proposed overlap. Keep its identity until sibling selection
  // ends so the same seat cannot silently satisfy a third requirement.
  function reconcile(group: Route[], parent: RefNode) {
    if (!share.length || !reserved.has(parent.path)) return group;
    return group.map((route) => {
      let { count, amount } = route;
      const checks: StudyIssue[] = [];
      const needs = route.needs.map((req) => {
        const path = pinned.get(req.code);
        if (!path || req.reused || !within(path, parent.path)) return req;
        count--;
        amount -= req.amount ?? units(estimates.get(req.code)!.hours);
        checks.push({
          kind: "condition",
          path: req.path,
          title: nodes.get(req.path)?.title ?? req.code,
          detail: req.code,
        });
        return { ...req, reused: true as const };
      });
      return checks.length
        ? {
            ...route,
            count,
            amount,
            needs,
            checks: [...route.checks, ...checks],
          }
        : route;
    });
  }
  // Protect singleton core seats when trimming a large elective pool.
  // A course in an optional or unchosen branch is never reserved here.
  const mandatory = new Map<string, string>();
  function required(n: RefNode) {
    const limits = minimums(n);
    if (
      n.check ||
      limits.optional ||
      limits.restricted ||
      share.includes(n.path)
    )
      return;
    const branches = children.get(n.path) ?? [];
    if (!branches.length && n.options.length === 1)
      mandatory.set(n.options[0], n.path);
    if (limits.all) for (const c of branches) required(c);
  }
  if (guided) required(tree.nodes[0]);
  function combine(a: Route, b: Route) {
    const simple = plus(a, b);
    if (simple || !share.length) return simple;
    const byCode = new Map(a.needs.map((x) => [x.code, x]));
    const remainder = { ...b, needs: [] as Need[], checks: [...b.checks] };
    for (const next of b.needs) {
      const prior = byCode.get(next.code);
      if (!prior) {
        remainder.needs.push(next);
        continue;
      }
      if (
        prior.reused ||
        next.reused ||
        prior.amount !== next.amount ||
        !mayShare(next.path, prior.path)
      )
        return null;
      const entry = estimates.get(next.code)!;
      remainder.count--;
      remainder.amount -= next.amount ?? units(entry.hours);
      remainder.cost -= entry.fixed ? 0 : 100 + entry.rank;
      remainder.checks.push({
        kind: "condition",
        path: next.path,
        title: tree.nodes.find((n) => n.path === next.path)?.title ?? next.code,
        detail: next.code,
      });
    }
    return plus(a, remainder);
  }
  // The bounded frontier can keep twelve good variants that all reuse
  // a core seat. Try a disjoint choice from that exact pool at the same
  // credit value before reporting a duplicate. Pinned work stays put.
  const alternatives = new Map<string, Estimate[]>();
  function replaceDuplicate(a: Route, b: Route) {
    if (!guided || !b.needs.length) return null;
    const used = new Set([...a.needs, ...b.needs].map((n) => n.code));
    const needs = [...a.needs, ...b.needs];
    const first = new Map<string, number>();
    let cost = a.cost + b.cost;
    for (let i = 0; i < needs.length; i++) {
      const { code } = needs[i],
        previous = first.get(code);
      if (previous === undefined) {
        first.set(code, i);
        continue;
      }
      if (estimates.get(code)?.fixed) return null;
      let replaced = false;
      for (const at of [i, previous]) {
        const req = needs[at],
          node = nodes.get(req.path);
        if (!node || node.options.length < 2) continue;
        const entry = estimates.get(code)!;
        const amount = req.amount ?? units(entry.hours);
        const key = req.path + ":" + amount;
        if (!alternatives.has(key)) {
          const banned = new Set<string>();
          for (
            let n: RefNode | undefined = node;
            n;
            n = n.parent ? nodes.get(n.parent) : undefined
          )
            for (const c of n.excluded) banned.add(c);
          alternatives.set(
            key,
            node.options
              .flatMap((c) => {
                const e = estimates.get(c);
                return e?.available &&
                  !e.fixed &&
                  !banned.has(c) &&
                  (e.amounts ?? [units(e.hours)]).includes(amount)
                  ? [e]
                  : [];
              })
              .sort(
                (x, y) => x.rank - y.rank || x.code.localeCompare(y.code, "en"),
              ),
          );
        }
        const better = alternatives.get(key)!.find((e) => !used.has(e.code));
        if (!better) continue;
        needs[at] = {
          code: better.code,
          path: req.path,
          ...(better.amounts && { amount }),
        };
        cost += better.rank - entry.rank;
        used.add(better.code);
        if (at === previous) first.set(code, i);
        replaced = true;
        break;
      }
      if (!replaced) return null;
    }
    return {
      needs,
      cost,
      count: a.count + b.count,
      amount: a.amount + b.amount,
      checks: [...a.checks, ...b.checks],
      gaps: [...a.gaps, ...b.gaps],
    };
  }
  let limited = false,
    operations = 0;
  const counts = { generated: 0, duplicates: 0, discarded: 0 };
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
        JSON.stringify([r.gaps, r.checks]);
      if (seen.has(signature)) {
        counts.duplicates++;
        continue;
      }
      seen.add(signature);
      if (keep.length === n) {
        limited = true;
        counts.discarded++;
        continue;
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
    const limitsAmount = minAmount;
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
    for (const members of groups) {
      const group = reconcile(members, n);
      const pending = new Map<string, Partial[]>();
      function add(choice: Partial) {
        counts.generated++;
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
          const joined = combine(a.route, b);
          if (!joined || exceeds(joined)) continue;
          found = true;
          add({ route: joined, used: a.used + 1 });
        }
        if (all && !found && guided && !truncated) {
          for (const b of group) {
            const joined = replaceDuplicate(a.route, b);
            if (!joined || exceeds(joined)) continue;
            add({ route: joined, used: a.used + 1 });
            found = true;
            break;
          }
        }
        if (all && !found) {
          let partial = a.route;
          // A repeated course in one elective pool must not remove that
          // pool's unrelated required courses. Keep an explicit unsolved gap.
          if (guided && !truncated && group.length) {
            const conflict = new Set(a.route.needs.map((n) => n.code));
            const fallback = group
              .map((r) => {
                let count = r.count,
                  amount = r.amount,
                  cost = r.cost;
                const needs = r.needs.filter((req) => {
                  if (!conflict.has(req.code)) return true;
                  if (req.reused) return false;
                  const e = estimates.get(req.code)!;
                  count--;
                  amount -= req.amount ?? units(e.hours);
                  cost -= e.fixed ? 0 : 100 + e.rank;
                  return false;
                });
                return { ...r, needs, count, amount, cost };
              })
              .sort((a, b) => b.count - a.count || rank(a, b));
            for (const candidate of fallback) {
              const merged = plus(a.route, candidate);
              if (merged && !exceeds(merged)) {
                partial = merged;
                break;
              }
            }
          }
          add({
            route: { ...partial, gaps: [...partial.gaps, issue("duplicate")] },
            used: a.used + 1,
          });
        }
        if (truncated) break;
      }
      if (truncated) break;
      active = [...pending.values()].flatMap((pool) => {
        pool.sort((a, b) => rank(a.route, b.route));
        if (pool.length > width) {
          limited = true;
          counts.discarded += pool.length - width;
        }
        return pool.slice(0, width);
      });
      if (active.length > 256) {
        limited = true;
        counts.discarded += active.length - 256;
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
    if (all && !truncated) {
      done = active.filter(met).map((a) => a.route);
      // A positive total with an explicit "if needed" course set may
      // leave room to meet the floor there. Keep these routes competitive
      // while bounding the added cost. The fill stage must prove the floor
      // or report a gap, even if all mandatory children are complete.
      if (
        guided &&
        minAmount > 0 &&
        !exactCredits &&
        n.path !== "0" &&
        n.rules.some(
          (r) => r.kind === "minxunits" && r.comparison === "at_least",
        )
      ) {
        const pools = (children.get(n.path) ?? [])
          .filter((b) => minimums(b).optional)
          .flatMap((b) => children.get(b.path) ?? [])
          .filter(
            (b) =>
              !b.rules.some((t) => t.manual || t.variable) &&
              b.rules.some(
                (t) =>
                  t.kind === "xfromcourseset" &&
                  (t.comparison === "only_matches" ||
                    t.comparison === "count_all_matching"),
              ),
          );
        const available = new Set(pools.flatMap((n) => n.options));
        const seats = [...available]
          .map((code) => estimates.get(code))
          .filter(
            (e): e is Estimate =>
              !!e?.available && !e.fixed && e.rank < 100 && e.hours > 0,
          )
          .map((e) => units(e.hours))
          .sort((a, b) => b - a);
        // Compare the ordinary prerequisites before the bounded search
        // discards all three-credit alternatives. A permission-only route
        // cannot be treated as interchangeable with an approved extra seat.
        if (seats.length && poolRisk)
          done = done.map((r) => ({ ...r, cost: r.cost + poolRisk(r) }));
        if (seats.length)
          for (const { used, route } of active) {
            if (
              used < k ||
              route.count < minCourses ||
              exceeds(route) ||
              route.amount >= minAmount
            )
              continue;
            let missing = minAmount - route.amount,
              count = 0;
            for (const seat of seats) {
              missing -= seat;
              count++;
              if (missing <= 0) break;
            }
            if (missing > 0) continue;
            done.push({
              ...route,
              cost: route.cost + 100 * count + (poolRisk?.(route) ?? 0),
              checks: [
                ...route.checks,
                { ...issue("optional"), creditOnly: true },
              ],
            });
          }
      }
    }
    if (!done.length) {
      const chosen = active.sort(
        (a, b) =>
          (guided ? Math.min(k, b.used) - Math.min(k, a.used) : 0) ||
          (guided
            ? Math.min(minCourses, b.route.count) -
              Math.min(minCourses, a.route.count)
            : 0) ||
          (guided
            ? Math.min(minAmount, b.route.amount) -
              Math.min(minAmount, a.route.amount)
            : 0) ||
          a.route.gaps.length - b.route.gaps.length ||
          b.used - a.used ||
          b.route.amount - a.route.amount ||
          rank(a.route, b.route),
      )[0];
      const a = chosen?.route ?? blank();
      const creditOnly =
        guided &&
        !truncated &&
        !!chosen &&
        chosen.used >= k &&
        a.count >= minCourses &&
        !exactCredits &&
        a.amount < minAmount &&
        n.rules.some(
          (r) =>
            r.kind === "minxunits" &&
            r.threshold !== null &&
            units(r.threshold) === limitsAmount,
        );
      done = [
        {
          ...a,
          gaps: [
            ...a.gaps,
            {
              ...issue(truncated ? "limit" : "unavailable"),
              ...(creditOnly && { creditOnly: true as const }),
            },
          ],
        },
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
    // A BS/MS overlap seat requires an explicit combined-program status.
    // A student may have already assigned the credit. Keep that evidence
    // and request review, never infer the credential from the course.
    const combined = guided && /\bBS\/?MS students only\b/i.test(n.title);
    if (limits.restricted || (combined && !reserved.has(n.path))) {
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
    const open =
      guided &&
      n.options.length > 1 &&
      !share.some((s) => within(n.path, s)) &&
      !limits.all &&
      !!(limits.courses || limits.credits);
    const options = [...new Set(n.options)].filter(
      (code) => !banned.has(code) && (!open || !mandatory.has(code)),
    );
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
    const manual = combined || limits.review || !!n.unresolved.length;
    const checks = informational
      .flatMap((child) => build(child, banned)[0].checks)
      .concat(metChildren.flatMap((r) => r.checks));
    if (manual) checks.push(check("condition", limits.grade ?? undefined));
    let floor: string | undefined;
    // Narrow only this choice. Existing seats, sibling limits, exclusions
    // and the original audit tree still participate in the ordinary search.
    const selected = selections?.get(n.path);
    for (const code of options) {
      const assigned = pinned.get(code);
      if (assigned && !mayShare(assigned, n.path)) continue;
      const entry = estimates.get(code);
      if (!entry?.available) continue;
      if (selected && !entry.fixed && !selected.has(code)) continue;
      const blocked = unmetGrade(code, n.path);
      if (blocked) {
        floor = blocked;
        continue;
      }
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
          gaps: [
            floor
              ? check("condition", floor)
              : check(options.length ? "unavailable" : "manual"),
          ],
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
    // An empty child of an OR contributes neither a course nor credit.
    // Do not select a random unavailable leaf just to increase 'used'.
    // Keep exact, manual or nested decisions distinct.
    const alternatives =
      guided &&
      !all &&
      !options.length &&
      descendants.length > 1 &&
      (limits.children ?? 0) < descendants.length &&
      descendants.every(
        (d) =>
          !children.get(d.path)?.length &&
          d.rules.some((r) => r.kind === "course"),
      );
    const pools = alternatives
      ? groups.filter((group) =>
          group.some(
            (r) =>
              r.needs.length ||
              r.gaps.some(
                (g) => g.kind !== "unavailable" && g.kind !== "manual",
              ),
          ),
        )
      : groups;
    const routes = choose(
      pools,
      n,
      all,
      minimum,
      limits.courses ?? 0,
      units(limits.credits ?? 0),
    );
    if (alternatives && pools.length !== groups.length) {
      for (const route of routes) {
        const gap = route.gaps.find(
          (g) => g.kind === "unavailable" && g.path === n.path,
        );
        if (!gap) continue;
        const used = new Set([
          ...route.needs.map((x) => x.code),
          ...pinned.keys(),
        ]);
        const choices = [
          ...new Set(descendants.flatMap((d) => d.options)),
        ].filter((c) => !used.has(c) && !banned.has(c));
        if (choices.length)
          gap.options = choices.sort(
            (a, b) =>
              Number(/H$/.test(a)) - Number(/H$/.test(b)) ||
              a.localeCompare(b, "en"),
          );
      }
    }
    if (!checks.length) return routes;
    return routes.map((r) => ({ ...r, checks: [...r.checks, ...checks] }));
  }
  const routes = build(tree.nodes[0]).map((route) =>
    plus(placements, {
      ...route,
      needs: route.needs.filter((n) => !n.reused),
    })!,
  );
  return { routes, limited, counts, operations };
}
