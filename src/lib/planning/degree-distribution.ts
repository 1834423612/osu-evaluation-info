import { courseSelector, negativeSet } from "./degree-membership.ts";
import type { RefTree, RefRule, RefNode } from "./reference-model.ts";
import type { Route, StudyIssue } from "./reference-needs.ts";
import type { prepareStudy } from "./reference-profile.ts";
import {
  missingSupport,
  restrictedToAnotherProgram,
  specialExperience,
} from "./degree-fit.ts";
import { minimums } from "./reference-plan.ts";
import {
  units,
  scale,
  dependencies,
  type Slot,
} from "./reference-optimizer.ts";

type Profile = ReturnType<typeof prepareStudy>;
type Need = Route["needs"][number];
type Result = NonNullable<StudyIssue["distribution"]>;
type Bound = Pick<Result, "comparison" | "metric" | "selector"> & {
  owner: RefNode;
  scope: string;
  target: number;
  matches: (code: string) => boolean;
  // Total credit minima guide substitutions; only report those which
  // don't already have a more specific unplaced / unresolved issue.
  total: boolean;
};
const within = (path: string, at: string) =>
  path === at || path.startsWith(at + ".");
const compiled = new WeakMap<RefTree, Bound[]>();
const any = () => true;

function label(r: RefRule) {
  const text = r.wording.split("\n").slice(1).join(" ").trim() || r.wording;
  if (/^Courses? within one of these ranges:/.test(text)) {
    const ranges = text
      .slice(text.indexOf(":") + 1)
      .trim()
      .split(/,\s*/)
      .map((part) => /^(\*+|[A-Z]+) (\d{4})~-\1 (\d{4})~$/.exec(part));
    const first = ranges[0];
    if (
      first &&
      ranges.every((m) => m && m[2] === first[2] && m[3] === first[3])
    ) {
      const names = new Set(ranges.map((m) => m![1]));
      const prefix = [...names].some((s) => s.startsWith("*"))
        ? ""
        : [...names].join(" / ") + " ";
      return prefix + first[2] + "–" + first[3];
    }
  }
  if (r.kind === "xfromdepts")
    return r.wording.split(": ").at(-1)!.replace(/\.$/, "");
  return text.length <= 96 ? text : text.slice(0, 92) + "…";
}

/** Compile constraints over the selected BDP branch, never the student's
 * transcript. An unevaluable intersection (residency, permission, audit
 * tags, etc.) remains a review item. Counting a course here cannot earn it. */
