import type { StudyInput, prepareStudy } from "./reference-profile.ts";
import type { RefNode } from "./reference-model.ts";
import { minimums } from "./reference-plan.ts";
import type { Route } from "./reference-needs.ts";
import {
  restrictedToAnotherProgram,
  missingSupport,
  specialExperience,
} from "./degree-fit.ts";
import { courseSelector } from "./degree-membership.ts";
import { scale, units } from "./reference-optimizer.ts";
type Profile = ReturnType<typeof prepareStudy>;

const within = (path: string, root: string) =>
  path === root || path.startsWith(root + ".");
const approved = (n: RefNode) =>
  n.rules.some(
    (r) =>
      r.kind === "xfromcourseset" &&
      (r.comparison === "only_matches" ||
        r.comparison === "count_all_matching"),
  );

/**
 * Only used on a positive floor with an optional, approved pool. Estimate
 * the cost of an extra prerequisite or unresolved permission before beam
 * pruning. The real selectors, placement and grade rules are unchanged.
 */
export function poolRisk(p: Profile) {
  const base = new Set(Object.keys(p.fixed));
  for (const n of p.projection.tree.nodes)
    if (!n.check && n.options.length === 1 && !minimums(n).optional)
      base.add(n.options[0]);
  return (r: Route) => {
    const present = new Set([...base, ...r.needs.map((n) => n.code)]);
    let cost = 0;
    for (const n of r.needs) {
      if (Object.hasOwn(p.fixed, n.code)) continue;
      const slots = p.reachable.get(n.code);
      if (!slots?.length) continue;
      const missing = Math.min(
        ...slots.map((s) =>
          s.depends.reduce((m, d) => m + missingSupport(d, present), 0),
        ),
      );
      const row = p.index.at(n.code, slots[0].observedTerm, slots[0].campus!);
      const science =
        row?.rules.some(
          (q) =>
            q.kind === "prerequisite" &&
            /\b(?:one|1) (?:sem|semester) of Biological Sciences\b/i.test(
              q.text,
            ),
        ) &&
        ![...present].some((c) => /^(?:BIOLOGY|EEOB|MICRBIO|MOLGEN) /.test(c));
      // A missing class may itself consume a seat. Keep the lower-risk
      // extra-pool route alive without banning a mandatory, uncertain one.
      cost += (Math.min(2, missing) + Number(!!science)) * 125;
    }
    return cost;
  };
}

/** A supplemental check may reuse classes already counted elsewhere.
 * It is never a second allocation. An open, named pool supplies suggestions
 * only for positive credit floors in the *selected* parent branch. */
