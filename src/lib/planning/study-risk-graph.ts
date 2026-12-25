import {
  referenceCareer,
  type Campus,
  type TermOffering,
} from "./reference-model.ts";
import {
  createProblem,
  studyProblems,
  studySnapshot,
  type StudyInput,
  type StudyPlan,
} from "./reference-solver.ts";
import {
  fullRouteDomains,
  type RouteTiming,
} from "./reference-optimizer-domains.ts";
import type { Predicate, Slot } from "./reference-optimizer.ts";
import {
  assignmentKey,
  policyVersion,
  routeIdentity,
} from "./study-candidate.ts";
import { replayChoices } from "./study-replay.ts";
import { allowedCampuses, homeFor, exactHours } from "./study-campus.ts";
export type RiskWindow = {
  course: string;
  term: string;
  candidateTerms: string[];
  chain: string[];
  affected: string[];
  cycle?: boolean;
  conditionalChain?: boolean;
  group: string[];
  locations: Partial<Record<string, Campus[]>>;
  necessary: boolean;
};
const sorted = (codes: Iterable<string>) => [...new Set(codes)].sort();
type Parents = Map<string, number>;

// Keep only supports common to every OR arm / every candidate offering.
// Before adds one position. A by or concurrent edge can share a term.
// Group membership and exact temporal propagation belong to fullRouteDomains.
function common(arms: Parents[]): Parents {
  const kept = new Map(arms[0]);
  for (const arm of arms.slice(1))
    for (const [code, lag] of kept) {
      const next = arm.get(code);
      if (next === undefined) kept.delete(code);
      else kept.set(code, Math.min(lag, next));
    }
  return kept;
}
function required(predicate: Predicate): Parents {
  if (predicate.op === "course")
    return new Map([[predicate.code, Number(predicate.order === "before")]]);
  if (predicate.op === "any") return common(predicate.args.map(required));
  const parents: Parents = new Map();
  if (predicate.op === "all")
    for (const arg of predicate.args)
      for (const [code, lag] of required(arg))
        parents.set(code, Math.max(parents.get(code) ?? 0, lag));
  return parents;
}

function compile(input: StudyInput, preview: StudyPlan) {
  const w = preview.witness;
  if (
    !w ||
    w.version !== 1 ||
    w.policy !== policyVersion ||
    w.width < 1 ||
    w.width > 48 ||
    !Number.isInteger(w.width) ||
    w.publication !== input.catalog.publication ||
    w.assignment !== assignmentKey(preview.picks) ||
    preview.key !== studySnapshot(input)
  )
    return;
  const { profile, choices } = studyProblems(input, { width: w.width });
  const found = replayChoices(
    input,
    profile,
    choices,
    createProblem,
    w.route,
    preview.picks,
  ).find((c) => routeIdentity(c.route) === w.route);
  if (!found) return;
  const { domains, timing } = fullRouteDomains(found.problem);
  const constraints = new Map(
    found.problem.variables.map((v) => [v.code, v.slots]),
  );
  const routes = choices.map((c) => new Set(c.route.needs.map((n) => n.code)));
  return {
    profile,
    domains,
    timing: timing(profile.periods),
    constraints,
    routes,
  };
}
type Compiled = NonNullable<ReturnType<typeof compile>>;
// The optimizer coalesces equivalent campuses into one search slot. Recover
// only matching evidence from the same authorized and versioned catalog.
function sameEvidence(x: TermOffering, y: TermOffering) {
  return (
    x.title === y.title &&
    x.credits === y.credits &&
    JSON.stringify(x.tags) === JSON.stringify(y.tags) &&
    JSON.stringify(x.rules) === JSON.stringify(y.rules)
  );
}
function places(
  input: StudyInput,
  source: Compiled,
  code: string,
  slots: Slot[],
) {
  const { periods, index } = source.profile;
  const locations: RiskWindow["locations"] = {};
  for (const slot of slots) {
    const term = periods[slot.at],
      home = slot.campus ?? index.home(term);
    const evidence = index.at(code, slot.observedTerm, home);
    const campuses = new Set([...(locations[term] ?? []), home]);
    if (evidence && !input.experiment)
      for (const alternate of index.candidates(code, term)) {
        if (
          (input.options.degree ||
            !input.tree.program.campuses.length ||
            input.tree.program.campuses.includes(alternate.campus)) &&
          sameEvidence(evidence, alternate)
        )
          campuses.add(alternate.campus);
      }
    locations[term] = sorted(campuses) as Campus[];
  }
  return locations;
}

