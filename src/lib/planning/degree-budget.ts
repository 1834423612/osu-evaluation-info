import { degreeCreditKey } from "./degree-overlap.ts";
import { upperDivision } from "./degree-college.ts";
import { studyDegreeTarget } from "./degree-targets.ts";
import type { StudyInput, prepareStudy } from "./reference-profile.ts";
import type { Route } from "./reference-needs.ts";
import type { Proposal } from "./reference-solver.ts";
import { units, scale } from "./reference-optimizer.ts";
import { regionalCompletion } from "./regional-programs.ts";
import { degreePolicy } from "./degree-policy.ts";
import { refCodeParts } from "./reference-model.ts";
import { exactHours, type campusIndex } from "./study-campus.ts";
import { studyRelevance } from "./study-relevance.ts";
import { studentPreferences } from "./study-preferences.ts";

type Profile = ReturnType<typeof prepareStudy>;
type Index = ReturnType<typeof campusIndex>;
export type Budget = {
  goal: number;
  earned: number;
  carry: number;
  placed: number;
  projected: number;
  remaining: number;
  beyondCapacity: number;
  breadth: number;
  upperPlanned: number;
  paused?:
    "not-listed" | "columbus-required" | "unknown-major" | "regional-gaps";
};

function target(input: StudyInput) {
  const d = input.options.degree;
  if (!d || !degreePolicy(input.tree.program, d).bachelor) return 0;
  const n =
    d.target ?? studyDegreeTarget(input.tree, d, input.options.honors).hours;
  if (!Number.isFinite(n) || n < 0 || n > 300) throw Error("invalid_limits");
  return units(n);
}

function baseline(input: StudyInput, p: Profile) {
  const goal = target(input);
  const earn = units(p.priorCredits);
  const carry = p.carry;
  const placed = p.scheduledCredits;
  const room = p.base.reduce(
    (n, b) =>
      n +
      (b.blocked
        ? 0
        : Math.max(
            0,
            units(input.options.limit) - b.amount - (b.reserve ?? 0),
          )),
    0,
  );
  return { goal, earn, carry, placed, room };
}

export const isBreadth = (path: string) => path.startsWith("degree/elective/");
export const breadthLimit = { courses: 20, amount: units(54) } as const;

function reservedBreadth(input: StudyInput, profile: Profile) {
  const codes = new Set(
    input.plan.semesters.flatMap((s) =>
      s.courses
        .filter(
          (c) =>
            c.status === "planned" && c.studySuggestion?.kind === "elective",
        )
        .map((c) => c.subject + " " + c.number),
    ),
  );
  const held = profile.reservations.filter((r) => codes.has(r.code));
  return {
    courses: held.length,
    amount: held.reduce((sum, r) => sum + units(r.hours), 0),
  };
}

const upper = (code: string) =>
  / [345]\d{3}/.test(code) && code !== "GENED 4001";
function pauseBreadth(
  input: StudyInput,
  p: Profile,
  route: Route,
): Budget["paused"] {
  const last = p.index.home(p.periods.at(-1)!);
  const { state } = regionalCompletion(input.tree.program, last);
  if (state === "not-listed" || state === "columbus-required") return state;
  if (last !== "COL") {
    // A degree may be taught here even when a required sequence has no
    // local offering in this catalog. Do not fill its empty seats with
    // dozens of unrelated credits or imply the student can finish here.
    if (
      route.gaps.some(
        (g) =>
          g.path.startsWith("0") &&
          ["unavailable", "duplicate", "campus", "limit"].includes(g.kind),
      )
    )
      return "regional-gaps";
  }
  if (
    route.gaps.some((g) => g.path.startsWith("0")) &&
    !route.needs.some((n) => n.path.startsWith("0"))
  )
    return "unknown-major";
}

export function creditBudget(
  input: StudyInput,
  p: Profile,
  picks: Proposal[],
  route?: Route,
): Budget | undefined {
  const { goal, earn, carry, placed, room } = baseline(input, p);
  if (!goal) return;
  const amount = (pick: Proposal) =>
    units(pick.credits ?? pick.estimatedHours ?? 0);
  const sum = (items: Proposal[]) =>
    items.reduce((n, pick) => n + amount(pick), 0);
  const keys = new Set(p.budgeted);
  const fresh = picks.filter((pick) => {
    const key = degreeCreditKey(pick.code);
    if (keys.has(key)) return false;
    keys.add(key);
    return true;
  });
  const projected = earn + carry + placed + sum(fresh);
  const held = p.base.reduce(
    (n, b) => n + (b.blocked ? 0 : (b.reserve ?? 0)),
    0,
  );

  return {
    goal: goal / scale,
    earned: earn / scale,
    carry: carry / scale,
    placed: placed / scale,
    ...(route && { paused: pauseBreadth(input, p, route) }),
    projected: projected / scale,
    remaining: Math.max(0, goal - projected) / scale,
    beyondCapacity:
      Math.max(0, goal - earn - carry - placed - room - held) / scale,
    breadth: sum(fresh.filter((pick) => isBreadth(pick.path))) / scale,
    upperPlanned: sum(fresh.filter((pick) => upper(pick.code))) / scale,
  };
}