export function additionalChecks(
  input: StudyInput,
  p: Profile,
  r: Route,
): Route {
  if (!input.options.degree) return r;
  const pending = r.checks.filter((x) => x.kind === "optional" && x.creditOnly);
  if (pending.length)
    r = {
      ...r,
      checks: r.checks.filter((x) => !pending.includes(x)),
      gaps: [
        ...r.gaps,
        ...pending.map((x) => ({ ...x, kind: "unavailable" as const })),
      ],
    };
  const needs = [...r.needs],
    checks = [...r.checks];
  const nodes = p.projection.tree.nodes,
    byPath = new Map(nodes.map((n) => [n.path, n]));
  const focus = new Set(p.projection.tracks.map((t) => t.selected.path));
  const used = new Set([...Object.keys(p.fixed), ...needs.map((n) => n.code)]);
  const credits = (code: string) => units(p.estimates.get(code)?.hours ?? 0);
  const areas = new Set<string>();
  for (const flag of r.checks) if (flag.kind === "check") areas.add(flag.path);
  const optional = r.checks
    .filter((a) => a.kind === "optional")
    .map((a) => a.path);
  const pools = nodes.filter(
    (n) =>
      (areas.has(n.path) ||
        (approved(n) && optional.includes(n.parent ?? ""))) &&
      n.options.length &&
      !n.rules.some((c) => c.manual || c.variable),
  );
  const present = new Set(needs.map((c) => c.path));
  const parents = new Map<string, RefNode[]>();
  for (const n of nodes)
    if (n.parent) {
      if (!parents.has(n.parent)) parents.set(n.parent, []);
      parents.get(n.parent)!.push(n);
    }
  const hoursIn = (path: string) =>
    needs.reduce(
      (sum, item) =>
        sum +
        (within(item.path, path) ? (item.amount ?? credits(item.code)) : 0),
      0,
    );
  const active = (path: string) =>
    focus.has(path) || needs.some((n) => within(n.path, path));
  const choices = (n: RefNode) => {
    const selected = [...used].flatMap(
      (code) => p.slots.get(code)?.[0]?.excludes ?? [],
    );
    const excluded = new Set([...n.excluded, ...selected]);
    let ancestor = n.parent;
    while (ancestor) {
      const parent = byPath.get(ancestor);
      if (!parent) break;
      for (const c of parent.excluded) excluded.add(c);
      ancestor = parent.parent;
    }
    const ranked = n.options.flatMap((code) => {
      if (used.has(code) || excluded.has(code) || !credits(code)) return [];
      const slots = p.reachable.get(code);
      if (
        !slots?.length ||
        slots.every((slot) => slot.excludes.some((e) => used.has(e)))
      )
        return [];
      const estimate = p.estimates.get(code)!;
      const row = p.index.at(code, slots[0].observedTerm, slots[0].campus!);
      const supports = Math.min(
        ...slots.map((s) =>
          s.depends.reduce((sum, x) => sum + missingSupport(x, used), 0),
        ),
      );
      const high = Number(/ [456]\d{3}/.test(code));
      const major = needs.filter(
        (req) => req.code.split(" ")[0] === code.split(" ")[0],
      ).length;
      const restricted =
        !!row && restrictedToAnotherProgram(row, input.tree.program);
      const special = !!row && specialExperience(row);
      const rank =
        estimate.rank +
        supports * 40 +
        high * 4 -
        Math.min(16, major * 4) +
        Number(/H$/.test(code)) * 65 +
        Number(restricted) * 200 +
        Number(special) * 130 +
        Number(/ [6789]\d{3}/.test(code)) * 100;
      return [{ code, rank, restricted, special }];
    });
    return ranked.sort(
      (a, b) => a.rank - b.rank || a.code.localeCompare(b.code, "en"),
    );
  };
  let added = 0;
  function extra(n: RefNode, count: number, amount: number) {
    const courses = choices(n);
    for (const { code } of courses) {
      if ((count <= 0 && amount <= 0) || added >= 20) break;
      if (
        [...used].some((c) =>
          p.slots.get(c)?.every((s) => s.excludes.includes(code)),
        ) ||
        !p.reachable
          .get(code)
          ?.some((s) => s.excludes.every((c) => !used.has(c)))
      )
        continue;
      needs.push({ code, path: n.path, supplemental: true });
      used.add(code);
      count--;
      amount -= credits(code);
      added++;
    }
    checks.push({ kind: "condition", path: n.path, title: n.title });
  }
  for (const n of pools) {
    if (approved(n)) continue;
    const parent = n.parent && byPath.get(n.parent);
    const title = (!parent ? "" : parent.title + " ") + n.title;
    if (
      !/\b(?:major prerequisite|embedded literac(?:y|ies)|advanced writing|technology requirement|data analysis|lab courses|digital media requirement)\b/i.test(
        title,
      )
    )
      continue;
    const current = [...used].filter((code) => n.options.includes(code));
    const limits = minimums(n);
    // A non-consuming literacy check may be the only place a course
    // appeared. Keep its selected identity in the recount after a save.
    // Never reassign an unrelated GE or an entire unused optional pool.
    for (const code of current) {
      if (
        p.intent.supplemental.get(code) !== n.path ||
        needs.some((c) => c.code === code)
      )
        continue;
      needs.push({ code, path: n.path, supplemental: true });
      checks.push({
        kind: "condition",
        path: n.path,
        title: n.title,
        detail: code,
      });
      added++;
    }
    const count = (limits.courses ?? 0) - current.length;
    const amount =
      units(limits.credits ?? 0) -
      current.reduce((sum, c) => sum + credits(c), 0);
    if (count > 0 || amount > 0) extra(n, count, amount);
  }
  // Some parents specify only a minimum number of hours. A nested
  // "at least" group may supply another course, whereas "exactly" may not.
  function supplies(n: RefNode, scope: string) {
    if (
      !n.options.length ||
      n.rules.some((c) => c.manual || c.variable) ||
      !within(n.path, scope)
    )
      return false;
    if (pools.includes(n) && approved(n)) return true;
    const parent = n.parent && byPath.get(n.parent);
    if (!parent || n.check || n.review) return false;
    if (optional.includes(parent.path))
      return (parents.get(parent.path)?.length ?? 0) === 1;
    if (present.has(n.path))
      return (
        n.options.length > 1 &&
        n.rules.some(
          (r) => r.kind === "xfromcourseset" && r.comparison === "at_least",
        ) &&
        !n.rules.some((r) => r.comparison === "exactly")
      );
    // Single child pools under a stricter aggregate hour requirement.
    return (
      parent.parent === scope &&
      active(parent.path) &&
      !present.has(n.path) &&
      n.options.length === 1 &&
      parent.rules.some(
        (r) => r.kind === "anyxof" && r.comparison === "at_least",
      ) &&
      !parent.rules.some((r) => r.comparison === "exactly")
    );
  }
  const additional = new Map<string, ReturnType<typeof choices>>();
  const floors = r.gaps
    .filter((g) => g.creditOnly && g.path !== "0" && active(g.path))
    .sort((a, b) => b.path.length - a.path.length);
  for (const gap of floors) {
    const scope = byPath.get(gap.path)!;
    const floor = minimums(scope).credits;
    if (!floor) continue;
    const sources = nodes.filter((n) => supplies(n, scope.path));
    const restrictions = scope.rules
      .filter(
        (r) =>
          r.kind === "xfromdepts" &&
          r.comparison === "at_least" &&
          r.threshold !== null,
      )
      .map((r) => ({ test: courseSelector(r), target: units(r.threshold!) }));
    for (let i = 0; i < 12 && added < 24; i++) {
      const missing = units(floor) - hoursIn(scope.path);
      if (missing <= 0) break;
      const short = restrictions.filter(
        (q) =>
          q.test &&
          needs
            .filter(
              (n) => within(n.path, scope.path) && q.test!.matches(n.code),
            )
            .reduce((s, n) => s + (n.amount ?? credits(n.code)), 0) < q.target,
      );
      const excludes = new Set(
        [...used].flatMap((c) => p.slots.get(c)?.[0]?.excludes ?? []),
      );
      let best: { n: RefNode; code: string; cost: number } | undefined;
      for (const n of sources) {
        const parent = byPath.get(n.parent!)!;
        const chosen = needs.filter((c) => c.path === n.path);
        if (n.rules.some((r) => r.kind === "course") && chosen.length) continue;
        if (!additional.has(n.path)) additional.set(n.path, choices(n));
        let cap = Infinity;
        for (
          let a: RefNode | undefined = n;
          a;
          a = a.parent ? byPath.get(a.parent) : undefined
        ) {
          const max =
            /\b(?:take at most|maximum of|up to)\s+(\d+(?:\.\d+)?)\s+(?:credit )?hours?\b/i.exec(
              a.title,
            );
          if (max) cap = Math.min(cap, units(Number(max[1])) - hoursIn(a.path));
          for (const r of a.rules)
            if (
              r.kind === "minxunits" &&
              r.threshold !== null &&
              ["at_most", "exactly"].includes(r.comparison ?? "")
            )
              cap = Math.min(cap, units(r.threshold) - hoursIn(a.path));
        }
        if (
          !approved(n) &&
          parent?.path !== scope.path &&
          n.options.length === 1 &&
          chosen.length
        )
          continue;
        // Retain individually revalidated draft electives in this pool.
        // They already occupy a semester and are not new placements.
        for (const [code, path] of p.intent.supplemental) {
          if (
            path !== n.path ||
            !Object.hasOwn(p.fixed, code) ||
            needs.some((item) => item.code === code) ||
            excludes.has(code) ||
            !credits(code) ||
            credits(code) > cap
          )
            continue;
          const cost =
            -10000 - short.filter((t) => t.test!.matches(code)).length * 100;
          if (!best || cost < best.cost) best = { code, cost, n };
        }
        for (const option of additional.get(n.path)!) {
          const { code, rank } = option,
            size = credits(code);
          if (
            used.has(code) ||
            excludes.has(code) ||
            size > cap ||
            option.restricted ||
            option.special ||
            !p.reachable
              .get(code)
              ?.some((s) => s.excludes.every((c) => !used.has(c)))
          )
            continue;
          const cost =
            rank +
            Number(!approved(n) && !optional.includes(n.parent ?? "")) * 9 +
            (missing <= units(5)
              ? (Math.abs(missing - size) / scale) * 10
              : Math.abs(size / scale - 3) * 3) -
            short.filter((t) => t.test!.matches(code)).length * 100;
          if (
            !best ||
            cost < best.cost ||
            (cost === best.cost && code.localeCompare(best.code, "en") < 0)
          )
            best = { code, cost, n };
        }
      }
      if (!best) break;
      const { code, n } = best;
      needs.push({ code, path: n.path, supplemental: true });
      used.add(code);
      if (!checks.some((g) => g.kind === "condition" && g.path === n.path))
        checks.push({ kind: "condition", path: n.path, title: n.title });
      added++;
    }
  }
  return added ? { ...r, needs, checks } : r;
}