// Lightweight previews may predate route witnesses. Use explicit catalog
// rows inside the given horizon, never fill the span between the endpoints.
function listed(input: StudyInput, preview: StudyPlan, periods: string[]) {
  const map = new Map<string, RiskWindow["locations"]>();
  const catalog = input.catalog;
  if (!catalog) return map;
  const career = input.tree?.program && referenceCareer(input.tree.program);
  const wanted = new Set(preview.picks.map((p) => p.code));
  for (const batch of [catalog, ...(input.catalogs ?? [])]) {
    if (
      batch.publication !== catalog.publication ||
      batch.versionId !== catalog.versionId ||
      batch.programId !== catalog.programId ||
      batch.edition !== catalog.edition ||
      batch.status !== "published"
    )
      continue;
    for (const row of batch.offerings) {
      if (
        !wanted.has(row.code) ||
        row.campus !== batch.campus ||
        !periods.includes(row.term) ||
        !row.verifiedRules ||
        exactHours(row) === null ||
        (career && row.career !== career)
      )
        continue;
      if (
        input.options &&
        !allowedCampuses(
          homeFor(input, row.term),
          row.term,
          input.options,
        ).includes(row.campus)
      )
        continue;
      const locations = map.get(row.code) ?? {};
      locations[row.term] = sorted([
        ...(locations[row.term] ?? []),
        row.campus,
      ]) as Campus[];
      map.set(row.code, locations);
    }
  }
  return map;
}

function prerequisites(
  source: Compiled | undefined,
  preview: StudyPlan,
  timing: Map<string, RouteTiming>,
  codes: string[],
) {
  const graph = new Map(codes.map((code) => [code, new Map<string, number>()]));
  for (const [code, parents] of graph) {
    const slots = source?.domains.get(code);
    if (slots) {
      const domain = slots.length
        ? slots
        : (source!.constraints.get(code) ?? []);
      for (const [parent, lag] of common(
        domain.map((s) => required({ op: "all", args: s.depends })),
      ))
        if (graph.has(parent)) parents.set(parent, lag);
      for (const child of domain[0]?.beforeCreditOf ?? [])
        if (domain.every((s) => s.beforeCreditOf?.includes(child)))
          graph.get(child)?.set(code, 1);
    } else {
      for (const parent of preview.picks.find((p) => p.code === code)
        ?.prerequisites ?? []) {
        if (
          graph.has(parent) &&
          (!timing.has(parent) || timing.get(parent)?.unlocks.includes(code))
        )
          parents.set(parent, 0);
      }
    }
    const group = timing.get(code);
    if (!group?.strictCycle)
      for (const other of group?.sameTerm ?? [])
        if (other !== code && graph.has(other)) parents.set(other, 0);
  }
  return graph;
}

// A path used by the preview may rely on an OR arm even though other
// curricula could use a different one. Keep alternatives already met by
// the current schedule and prior credit. Never treat permission as credit.
function activeBranch(
  p: Predicate,
  taken: Map<string, number>,
  at: number,
): Predicate | undefined {
  if (p.op === "review") return p;
  if (p.op === "false") return;
  if (p.op === "course") {
    const when = taken.get(p.code);
    if (
      when !== undefined &&
      (p.order === "before"
        ? when < at
        : p.order === "by"
          ? when <= at
          : when === at)
    )
      return p;
    return;
  }
  const args = p.args
    .map((arg) => activeBranch(arg, taken, at))
    .filter((arg) => arg !== undefined);
  if (p.op === "all")
    return args.length === p.args.length ? { ...p, args } : undefined;
  const choices = args.filter((x) => x.op !== "review");
  if (choices.length) return { ...p, args: choices };
  return args[0];
}

// These additional edges affect explanations and ranking only. They
// never narrow the mandatory temporal domains or establish a delay.
function branchLinks(
  source: Compiled,
  preview: StudyPlan,
  graph: Map<string, Parents>,
) {
  const chosen = new Map(preview.picks.map((p) => [p.code, p]));
  const { periods, fixed } = source.profile;
  const taken = new Map(Object.entries(fixed));
  for (const p of chosen.values()) taken.set(p.code, periods.indexOf(p.term));
  const conditional = new Map<string, Set<string>>();
  for (const p of chosen.values()) {
    const parents = graph.get(p.code)!;
    const slot = source.constraints
      .get(p.code)
      ?.find(
        (s) =>
          s.at === taken.get(p.code) && (!p.campus || s.campus === p.campus),
      );
    if (!slot) continue;
    for (const predicate of slot.depends) {
      const arm = activeBranch(predicate, taken, slot.at);
      if (!arm) continue;
      const fixedParents = required(predicate);
      for (const [code, lag] of required(arm)) {
        if (
          parents.has(code) ||
          fixedParents.has(code) ||
          !chosen.has(code) ||
          !p.prerequisites.includes(code)
        )
          continue;
        parents.set(code, lag);
        const links = conditional.get(code) ?? new Set<string>();
        links.add(p.code);
        conditional.set(code, links);
      }
    }
  }
  return conditional;
}

function criticalPath(
  graph: Map<string, Parents>,
  at: (code: string) => number,
  goal: number,
) {
  const critical = new Set([...graph.keys()].filter((c) => at(c) === goal));
  for (const code of critical) {
    const parents = graph.get(code)!;
    const bound = Math.max(...[...parents].map(([p, lag]) => at(p) + lag));
    for (const [p, lag] of parents) if (at(p) + lag === bound) critical.add(p);
  }
  return critical;
}

