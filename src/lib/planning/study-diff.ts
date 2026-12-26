import type { StudyPlan, StudyInput, Proposal } from "./reference-solver.ts";
import type { Campus } from "./reference-model.ts";
import { academicCampus } from "./schedule.ts";
import { academicRows } from "./academic-evidence.ts";

type Change<T> = { code: string; from: T; to: T };
export type StudyDiff = {
  added: Proposal[];
  removed: Proposal[];
  moved: Change<string>[];
  campusChanged: Change<Campus>[];
  assumptionChanged: string[];
  riskChanged: string[] | null;
  termLoadDelta: { term: string; delta: number | null }[];
  newUnverified: string[];
  workdayDelta: number | null;
  unchangedLocks: number;
};
type Occurrence = Proposal & { instanceId?: string; occurrenceId?: string };
type Measured = StudyPlan & { workdays?: number | null };
const ordered = (x: Iterable<string>) => [...new Set(x)].sort();
const unknown = (p: Proposal) =>
  p.credits === null || p.conditional || p.review.length > 0;
const id = (p: Occurrence) => p.instanceId ?? p.occurrenceId;
function canonical(x: unknown): string {
  if (x === undefined) return "undefined";
  if (Array.isArray(x)) return JSON.stringify(x.map(canonical).sort());
  if (x && typeof x === "object")
    return JSON.stringify(
      Object.entries(x)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, canonical(v)]),
    );
  return JSON.stringify(x);
}
function settings(a: StudyInput, b: StudyInput) {
  const keys = ordered([...Object.keys(a.options), ...Object.keys(b.options)]);
  const changed = keys.filter(
    (k) =>
      canonical(a.options[k as keyof StudyInput["options"]]) !==
      canonical(b.options[k as keyof StudyInput["options"]]),
  );
  if (a.catalog.campus !== b.catalog.campus) changed.push("campus");
  if (a.catalog.publication !== b.catalog.publication)
    changed.push("publication");
  if (a.history?.version !== b.history?.version) changed.push("history");
  if (
    a.tree.version.id !== b.tree.version.id ||
    a.tree.program.id !== b.tree.program.id
  )
    changed.push("program");
  if (canonical(a.sequence) !== canonical(b.sequence)) changed.push("sequence");
  return changed;
}
// Private record identifiers are used for matching only, never projected.
function locked(input: StudyInput) {
  const rows = academicRows(input.plan, undefined, "workload");
  return rows.map(({ course: c, term, semester }) =>
    JSON.stringify([
      "existing",
      c.id ?? null,
      c.subject,
      c.number,
      c.status,
      term,
      academicCampus(input.plan, c, term, semester),
      c.credits,
    ]),
  );
}
function retained(a: StudyInput, b: StudyInput) {
  const old = locked(a),
    active = locked(b);
  for (const edit of a.options.adjustments ?? []) old.push(canonical(edit));
  for (const edit of b.options.adjustments ?? []) active.push(canonical(edit));
  let n = 0;
  for (const key of old) {
    const i = active.indexOf(key);
    if (i >= 0) {
      active.splice(i, 1);
      n++;
    }
  }
  return n;
}
function changedRisks(a: StudyPlan, b: StudyPlan) {
  if (!a.risks || !b.risks) return null;
  const signature = (p: StudyPlan, code: string) =>
    canonical(
      p
        .risks!.filter((r) => r.course === code)
        .map((r) => ({
          event: r.event,
          term: r.term,
          destinationTerm: r.destinationTerm,
          outcome: r.outcome,
          delay: r.provenDelayTerms,
          latest: r.latestWitness,
          candidate: r.latestCandidate,
          end: r.lastTerm,
          conditional: r.conditionalChain,
          chain: JSON.stringify(r.chain),
          affected: r.affected,
          validated: r.validatedTerms,
          unexplored: r.unexploredTerms,
          excluded: r.ruledOutTerms,
          candidates: r.candidateTerms,
          reason: r.reason,
        })),
    );
  return ordered([...a.risks, ...b.risks].map((r) => r.course)).filter(
    (code) => signature(a, code) !== signature(b, code),
  );
}
function loads(p: StudyPlan) {
  return new Map(
    p.terms.map((t) => [
      t.term,
      t.blocked ||
      !Number.isFinite(t.load) ||
      p.picks.some(
        (c) =>
          c.term === t.term && c.credits === null && c.estimatedHours == null,
      )
        ? null
        : t.load + (t.reservedHours ?? 0),
    ]),
  );
}
function proposal(row: Occurrence): Proposal {
  const copy = { ...row };
  delete copy.instanceId;
  delete copy.occurrenceId;
  return copy;
}
// Match exact occurrences before anonymous repeats. Within a requirement,
// prefer a stationary course, then a move, over a delete/insert pair.
export function diffPlans(
  base: Measured,
  next: Measured,
  baseInput?: StudyInput,
  nextInput?: StudyInput,
): StudyDiff {
  const a = loads(base),
    b = loads(next);
  const termLoadDelta = ordered([...a.keys(), ...b.keys()]).map((term) => {
    const old = a.get(term),
      now = b.get(term);
    return {
      term,
      delta:
        old == null || now == null ? null : Math.round((now - old) * 1e6) / 1e6,
    };
  });
  const left = new Set(base.picks),
    right = new Set(next.picks);
  const moved: Change<string>[] = [],
    campusChanged: Change<Campus>[] = [],
    pending: string[] = [];
  const pairs = base.picks.flatMap((p) =>
    next.picks
      .filter((q) => p.code === q.code && (!id(p) || !id(q) || id(p) === id(q)))
      .map((q) => ({
        p,
        q,
        score:
          8 * Number(!id(p) || !id(q)) +
          4 * Number(p.path !== q.path) +
          2 * Number(p.term !== q.term) +
          Number(p.campus !== q.campus),
      })),
  );
  for (const { p, q } of pairs.sort((x, y) => x.score - y.score)) {
    if (!left.has(p) || !right.has(q)) continue;
    left.delete(p);
    right.delete(q);
    if (p.term !== q.term)
      moved.push({ code: p.code, from: p.term, to: q.term });
    if (p.campus && q.campus && p.campus !== q.campus)
      campusChanged.push({ code: p.code, from: p.campus, to: q.campus });
    if (!unknown(p) && unknown(q)) pending.push(q.code);
  }
  for (const q of right) if (unknown(q)) pending.push(q.code);
  return {
    added: [...right].map(proposal),
    removed: [...left].map(proposal),
    moved,
    campusChanged,
    newUnverified: ordered(pending),
    assumptionChanged:
      baseInput && nextInput ? settings(baseInput, nextInput) : [],
    riskChanged: changedRisks(base, next),
    termLoadDelta,
    workdayDelta:
      base.workdays == null || next.workdays == null
        ? null
        : next.workdays - base.workdays,
    unchangedLocks: baseInput && nextInput ? retained(baseInput, nextInput) : 0,
  };
}