function bounds(tree: RefTree) {
  const cached = compiled.get(tree);
  if (cached) return cached;
  const out: Bound[] = [];
  for (const n of tree.nodes) {
    if (n.rules.some((r) => r.manual || r.variable)) continue;
    const cap =
      /\b(?:take at most|maximum of|up to)\s+(\d+(?:\.\d+)?)\s+(?:credit )?hours?\b/i.exec(
        n.title,
      );
    if (cap)
      out.push({
        owner: n,
        scope: n.path,
        metric: "credits",
        comparison: "at_most",
        target: units(Number(cap[1])),
        selector: "",
        total: false,
        matches: any,
      });
    const recheck = n.rules.find((r) => r.kind === "checkfromreference");
    const shared =
      n.check &&
      n.rules.some(
        (r) => r.kind === "dc" && r.comparison === "unlimited_in_scope",
      );
    const area = recheck?.wording ?? "";
    const supplemental =
      n.check &&
      !recheck &&
      !shared &&
      !n.rules.some(
        (r) =>
          r.comparison === "only_matches" ||
          r.comparison === "count_all_matching",
      );
    // An independent institutional, grade or residency audit is not a pool.
    if (
      supplemental &&
      n.rules.some(
        (r) =>
          r.kind === "xwithgrades" ||
          r.kind === "gpa" ||
          r.kind === "requirementgpa",
      )
    )
      continue;
    const scope = supplemental
      ? "0"
      : shared
        ? n.parent
        : !recheck
          ? n.path
          : /toward the parent requirement/i.test(area)
            ? n.parent
            : /toward the current program/i.test(area)
              ? "0"
              : null;
    if (!scope) continue;
    const selected = n.rules
      .filter((r) => r.comparison === "only_matches")
      .map((r) => courseSelector(r));
    const omitted = n.rules.filter(negativeSet).map((r) => courseSelector(r));
    if (selected.some((t) => !t) || omitted.some((t) => !t)) continue;
    const passes = (code: string) =>
      selected.every((m) => m!.matches(code)) &&
      !omitted.some((m) => m!.matches(code));
    for (const r of n.rules) {
      const { metric, threshold, comparison } = r;
      if (
        (metric !== "courses" && metric !== "credits") ||
        threshold === null ||
        threshold < 0 ||
        (comparison !== "at_least" &&
          comparison !== "at_most" &&
          comparison !== "exactly")
      )
        continue;
      const total = r.kind === "minxunits" || r.kind === "minxcourses";
      if (!total && r.kind !== "xfromcourseset" && r.kind !== "xfromdepts")
        continue;
      if (
        !total &&
        !n.check &&
        n.options.length &&
        comparison === "at_least" &&
        n.rules.filter(
          (z) => z.kind === "xfromcourseset" && z.comparison === "at_least",
        ).length === 1
      )
        continue;
      const test = total ? any : courseSelector(r)?.matches;
      if (!test) continue;
      const selector = total
        ? n.rules
            .filter((t) => t.comparison === "only_matches")
            .map(label)
            .join(" + ")
        : label(r);
      out.push({
        owner: n,
        scope,
        metric,
        comparison,
        total: total && !recheck && !shared,
        target: metric === "credits" ? units(threshold) : threshold,
        selector,
        matches: (code) => test(code) && passes(code),
      });
    }
    // A parent ban also applies to choices inside a descendant.
    for (const r of n.rules.filter(negativeSet)) {
      if (recheck) continue;
      const test = courseSelector(r);
      if (test)
        out.push({
          owner: n,
          scope,
          metric: "courses",
          comparison: "at_most",
          target: 0,
          selector: label(r),
          total: false,
          matches: test.matches,
        });
    }
  }
  compiled.set(tree, out);
  return out;
}
function active(p: Profile, r: Route) {
  const used = new Set<string>();
  for (const x of [...r.needs, ...r.checks, ...r.gaps]) {
    for (let path = x.path; path; path = path.split(".").slice(0, -1).join("."))
      used.add(path);
  }
  return bounds(p.projection.tree).filter((b) => used.has(b.owner.path));
}
const value = (p: Profile, n: Need) =>
  n.amount ?? units(p.estimates.get(n.code)?.hours ?? 0);
function contributes(b: Bound, n: Need) {
  return within(n.path, b.scope) && b.matches(n.code);
}
function count(b: Bound, n: Need, amount: number) {
  return !contributes(b, n) ? 0 : b.metric === "courses" ? 1 : amount;
}
const deficit = (b: Bound, a: number) =>
  (b.comparison === "at_least"
    ? Math.max(0, b.target - a)
    : b.comparison === "at_most"
      ? Math.max(0, a - b.target)
      : Math.abs(b.target - a)) / (b.metric === "courses" ? 1 : scale);

/** Recover outside the knapsack beam. Each move must retain the exact
 * pool identity, respect existing records and improve at least one active
 * shortfall or mutual exclusion without breaking a satisfied bound. */
