import type {
  Predicate,
  Slot,
  Variable,
  PlacementProblem,
  Selection,
} from "./reference-optimizer.ts";
import { supportingCourses } from "./reference-optimizer.ts";
import type { StudyOptions } from "./reference-profile.ts";
import { studentPreferences } from "./study-preferences.ts";

type LoadCue = Pick<Slot, "heavy" | "demands">;

/**
 * Prerequisites shared by all currently feasible branches. A possible
 * waiver is not evidence that a student is following the harder route.
 * The solver is still responsible for checking the actual predicates.
 */
function unavoidable(
  p: Predicate,
  uses: (code: string, order: string) => boolean,
): Set<string> | null {
  if (p.op === "course")
    return uses(p.code, p.order) ? new Set([p.code]) : null;
  if (p.op === "false") return null;
  if (p.op === "review") return new Set();
  let set: Set<string> | undefined;
  for (const arg of p.args) {
    const next = unavoidable(arg, uses);
    if (!next) {
      if (p.op === "all") return null;
      continue;
    }
    if (!set) set = next;
    else if (p.op === "all") for (const code of next) set.add(code);
    else for (const code of set) if (!next.has(code)) set.delete(code);
  }
  return set ?? null;
}

const named = (s: LoadCue) => s.demands?.includes("named");
const applies = (at: number, prev: number, order: string) =>
  order === "before" ? prev < at : order === "by" ? prev <= at : prev === at;
function relatedDistance(
  before: string[],
  weight: (code: string) => LoadCue,
  earlier: (code: string) => string[],
) {
  if (before.some((code) => weight(code).heavy)) return 1;
  // Two hops only for an explicitly chosen course or subject. A broad
  // workload preference alone must not color a whole major.
  return before.some((code) => earlier(code).some((c) => named(weight(c))))
    ? 2
    : 0;
}

/** Compute branch-aware preferences locally for one candidate route.
 * Slots in the catalog profile are shared. Never mutate them. */
export function guidePathways(
  variables: Variable[],
  fixed: Record<string, number>,
  options: StudyOptions,
) {
  if (!options.degree) return;
  const byCode = new Map(variables.map((v) => [v.code, v]));
  const prefs = studentPreferences(options);
  const weight = (code: string) =>
    byCode.get(code)?.slots[0] ?? prefs.load(code);
  const earlier = new Map<string, Set<string>>();
  const layers = new Map<Slot, string[]>();
  const child = new Map<string, Set<string>>();
  // Seasonal variants and ambiguous ORs cannot by themselves establish
  // a critical path. Use the intersection over viable semesters.
  for (const v of variables) {
    let common: Set<string> | undefined;
    for (const slot of v.slots) {
      const deps = unavoidable(
        { op: "all", args: slot.depends },
        (code, order) => {
          if (code === v.code) return false;
          if (Object.hasOwn(fixed, code))
            return applies(slot.at, fixed[code], order);
          return !!byCode
            .get(code)
            ?.slots.some((s) => applies(slot.at, s.at, order));
        },
      );
      if (!deps) continue;
      layers.set(slot, [...deps]);
      if (!common) common = new Set(deps);
      else for (const code of common) if (!deps.has(code)) common.delete(code);
    }
    if (!common) continue;
    earlier.set(v.code, common);
    for (const dep of common) {
      if (!child.has(dep)) child.set(dep, new Set());
      child.get(dep)!.add(v.code);
    }
  }
  // Reserve time for later links. Only a soft preference; a compulsory
  // class, term limit or a semester-specific rule still wins every tie.
  for (const v of variables) {
    const downstream = child.get(v.code);
    const next = new Set(
      [...(downstream ?? [])].flatMap((code) => [...(child.get(code) ?? [])]),
    );
    next.delete(v.code);
    const languageOnly =
      v.path === "degree/F8" &&
      [...(downstream ?? []), ...next].every(
        (c) => byCode.get(c)?.path === "degree/F8",
      );
    const margin =
      next.size && !languageOnly ? Math.min(2800, 1000 + 450 * next.size) : 0;
    v.slots = v.slots.map((s) => {
      const distance = s.heavy
        ? 0
        : relatedDistance(layers.get(s) ?? [], weight, (c) => [
            ...(earlier.get(c) ?? []),
          ]);
      return {
        ...s,
        ...(distance
          ? {
              effort: Math.max(s.effort, distance === 1 ? 1.25 : 0.85),
              demands: ["related" as const],
            }
          : {}),
        timingCost: (s.timingCost ?? 0) + margin * s.at,
      };
    });
  }
}

/** Label the chosen prerequisite evidence, even if several alternatives
 * originally remained feasible. Never count a dependency against a cap. */
export function selectedPathways(
  problem: PlacementProblem,
  selection: Selection,
  options: StudyOptions,
) {
  const prefs = studentPreferences(options);
  const weight = (c: string) => selection[c] ?? prefs.load(c);
  const parents = new Map<string, string[]>();
  for (const [code, s] of Object.entries(selection))
    if (s) parents.set(code, supportingCourses(s, selection, problem));
  const earlier = (code: string) => parents.get(code) ?? [];
  return (code: string) => {
    const slot = selection[code];
    const prerequisites = earlier(code);
    const demands = slot?.demands?.filter((d) => d !== "related") ?? [];
    if (
      options.degree &&
      !slot?.heavy &&
      relatedDistance(prerequisites, weight, earlier)
    )
      return { prerequisites, demands: ["related" as const] };
    return { prerequisites, demands };
  };
}