const subject = (c: string) => c.slice(0, c.lastIndexOf(" "));
const excluded =
  /\b(?:internship|experience abroad|exchange|study abroad|individual studies|independent|special topics|group studies|research experience|clinical|thesis|workshop|field work|field placement|service learning|research project|practicum|studio|laboratory|dissertation|capstone|seminar|honors|advanced|intermediate|survey course|rotations?|tutoring|forum|audition|portfolio|student teaching|undergraduate research|directed studies)\b/i;
const popularFields = new Set(
  "COMM ECON SOCIOL HISTORY PHILOS PSYCH ENVENG ENR GEOG INTSTDS POLITSC PUBAFRS ART EDUCST ANTHROP HDFS ENGLISH LINGUIS ASTRON MUSIC".split(
    " ",
  ),
);
const connections = [
  [
    "MATH STAT CSE ENGR ECE ISE ECON BUSOBA ACCTMIS",
    "PHILOS COMM GEOG PUBAFRS ECON LINGUIS",
  ],
  [
    "ANIMSCI BIOLOGY CHEM EEOB ENR HTHRHSC NURSING",
    "ENR GEOG PSYCH ANTHROP SOCIOL HDFS",
  ],
  [
    "HISTORY ENGLISH INTSTDS POLITSC PHILOS WGSST SOCIOL",
    "POLITSC PHILOS INTSTDS HISTORY PUBAFRS LINGUIS",
  ],
  [
    "BUSFIN BUSML BUSMHR ACCTMIS BUSOBA ECON KNSISM",
    "COMM BUSMHR PSYCH ECON PUBAFRS INTSTDS",
  ],
  [
    "EDUCST HDFS PSYCH SOCWORK NRO NEUROSC",
    "PSYCH HDFS SOCIOL PHILOS COMM PUBAFRS",
  ],
];

/** Optional breadth suggestions need clean, independent catalog identities.
 * They never become a major allocation or grant a GE requirement. */
export function breadthCandidates(
  input: StudyInput,
  index: Index,
  major: Set<string>,
  affinity = studyRelevance(input.tree.program, input.options.degree),
) {
  const result = new Map<
    string,
    { rank: number; hours: number; department: string }
  >();
  if (!input.options.degree?.complete || !target(input)) return result;
  const preferences = studentPreferences(input.options);
  const goal = input.options.degree;
  const advanced =
    studyDegreeTarget(input.tree, goal, input.options.honors).upperDivision ===
    39;
  const excludedCodes = new Set(
    input.tree.nodes.flatMap((n) => [...n.excluded, ...n.unresolved]),
  );
  const related = new Set<string>(),
    fields = new Map<string, number>();
  for (const c of major)
    fields.set(subject(c), (fields.get(subject(c)) ?? 0) + 1);
  const main = new Set(
    [...fields]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([s]) => s),
  );
  for (const [focus, breadth] of connections)
    if (focus.split(" ").some((s) => main.has(s)))
      for (const v of breadth.split(" ")) related.add(v);
  for (const [code, terms] of index.offerings) {
    const parsed = refCodeParts(code);
    if (
      !parsed ||
      major.has(code) ||
      excludedCodes.has(code) ||
      !/^(?:1[2-9]|[23]\d|4[0-7])\d{2}(?:\.0[12])?$/.test(parsed.number)
    )
      continue;
    const department = parsed.subject;
    if (
      !affinity.interest(code) &&
      !related.has(department) &&
      !popularFields.has(department) &&
      !main.has(department)
    )
      continue;
    const rows = [...terms.values()].filter((row) => row !== null);
    if (!rows.length || rows.length !== terms.size) continue;
    const hours = exactHours(rows[0]);
    if (
      !hours ||
      hours < 2 ||
      hours > 4 ||
      rows.some(
        (r) =>
          !r.verifiedRules ||
          r.rules.length ||
          exactHours(r) !== hours ||
          r.tags?.some((t) => /^(?:S\d|F8)$/.test(t)) ||
          excluded.test(r.title),
      )
    )
      continue;
    const weights = preferences.load(code, rows[0]);
    const signals =
      Number(affinity.interest(code) && !weights.heavy) * 22 +
      Number(!!affinity.topic(rows[0].title)) * 6 +
      Number(related.has(department)) * 6 +
      Number(main.has(department)) * 3 +
      (advanced
        ? Number(
            upperDivision(input.tree.program, goal.entry, code) === "likely",
          ) * 6
        : Number(upper(code)) * 3) +
      Number(
        rows.some((r) =>
          /literacy|leadership|ethical|ethics|professional|data|technology|communication|global|decision/i.test(
            r.title,
          ),
        ),
      ) *
        2;
    result.set(code, {
      rank: preferences.choicePenalty(weights) - signals,
      hours,
      department,
    });
  }
  return result;
}