export function balancePools(p: Profile, r: Route) {
  const needs = [...r.needs],
    selected = new Set([...Object.keys(p.fixed), ...needs.map((n) => n.code)]);
  const limits = active(p, r);
  const nodes = new Map(p.projection.tree.nodes.map((n) => [n.path, n]));
  const amounts = needs.map((n) => value(p, n));
  const totals = limits.map((b) =>
    needs.reduce((v, n, i) => v + count(b, n, amounts[i]), 0),
  );
  const forbidden = new Map<string, Set<string>>();
  const bans = (path: string) => {
    if (!forbidden.has(path)) {
      const set = new Set<string>();
      for (
        let n = nodes.get(path);
        n;
        n = n.parent ? nodes.get(n.parent) : undefined
      )
        for (const c of n.excluded) set.add(c);
      forbidden.set(path, set);
    }
    return forbidden.get(path)!;
  };
  const shared = new Set(
    r.checks.flatMap((g) =>
      g.kind === "condition" && g.detail ? [g.detail] : [],
    ),
  );
  const immutable = (n: Need) =>
    Object.hasOwn(p.fixed, n.code) || shared.has(n.code);
  const swapped = new Set<number>();
  const program = p.projection.tree.program;
  function missingPrerequisites(slots: Slot[], others: ReadonlySet<string>) {
    return Math.min(
      ...slots.map((s) =>
        s.depends.reduce((sum, pred) => sum + missingSupport(pred, others), 0),
      ),
    );
  }
  function difficulty(code: string, others: ReadonlySet<string>) {
    const slots = p.reachable.get(code);
    if (!slots?.length) return 50;
    const row = p.index.at(code, slots[0].observedTerm, slots[0].campus!);
    const project =
      row &&
      /^Project:\s/i.test(row.title) &&
      [...others].some((c) => {
        if (!c.startsWith(code.split(" ")[0] + " ")) return false;
        const s = p.reachable.get(c)?.[0];
        return (
          s &&
          /^Project:\s/i.test(
            p.index.at(c, s.observedTerm, s.campus!)?.title ?? "",
          )
        );
      });
    return (
      missingPrerequisites(slots, others) +
      Number(!!project) * 5 +
      Number(!!row && specialExperience(row)) * 4 +
      Number(!!row && restrictedToAnotherProgram(row, program)) * 6 +
      Number(
        !!row &&
          row.rules.some((q) =>
            /\b(?:one|1) (?:sem|semester) (?:of )?(?:Biol|Chem)/i.test(q.text),
          ),
      ) *
        2
    );
  }
  let cost = r.cost;
  // Effort is bounded even on wildcard pools with thousands of offerings.
  let examined = 0;
  for (let pass = 0; pass < 24; pass++) {
    const errors = limits.map((b, i) => deficit(b, totals[i]));
    const conflict = new Set<string>(),
      veto = new Map<string, Set<string>>();
    for (const code of selected) {
      const slots = p.reachable.get(code);
      if (!slots?.length) continue;
      for (const other of slots[0].excludes) {
        if (!slots.every((s) => s.excludes.includes(other))) continue;
        if (!veto.has(other)) veto.set(other, new Set());
        veto.get(other)!.add(code);
        if (selected.has(other)) {
          conflict.add(code);
          conflict.add(other);
        }
      }
    }
    // Removing an alternative is safe only if the proposed set still
    // supplies an equally good route for every dependent. Recompute the
    // test after each move so two OR alternatives cannot both disappear.
    const predicates = [...selected].flatMap(
      (c) => p.reachable.get(c)?.[0]?.depends ?? [],
    );
    const supports = new Set(predicates.flatMap(dependencies));
    const needed = (code: string, others: Set<string>) =>
      supports.has(code) &&
      predicates.some(
        (pred) => missingSupport(pred, others) > missingSupport(pred, selected),
      );
    let best:
      | {
          at: number;
          need: Need;
          delta: number[];
          rank: number;
          gain: number;
          priority: number;
        }
      | undefined;
    for (let at = 0; at < needs.length && examined < 50000; at++) {
      const current = needs[at],
        node = nodes.get(current.path);
      if (!node || node.options.length < 2 || immutable(current)) continue;
      const priority = Number(conflict.has(current.code));
      const others = new Set(selected);
      others.delete(current.code);
      // Only optimize free choices. Do not sacrifice a known dependency
      // to obtain an easier elective, or keep swapping equivalent seats.
      const repair =
        !swapped.has(at) &&
        !needed(current.code, others) &&
        !/world language|foreign language|survey/i.test(node.title)
          ? difficulty(current.code, others)
          : 0;
      if (
        !priority &&
        !repair &&
        !limits.some((b, i) => errors[i] && within(node.path, b.scope))
      )
        continue;
      const min = minimums(node);
      const local = needs.reduce(
        (s, n, i) => s + (n.path === node.path ? amounts[i] : 0),
        0,
      );
      const old = limits.map((b) => count(b, current, amounts[at]));
      for (const code of node.options) {
        if (++examined > 50000) break;
        if (
          selected.has(code) ||
          bans(node.path).has(code) ||
          [...(veto.get(code) ?? [])].some((c) => c !== current.code)
        )
          continue;
        const entry = p.estimates.get(code);
        if (!entry?.available || entry.fixed) continue;
        const slots = p.reachable
          .get(code)
          ?.filter(
            (s) =>
              !s.excludes.some((c) => c !== current.code && selected.has(c)),
          );
        if (!slots?.length) continue;
        for (const amount of new Set(slots.map((s) => s.amount))) {
          if (amount !== amounts[at]) {
            if (
              min.exactCredits ||
              local - amounts[at] + amount < units(min.credits ?? 0)
            )
              continue;
            if (
              !repair &&
              (!errors.some(
                (e, i) =>
                  e && limits[i].total && within(node.path, limits[i].scope),
              ) ||
                amount < amounts[at])
            )
              continue;
            if (amount > amounts[at] + units(1) && !errors.some(Boolean))
              continue;
          }
          const need: Need = {
            code,
            path: node.path,
            ...(current.supplemental && { supplemental: true }),
            ...(entry.amounts && { amount }),
          };
          const delta = limits.map((b, i) => count(b, need, amount) - old[i]);
          let gain = 0,
            allowed = true;
          for (let i = 0; i < limits.length; i++) {
            if (!delta[i]) continue;
            const remaining = deficit(limits[i], totals[i] + delta[i]);
            if (remaining > errors[i]) {
              allowed = false;
              break;
            }
            gain += errors[i] - remaining;
          }
          if (!allowed || (!priority && !gain && !repair)) continue;
          const burden = difficulty(code, others);
          const reduction = repair - burden;
          if (!priority && !gain && reduction <= 0) continue;
          const rank =
            entry.rank +
            burden * 32 +
            Number(/H$/.test(code)) * 65 +
            Number(/ [6789]\d{3}/.test(code)) * 25 +
            (Math.abs(amount - amounts[at]) / scale) * 9;
          if (!priority && !gain) {
            if (
              rank >=
              (p.estimates.get(current.code)?.rank ?? 0) + repair * 32 - 3
            )
              continue;
            gain = reduction / 1000;
          }
          if (
            !best ||
            priority > best.priority ||
            (priority === best.priority &&
              (gain > best.gain ||
                (gain === best.gain &&
                  (rank < best.rank ||
                    (rank === best.rank &&
                      code.localeCompare(best.need.code, "en") < 0)))))
          )
            best = { at, need, delta, rank, gain, priority };
        }
      }
    }
    if (!best) break;
    const { at, need, delta } = best;
    swapped.add(at);
    selected.delete(needs[at].code);
    selected.add(need.code);
    cost +=
      (p.estimates.get(need.code)?.rank ?? 0) -
      (p.estimates.get(needs[at].code)?.rank ?? 0);
    needs[at] = need;
    amounts[at] = value(p, need);
    delta.forEach((d, i) => (totals[i] += d));
  }
  // Saved courses can occupy every remaining slot in a pool. Keep comparing
  // the prerequisites of unresolved alternatives even then, without making
  // any of their original slots available to the placement search.
  if (p.locked.length) {
    for (const need of needs) {
      if (immutable(need) || p.reachable.get(need.code)?.length) continue;
      const pool = nodes.get(need.path)?.options;
      const slots = p.slots.get(need.code);
      if (
        !slots?.length ||
        !pool ||
        pool.length < 2 ||
        pool.some((code) => p.reachable.get(code)?.length)
      )
        continue;
      const others = new Set(selected);
      others.delete(need.code);
      cost += missingPrerequisites(slots, others);
    }
  }
  // An optional published pool can meet a joint floor after the subtree was
  // compiled. Do not suppress any count, manual, or unresolved child issue.
  const gaps = r.gaps.filter(
    (g) =>
      !g.creditOnly ||
      !limits.some(
        (b, i) =>
          b.owner.path === g.path &&
          b.total &&
          b.metric === "credits" &&
          b.comparison === "at_least" &&
          totals[i] >= b.target,
      ),
  );
  return {
    ...r,
    needs,
    gaps,
    cost,
    amount: amounts.reduce((s, v) => s + v, 0),
    count: needs.length,
  };
}

/** Recount seats actually placed, not merely considered by the beam.
 * Program-scoped aggregates cannot consume unrelated electives or GE. */
export function distributionGaps(
  p: Profile,
  r: Route,
  placed: Record<string, { amount: number } | null | undefined>,
) {
  const missing: StudyIssue[] = [];
  const entries = r.needs.filter(
    (n) =>
      n.path.startsWith("0") &&
      (Object.hasOwn(p.fixed, n.code) || placed[n.code]),
  );
  for (const b of active(p, r)) {
    if (b.total && r.gaps.some((g) => g.path === b.owner.path)) continue;
    const rows = entries.filter((n) => contributes(b, n));
    const a =
      b.metric === "courses"
        ? rows.length
        : rows.reduce((s, n) => s + (placed[n.code]?.amount ?? value(p, n)), 0);
    if (!deficit(b, a)) continue;
    const factor = b.metric === "courses" ? 1 : scale;
    missing.push({
      path: b.owner.path,
      kind: "distribution",
      title: b.owner.title,
      distribution: {
        metric: b.metric,
        comparison: b.comparison,
        target: b.target / factor,
        actual: a / factor,
        selector: b.selector,
        codes: rows.map((n) => n.code),
      },
    });
  }
  return missing;
}
