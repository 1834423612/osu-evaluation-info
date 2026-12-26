import { domains, type Domain } from "./study-preferences.ts";
import type { PlacementProblem, Selection } from "./reference-optimizer.ts";
type Role = "program" | "breadth";
export type ExistingWork = {
  code: string;
  at: number;
  areas?: Domain[];
  project?: boolean;
  role?: Role;
};
const pressure: Record<Domain, [limit: number, weight: number]> = {
  quantitative: [2, 340],
  coding: [2, 360],
  laboratory: [1, 560],
  reading: [2, 340],
  writing: [1, 560],
  studio: [1, 480],
};
const byDomain = Object.fromEntries(
  domains.map((d, i) => [d, [i + 1, ...pressure[d]]]),
) as Record<Domain, [number, number, number]>;
const breadth = domains.length + 1,
  program = breadth + 1;

/**
 * OSU asks students to balance labs and writing. ASC describes four to five
 * courses as typical. Both are scheduling advice, never eligibility rules.
 * https://www.ugeducation.osu.edu/welcome-university-survey/planning-your-coursework
 * https://artsandsciences.osu.edu/advising/course-scheduling
 *
 * Group equal-credit choices by the actual work they carry. Cost is applied
 * to completed candidate assignments only, after coverage and rule review.
 * Marking a domain comfortable removes its contribution. A user-specified
 * hard cap is checked separately and cannot be offset by this score.
 */
export function createMixCost(problem: PlacementProblem) {
  if (!problem.existingMix) return null;
  const subjects = new Map<string, number>();
  const subject = (code: string) => {
    const name = code.split(" ")[0];
    if (!subjects.has(name)) subjects.set(name, subjects.size + 1 + program);
    return subjects.get(name)!;
  };
  const vars = problem.variables.map((v) => ({
    code: v.code,
    id: subject(v.code),
    role: v.path.startsWith("degree/elective/")
      ? ("breadth" as const)
      : v.path.startsWith("0")
        ? ("program" as const)
        : undefined,
  }));
  const existing = problem.existingMix.map((v) => ({
    ...v,
    id: subject(v.code),
  }));
  // Put the first 2000-level class before the first 3000+ class where
  // feasible. A department may allow other preparation, so this cannot
  // create a prerequisite, alter eligibility or fill an extra seat.
  const prior = new Set(
    Object.entries(problem.fixed ?? {})
      .filter(([code, at]) => at < 0 && / [2345]\d{3}/.test(code))
      .map(([code]) => code.split(" ")[0]),
  );
  const stages = problem.guided
    ? [...subjects].flatMap(([name, id]) => {
        if (prior.has(name)) return [];
        const picked = vars.filter((v) => v.id === id && v.role === "program");
        const lower = picked.filter((v) => / 2\d{3}/.test(v.code));
        const upper = picked.filter((v) => / [345]\d{3}/.test(v.code));
        return lower.length && upper.length ? [{ lower, upper }] : [];
      })
    : [];
  const projects = program + subjects.size + 1;
  const size = projects + 1;
  // Keep a multi-term language sequence together if seats allow. A
  // seasonal gap is less expensive than exceeding the student's workload.
  const languages = problem.variables
    .filter((v) => v.path === "degree/F8")
    .sort((a, b) => a.code.localeCompare(b.code, "en"));
  const counts = new Uint16Array(size * problem.base.length);
  const ongoing =
    problem.guided &&
    vars.some((v) => v.role === "program") &&
    vars.some((v) => v.role === "breadth");
  // Incremental square differences (1,3,5,...) allow one pass, no term maps.
  function over(key: number, limit: number, weight: number) {
    const delta = ++counts[key] - limit;
    return delta > 0 ? (2 * delta - 1) * weight : 0;
  }
  function mark(id: number, at: number, areas?: Domain[], role?: Role) {
    const start = at * size;
    let score = over(start, 5, 1250) + over(start + id, 2, 640);
    if (ongoing && role === "breadth") {
      const overThree = over(start + breadth, 3, 3700);
      score += overThree + Number(counts[start + breadth] === 3) * 400;
    }
    if (ongoing && role === "program") counts[start + program]++;
    if (areas)
      for (const label of areas) {
        const cue = byDomain[label];
        score += over(start + cue[0], cue[1], cue[2]);
      }
    return score;
  }
  for (const row of existing) {
    mark(row.id, row.at, row.areas, row.role);
    if (row.project) counts[row.at * size + projects]++;
  }
  const base = counts.slice();
  const initialHeavy = problem.base.map((t) => t.heavy ?? 0);
  const heavy = initialHeavy.slice();
  return (selection: Selection) => {
    counts.set(base);
    for (let i = 0; i < heavy.length; i++) heavy[i] = initialHeavy[i];
    let penalty = 0;
    for (const v of vars) {
      const slot = selection[v.code];
      if (!slot) continue;
      heavy[slot.at] += slot.heavy ?? 0;
      penalty += mark(v.id, slot.at, slot.areas, v.role);
      if (slot.project) penalty += over(slot.at * size + projects, 1, 8500);
      if (slot.practicum) penalty += mark(v.id, slot.at, ["laboratory"]);
    }
    // Filling a semester with free electives alone leaves no room for
    // sustained work in the major. Do not reward opening an empty summer.
    if (ongoing)
      for (let at = 0; at < problem.base.length; at++) {
        const start = at * size;
        if (
          counts[start + breadth] &&
          !counts[start + program] &&
          !problem.summers?.includes(at)
        )
          penalty += 2900;
      }
    for (let i = 1; i < languages.length; i++) {
      const prev = selection[languages[i - 1].code],
        next = selection[languages[i].code];
      if (prev && next) {
        let gap = next.at - prev.at - 1;
        if (gap && problem.summers)
          for (const s of problem.summers)
            if (prev.at < s && s < next.at) gap--;
        penalty += Math.max(0, gap) * 1700;
      }
    }
    for (const stage of stages) {
      let lower = Infinity,
        upper = Infinity;
      for (const v of stage.lower)
        lower = Math.min(lower, selection[v.code]?.at ?? Infinity);
      for (const v of stage.upper)
        upper = Math.min(upper, selection[v.code]?.at ?? Infinity);
      if (Number.isFinite(lower) && upper <= lower)
        penalty += 1100 + Math.min(3, lower - upper) * 900;
    }
    // Keep peaks and runs of consecutive challenging terms soft. Hard
    // limits are enforced separately by the placement validator.
    let peak = 0,
      adjacent = 0;
    for (let i = 0; i < heavy.length; i++) {
      peak = Math.max(peak, heavy[i]);
      if (i && heavy[i] && heavy[i - 1]) adjacent++;
    }
    penalty += Math.max(0, peak - 1) ** 2 * 290 + adjacent * 45;
    return penalty;
  };
}
