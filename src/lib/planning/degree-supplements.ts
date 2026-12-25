import {
  academicFacts,
  evaluateDegree,
  foundations,
  themes,
  suggestedFact,
  validLab,
  type CourseFact,
} from "./degree-check.ts";
import type { StudyInput, prepareStudy } from "./reference-profile.ts";
import type { Route } from "./reference-needs.ts";
import {
  individualConsent,
  restrictedToAnotherProgram,
  specialExperience,
} from "./degree-fit.ts";
import { degreePolicy } from "./degree-policy.ts";
import { degreeCreditKey, majorAssignments } from "./degree-overlap.ts";
import { scale, type Slot } from "./reference-optimizer.ts";
import { exactHours, type campusIndex } from "./study-campus.ts";

type Profile = ReturnType<typeof prepareStudy>;
const keyOf = (c: CourseFact) => c.code.split(" ")[0];

// Exclusions can be printed on either listing and vary with the term.
// Every retained course must have at least one *same* reachable slot
// compatible with all selections, including a two-course theme bundle.
function supplementEligibility(
  profile: Profile,
  route: Route,
  facts: CourseFact[],
) {
  const held = new Set([
    ...Object.keys(profile.fixed),
    ...route.needs.map((n) => n.code),
    ...facts.map((f) => f.code),
  ]);
  const credits = new Set([...held].map(degreeCreditKey));
  const blocked = new Set(profile.locked.flatMap((item) => item.slot.excludes));
  const varying: Slot[][] = [];
  function reserve(code: string, amount?: number) {
    held.add(code);
    credits.add(degreeCreditKey(code));
    const slots = profile.reachable
      .get(code)
      ?.filter(
        (s) =>
          (amount === undefined || s.amount === amount) &&
          !s.excludes.some((c) => held.has(c)),
      );
    if (!slots?.length || slots.some((s) => !s.excludes.length)) return;
    // Most offerings use the same rule each term. Test those in constant time.
    const exclusions = slots[0].excludes;
    if (slots.every((s) => exclusions.every((c) => s.excludes.includes(c)))) {
      for (const c of exclusions) blocked.add(c);
    } else varying.push(slots);
  }
  for (const { code, amount } of route.needs) reserve(code, amount);
  function canAdd(code: string, other?: string) {
    if (
      credits.has(degreeCreditKey(code)) ||
      blocked.has(code) ||
      (other &&
        (degreeCreditKey(code) === degreeCreditKey(other) ||
          credits.has(degreeCreditKey(other)) ||
          blocked.has(other)))
    )
      return false;
    const valid = (slot: Slot) =>
      !slot.excludes.some((c) => held.has(c) || c === code || c === other);
    return (
      profile.reachable.get(code)?.some(valid) &&
      (!other || profile.reachable.get(other)?.some(valid)) &&
      varying.every((slots) => slots.some(valid))
    );
  }
  return { reserve, canAdd };
}

/** Compile only positively tagged undergraduate course identities. A workload
 * lookup must never let an unrelated course enter a major requirement. */
export function degreeOptions(
  input: StudyInput,
  index: ReturnType<typeof campusIndex>,
) {
  const goal = input.options.degree;
  const result = new Set<string>();
  if (!goal) return result;
  const policy = degreePolicy(input.tree.program, goal);
  if (!policy.bachelor) return result;
  for (const [code, batch] of index.offerings) {
    if (
      [...batch.values()].some(
        (row) =>
          row?.verifiedRules &&
          row.tags?.some(
            (t) =>
              (policy.civic && !goal.civicExempt && t === "CIV") ||
              (policy.newGE &&
                (foundations.includes(t) ||
                  themes.includes(t) ||
                  t === "T1" ||
                  (t === "S1" &&
                    code ===
                      (goal.connection ? "GENED 2601.01" : "GENED 1201")) ||
                  (policy.language &&
                    t === "F8" &&
                    !!goal.language &&
                    code.startsWith(goal.language + " ")) ||
                  (t === "S2" &&
                    !policy.embedded &&
                    code === policy.reflection))),
          ),
      )
    )
      result.add(code);
  }
  return result;
}