export function withBreadth(
  input: StudyInput,
  p: Profile,
  routes: Route[],
): Route[] {
  if (!input.options.degree?.complete || !p.breadth.size) return routes;
  const { goal, earn, carry, placed, room } = baseline(input, p);
  const already = reservedBreadth(input, p);
  const available = [...p.breadth].filter(
    ([code]) => p.reachable.get(code)?.length,
  );
  return routes.map((route) => {
    if (pauseBreadth(input, p, route)) return route;
    const required = new Set(route.needs.map((n) => n.code));
    const used = new Set([...Object.keys(p.fixed), ...required]);
    const repeats = new Set(
      [...used].map((c) => degreeCreditKey(c).replace(/\.\d{1,2}$/, "")),
    );
    const conflicts = new Set(
      [...required].flatMap((code) =>
        (p.slots.get(code) ?? []).flatMap((s) => s.excludes),
      ),
    );
    // A currently impossible prerequisite or closed campus does not make
    // a required seat optional. Reserve its known load without counting it
    // toward a term or reporting credits as earned or even projected.
    const reserves = new Map(
      route.needs.map((n) => [
        n.code,
        n.amount ?? units(p.estimates.get(n.code)?.hours ?? 0),
      ]),
    );
    for (const gap of route.gaps) {
      const node = p.projection.tree.nodes.find((n) => n.path === gap.path);
      if (
        !node ||
        node.check ||
        node.options.length !== 1 ||
        (gap.kind !== "unavailable" && gap.kind !== "duplicate")
      )
        continue;
      const [code] = node.options;
      if (reserves.has(code)) continue;
      const amounts = new Set(
        [...(p.index.offerings.get(code)?.values() ?? [])].map(exactHours),
      );
      if (amounts.size === 1 && !amounts.has(null))
        reserves.set(code, units([...amounts][0]!));
    }
    const total = [...reserves].reduce(
      (sum, [code, hours]) => sum + (Object.hasOwn(p.fixed, code) ? 0 : hours),
      0,
    );
    // A seminar with a compulsory practicum needs room for the field
    // placement. Its assumed hours must never be supplied by extra electives.
    const held = p.base.reduce((sum, b) => sum + (b.reserve ?? 0), 0);
    const planned = [...required].reduce((sum, code) => {
      if (Object.hasOwn(p.fixed, code)) return sum;
      const slots = p.slots.get(code) ?? [];
      return (
        sum +
        (slots.length && slots.every((s) => s.practicum)
          ? units(slots[0].practicum!.hours)
          : 0)
      );
    }, 0);
    let need = goal - earn - carry - placed - total - planned - held,
      space = room - total - planned;
    if (need <= 0 || space <= 0) return route;
    const counts = new Map<string, number>();
    for (const code of used)
      counts.set(subject(code), (counts.get(subject(code)) ?? 0) + 1);
    const extra: Route["needs"] = [];
    // Do not use an empty or unrelated major to fabricate an entire degree.
    const cap = breadthLimit.amount - already.amount;
    let supplied = 0;
    while (
      need > 0 &&
      space > 0 &&
      supplied < cap &&
      extra.length + already.courses < breadthLimit.courses
    ) {
      let best = "",
        value = Infinity;
      for (const [code, { rank, hours, department }] of available) {
        const size = units(hours);
        if (
          repeats.has(degreeCreditKey(code).replace(/\.\d{1,2}$/, "")) ||
          conflicts.has(code) ||
          size > space ||
          supplied + size > cap
        )
          continue;
        const slots = p.reachable.get(code)!;
        const score =
          rank +
          (counts.get(department) ?? 0) * 16 -
          Math.min(6, slots.length) * 0.65 +
          Number(slots.every((slot) => slot.projected)) * 2 +
          Math.abs(hours - 3) * 4 +
          (need <= units(5) ? (Math.abs(need - size) / scale) * 15 : 0);
        if (score < value || (score === value && code < best)) {
          best = code;
          value = score;
        }
      }
      if (!best) break;
      const { hours, department } = p.breadth.get(best)!;
      const size = units(hours);
      extra.push({
        code: best,
        path: "degree/elective/" + String(extra.length + 1),
      });
      counts.set(department, (counts.get(department) ?? 0) + 1);
      repeats.add(degreeCreditKey(best).replace(/\.\d{1,2}$/, ""));
      supplied += size;
      need -= size;
      space -= size;
    }
    return { ...route, needs: [...route.needs, ...extra] };
  });
}