// Breadth-first paths give a shortest explanation even when several
// branches rejoin. The affected set includes the other reachable courses.
function influence(
  code: string,
  next: Map<string, string[]>,
  cycle: boolean,
  at: (code: string) => number,
  necessary: Set<string>,
) {
  const paths = new Map([[code, [code]]]);
  let loop: string[] | undefined;
  for (const [current, path] of paths)
    for (const child of next.get(current) ?? []) {
      if (child === code && cycle && !loop) loop = [...path, code];
      if (!paths.has(child)) paths.set(child, [...path, child]);
    }
  const affected = [...paths.keys()].slice(1).sort();
  const targets = affected.filter((c) => necessary.has(c));
  const last = Math.max(...targets.map(at));
  const goal = targets
    .filter((c) => at(c) === last)
    .sort((a, b) => paths.get(a)!.length - paths.get(b)!.length)[0];
  return { chain: loop ?? paths.get(goal ?? affected[0] ?? code)!, affected };
}
export function rankRiskWindows(
  input: StudyInput,
  preview: StudyPlan,
): RiskWindow[] {
  const source = compile(input, preview);
  if (preview.witness && !source) return [];
  const timing = new Map(
    (source?.timing ?? preview.timing ?? []).map((t) => [t.code, t]),
  );
  const selected = new Map(preview.picks.map((p) => [p.code, p]));
  const codes = sorted([
    ...selected.keys(),
    ...[...timing.values()].filter((t) => t.strictCycle).map((t) => t.code),
  ]);
  if (!codes.length) return [];
  const periods =
    source?.profile.periods ??
    (preview.terms?.length
      ? preview.terms.map((t) => t.term)
      : sorted([
          ...(input.catalog?.terms ?? []),
          ...preview.picks.map((p) => p.term),
        ]));
  const at = (c: string) => periods.indexOf(selected.get(c)?.term ?? "");
  const fallback = source ? null : listed(input, preview, periods);
  const graph = prerequisites(source, preview, timing, codes);
  const conditional = source ? branchLinks(source, preview, graph) : undefined;
  const next = new Map(codes.map((code) => [code, [] as string[]]));
  for (const [course, deps] of graph)
    for (const parent of deps.keys()) next.get(parent)!.push(course);
  const necessary = new Set(
    codes.filter(
      (c) =>
        !selected.get(c)?.path?.startsWith("degree/elective/") &&
        (!source || source.routes.every((r) => r.has(c))),
    ),
  );
  const goal = input.options?.degree?.graduation ?? periods.at(-1);
  const critical = criticalPath(graph, at, periods.indexOf(goal ?? ""));
  const ranked = codes.map((course) => {
    const pick = selected.get(course),
      t = timing.get(course);
    const slots = source?.domains.get(course) ?? [];
    const cycle = !!t?.strictCycle;
    const group = t?.sameTerm?.length ? sorted(t.sameTerm) : [course];
    const locations = source
      ? places(input, source, course, slots)
      : (fallback?.get(course) ?? {});
    if (
      !source &&
      pick &&
      !timing.has(course) &&
      !Object.keys(locations).length &&
      pick.campus
    )
      locations[pick.term] = [pick.campus];
    const candidateTerms = periods.filter(
      (term) =>
        !!locations[term]?.length &&
        !cycle &&
        (!t ||
          (!!t.offerings &&
            (!t.earliest || t.earliest <= term) &&
            (!t.latest || term <= t.latest))),
    );
    const { chain, affected } = influence(course, next, cycle, at, necessary);
    const row: RiskWindow = {
      course,
      term: pick?.term ?? "",
      group,
      ...(cycle && { cycle }),
      ...(chain.some(
        (code, i) => i > 0 && conditional?.get(chain[i - 1])?.has(code),
      ) && { conditionalChain: true }),
      candidateTerms,
      locations: Object.fromEntries(
        candidateTerms.map((term) => [term, locations[term]]),
      ),
      chain,
      affected,
      necessary: necessary.has(course),
    };
    const observed =
      source?.constraints
        .get(course)
        ?.filter((s) => !s.projected)
        .map((s) => s.observedTerm) ?? candidateTerms;
    const seasonal =
      observed.length > 0 &&
      new Set(observed.map((t) => t.slice(-1))).size === 1 &&
      new Set(periods.map((t) => t.slice(-1))).size > 1;
    const rank = [
      -Number(row.necessary && candidateTerms.length <= 1),
      -Number(critical.has(course)),
      -Number(seasonal),
      -affected.filter((c) => necessary.has(c)).length,
      -Number(!!preview.sequence?.conflicts.includes(course)),
      -Number(
        !!pick &&
          (pick.conditional || pick.credits === null || !!pick.review?.length),
      ),
      periods.indexOf(candidateTerms.at(-1) ?? "") - at(course),
    ];
    return { row, rank };
  });
  return ranked
    .sort((a, b) => {
      for (let i = 0; i < a.rank.length; i++)
        if (a.rank[i] !== b.rank[i]) return a.rank[i] - b.rank[i];
      return 0;
    })
    .map(({ row }) => row);
}