export function degreeRoutes(
  input: StudyInput,
  profile: Profile,
  routes: Route[],
): Route[] {
  const goal = input.options.degree;
  if (!goal) return routes;
  const policy = degreePolicy(input.tree.program, goal);
  if (!policy.bachelor) return routes;
  const existing = academicFacts(input, profile.index);
  const chosen = new Map(
    (input.options.adjustments ?? []).flatMap((e) =>
      e.kind === "pool" && e.path.startsWith("degree/")
        ? [[e.path.slice(7), new Set(e.codes)] as const]
        : [],
    ),
  );
  const assignments = majorAssignments(input.tree, input.plan);
  const avoid = new Set(
    profile.projection.tree.nodes.flatMap((n) =>
      n.options.map(degreeCreditKey),
    ),
  );
  const available = new Map<string, CourseFact>();
  const costs = new Map<string, number>();
  for (const [code, slots] of profile.reachable) {
    if (!slots.length) continue;
    // Use common attributes only. If they differ across terms, never project
    // one publication's GE eligibility onto an ineligible offering.
    const rows = slots.map((s) =>
      profile.index.at(code, s.observedTerm, s.campus!),
    );
    const hours = exactHours(rows[0]);
    if (
      hours === null ||
      hours <= 0 ||
      rows.some((r) => exactHours(r) !== hours)
    )
      continue;
    const tags =
      rows[0]?.tags?.filter((t) => rows.every((r) => r?.tags?.includes(t))) ??
      [];
    if (!tags.length) continue;
    // Reject a restricted automatic suggestion even if it matches an interest.
    if (
      rows.some(
        (r) =>
          !r ||
          restrictedToAnotherProgram(r, input.tree.program) ||
          individualConsent(r) ||
          specialExperience(r),
      )
    )
      continue;
    available.set(code, suggestedFact(code, hours, tags));
    const min = Math.min(
      ...slots.map(
        (s) =>
          50 * s.heavy -
          (s.discount ?? 0) +
          s.effort +
          10 * s.review.length +
          4 * s.depends.length +
          3 * Number(s.projected) +
          3 * Number(s.campus !== profile.index.home(profile.periods[s.at])),
      ),
    );
    costs.set(
      code,
      min +
        hours -
        (slots.some((s) => s.heavy || s.review.length)
          ? 0
          : profile.affinity.score(code, rows[0]?.title ?? "")) +
        Number(/H$/.test(code)) * 10 +
        Number(/ [456789]\d{3}/.test(code)) * 3 -
        Math.min(6, slots.length) * 0.5,
    );
  }
  const cost = (c: CourseFact) => costs.get(c.code) ?? 0;
  const candidates = [...available.values()]
    .filter((f) => !avoid.has(degreeCreditKey(f.code)))
    .sort((a, b) => cost(a) - cost(b) || a.code.localeCompare(b.code, "en"));
  const cache = new Map<string, Route["needs"]>();
  return routes.map((route) => {
    const major = assignments(route.needs);
    const required = new Set(route.needs.map((n) => n.code));
    const key = route.needs
      .map(({ code, amount }) => [code, major(code), amount].join(":"))
      .sort()
      .join("|");
    const previous = cache.get(key);
    if (previous) return { ...route, needs: [...route.needs, ...previous] };
    const facts: CourseFact[] = existing.map((f) => ({
      ...f,
      major: major(f.code),
    }));
    for (const code of required) {
      const f = available.get(code);
      if (f && !facts.some((item) => item.code === code))
        facts.push({ ...f, major: major(code) });
    }
    const needs: Route["needs"] = [];
    const checklist = () =>
      evaluateDegree(input, facts, profile.possibleSurvey);
    const rows = checklist();
    const { reserve, canAdd } = supplementEligibility(profile, route, facts);
    const usedFields = new Map<string, number>();
    const breadthCost = (f: CourseFact) =>
      cost(f) + (usedFields.get(keyOf(f)) ?? 0) * 14;
    const usable = (tag: string) =>
      candidates
        .filter(
          (f) =>
            f.tags.includes(tag) &&
            (!chosen.has(tag) || chosen.get(tag)!.has(f.code)) &&
            canAdd(f.code),
        )
        .sort((a, b) => breadthCost(a) - breadthCost(b));
    function enroll(tag: string, ...courses: CourseFact[]) {
      for (const c of courses) {
        needs.push({
          path: "degree/" + tag,
          code: c.code,
          amount: Math.round(c.hours * scale),
        });
        facts.push(c);
        reserve(c.code);
        usedFields.set(keyOf(c), (usedFields.get(keyOf(c)) ?? 0) + 1);
      }
    }
    // A single CIV + Foundation offering is a better use of a seat where
    // permitted. Keep different GE buckets exclusive.
    for (const r of rows) {
      if (r.state !== "missing" && r.state !== "partial") continue;
      if (r.key === "survey" || r.key === "legacy") continue;
      if (r.key === "CIV") {
        const list = usable("CIV").filter((c) => c.hours >= 3);
        const shared = list.find((c) =>
          rows.some(
            (item) =>
              foundations.includes(item.key) &&
              item.state === "missing" &&
              c.tags.includes(item.key),
          ),
        );
        const chosen = shared ?? list[0];
        if (chosen) enroll("CIV", chosen);
        continue;
      }
      if (r.key === "S1" || r.key === "S2" || r.key === "connection") {
        const name =
          r.key === "S1"
            ? "GENED 1201"
            : r.key === "S2"
              ? policy.reflection
              : "GENED 2601.01";
        const c = usable(r.tag).find((item) => item.code === name);
        if (c) enroll(r.key, c);
        continue;
      }
      if (r.key === "embedded" || r.key === "BA") continue;
      if (r.key === "F8") {
        const language = goal.language;
        if (!language || language === "proficiency") continue;
        const highest = Math.max(
          0,
          ...facts.map((f) =>
            f.tags.includes("F8") && keyOf(f) === language
              ? Number(/ 110([123])(?:\.|$)/.exec(f.code)?.[1] ?? 0)
              : 0,
          ),
        );
        for (let n = highest + 1; n <= 3; n++) {
          const c = usable("F8").find(
            (c) =>
              c.code === language + " 110" + n ||
              c.code === language + " 110" + n + ".01",
          );
          if (!c) break;
          enroll("F8", c);
        }
        continue;
      }
      if (foundations.includes(r.key)) {
        const current = checklist().find((item) => item.key === r.key)!;
        if (current.state !== "missing" && current.state !== "partial")
          continue;
        const list = usable(r.key);
        if (r.key === "F5" && current.state === "partial") {
          const lecture = facts.find((f) => current.codes.includes(f.code));
          const lab = lecture && list.find((f) => validLab(lecture, f));
          // Prefer the one-credit completion. If no eligible lab can
          // be placed, still offer an independent four-credit foundation.
          if (lab) {
            enroll(r.key, lab);
            continue;
          }
        }
        const c =
          (r.key === "F1"
            ? list.find((c) => c.code === "ENGLISH 1110.01")
            : undefined) ??
          list.find(
            (item) =>
              item.hours >= (r.key === "F5" ? 4 : 3) &&
              (!policy.civicSeparate || !item.tags.includes("CIV")),
          );
        if (c) enroll(r.key, c);
        continue;
      }
      // Re-use an existing course first. Only fall back to another whole
      // bundle when no legal second subject exists. A chosen theme is binding.
      if (r.codes.length) {
        const held = facts.find((f) => r.codes.includes(f.code));
        const partner =
          held &&
          usable(r.tag).find(
            (c) =>
              !c.tags.includes("CIV") &&
              c.hours === 3 &&
              keyOf(c) !== keyOf(held),
          );
        if (partner) {
          enroll(r.tag, partner);
          continue;
        }
      }
      const selected = r.key === "choice" && !goal.theme ? themes : [r.tag];
      const bundles: { tag: string; courses: CourseFact[]; cost: number }[] =
        [];
      for (const tag of selected) {
        const list = usable(tag).filter((c) => !c.tags.includes("CIV"));
        const hip = list.find(
          (f) => f.hours === 4 && f.tags.some((t) => /^H[1-4]$/.test(t)),
        );
        if (hip) bundles.push({ tag, courses: [hip], cost: breadthCost(hip) });
        const pairs = list.filter((f) => f.hours === 3);
        for (const [i, first] of pairs.entries()) {
          const other = pairs.find(
            (f, j) =>
              j > i && keyOf(f) !== keyOf(first) && canAdd(first.code, f.code),
          );
          if (!other) continue;
          bundles.push({
            tag,
            courses: [first, other],
            cost: breadthCost(first) + breadthCost(other) + 5,
          });
          break;
        }
      }
      const best = bundles.sort(
        (a, b) =>
          Number(chosen.has(b.tag)) - Number(chosen.has(a.tag)) ||
          a.cost - b.cost,
      )[0];
      if (best) enroll(best.tag, ...best.courses);
    }
    if (policy.civicSeparate) {
      const ba = checklist().find(
        (r) => r.key === "BA" && r.state === "missing" && r.tag,
      );
      if (ba) {
        const other = usable(ba.tag).find(
          (c) => c.hours >= 3 && !c.tags.includes("CIV"),
        );
        if (other) enroll("BA", other);
      }
    }
    cache.set(key, needs);
    return { ...route, needs: [...route.needs, ...needs] };
  });
}
