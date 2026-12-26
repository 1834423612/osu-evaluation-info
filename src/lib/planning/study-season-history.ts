import type {
  HistoryObservation,
  HistorySource,
} from "../history/offerings.ts";
import {
  referenceCareerKey,
  referenceCareers,
  type Campus,
  type ReferenceCareer,
  type TermOffering,
} from "./reference-model.ts";
import type { StudyInput } from "./reference-profile.ts";
import type { Proposal, StudyPlan } from "./reference-solver.ts";
import {
  summarizeSeasons,
  type OfferingEvidence,
} from "./study-offering-evidence.ts";
import { assignmentKey } from "./study-candidate.ts";

// Five same-season observations. Integer weights halve each calendar year,
// even across missing years. One strong report beats two equally recent
// timetable listings. Neither counts nor letter grades enter this policy.
export const seasonPolicy = "same-season-2";
const weights = [16, 8, 4, 2, 1];
export const historyYears = weights.length;
export type SeasonRow = HistoryObservation &
  Pick<TermOffering, "campus" | "code" | "courseId" | "offering"> & {
    career: ReferenceCareer;
  };
export type SeasonHistory =
  | {
      state: "ready";
      version: string;
      publication: string;
      through: string;
      rows: SeasonRow[];
    }
  | { state: "unavailable" };
export type SeasonSupport = {
  /** Source of rules and workload when the catalog omits the entire season. */
  curriculumTerm?: string;
  windowEnd: number;
  season: "SP" | "SU" | "AU";
  latest: string;
  years: number[];
  strongYears: number[];
  scheduleYears: number[];
  sources: HistorySource[];
  score: number;
  risk: "schedule_only" | "limited" | "repeated";
  alternative?: {
    code: string;
    term: string;
    campus: Campus;
    score: number;
    sources?: HistorySource[];
  };
};

export function seasonThrough(input: StudyInput) {
  const stamp = input.options.entryAsOf ?? input.catalog.publishedAt;
  const date = new Date(stamp ?? "");
  const published = input.catalog.terms.toSorted().at(-1);
  if (!published || !Number.isFinite(date.getTime())) return;
  const month = date.getUTCMonth();
  const current =
    "1" +
    String(date.getUTCFullYear()).slice(-2) +
    (month < 4 ? "2" : month < 7 ? "4" : "8");
  return published < current ? published : current;
}

export function seasonalSupport(
  through: string,
  target: string,
  rows: HistoryObservation[],
  catalog?: OfferingEvidence,
): SeasonSupport | undefined {
  if (
    !/^1\d{2}[248]$/.test(target) ||
    !/^1\d{2}[248]$/.test(through) ||
    target <= through
  )
    return;
  const season = target[3];
  const anchor = Number(through.slice(1, 3)) - Number(season > through[3]);
  const votes = new Map<string, number>();
  const sources = new Map<string, HistorySource>();
  for (const { term, evidence, inferred, sources: links } of rows) {
    if (
      inferred ||
      !/^1\d{2}[248]$/.test(term) ||
      term > through ||
      term[3] !== season
    )
      continue;
    const age = anchor - Number(term.slice(1, 3));
    if (age < 0 || age >= historyYears) continue;
    // The archive's existing recency term already scores a known observation.
    if (
      catalog?.observations.some(
        (r) => r.term === term && r.state !== "unknown",
      )
    )
      continue;
    const strength =
      evidence === "schedule_only"
        ? 1
        : ["grade_and_enrolled", "grade_observed", "enrolled"].includes(
              evidence,
            )
          ? 3
          : 0;
    if (!strength) continue;
    votes.set(term, Math.max(strength, votes.get(term) ?? 0));
    for (const { kind, url } of links) {
      if (kind === "grade" || kind === "eari" || kind === "schedule")
        sources.set(kind + "|" + url, { kind, url });
    }
  }
  const terms = [...votes.keys()].sort();
  const latest = terms.at(-1);
  if (!latest) return;
  const year = (term: string) => 2000 + Number(term.slice(1, 3));
  const strongYears = terms.filter((t) => votes.get(t) === 3).map(year);
  return {
    season: season === "2" ? "SP" : season === "4" ? "SU" : "AU",
    latest,
    windowEnd: 2000 + anchor,
    years: terms.map(year),
    strongYears,
    scheduleYears: terms.filter((t) => votes.get(t) === 1).map(year),
    score: terms.reduce(
      (sum, t) => sum + votes.get(t)! * weights[anchor - Number(t.slice(1, 3))],
      0,
    ),
    risk: !strongYears.length
      ? "schedule_only"
      : strongYears.length === 1
        ? "limited"
        : "repeated",
    sources: [...sources]
      .sort(([a], [b]) => a.localeCompare(b, "en"))
      .map(([, source]) => source),
  };
}

/** Require the latest two matching seasons, not simply the last two known
 * rows. A schedule, an incomplete year or duplicate reports cannot qualify. */
export function recurringSeason(
  through: string,
  target: string,
  support?: SeasonSupport,
) {
  if (!support || target <= through || support.latest[3] !== target[3])
    return false;
  const end =
    2000 + Number(through.slice(1, 3)) - Number(target[3] > through[3]);
  return (
    support.strongYears.includes(end) && support.strongYears.includes(end - 1)
  );
}

export function seasonLookup(input: StudyInput) {
  const { offeringHistory: h, options, catalog, tree } = input;
  if (
    !options.forecast ||
    !options.offeringHistory ||
    h?.state !== "ready" ||
    !h.version ||
    !h.publication ||
    !h.rows.length ||
    h.publication !== catalog.publication ||
    h.through !== seasonThrough(input)
  )
    return;
  const { through } = h;
  const career = referenceCareerKey(tree.program);
  if (!career) return;
  const key = (
    r: Pick<TermOffering, "campus" | "code" | "courseId" | "offering">,
  ) => [r.campus, r.code, r.courseId, r.offering].join("|");
  const optionsInProgram = new Set(tree.nodes.flatMap((n) => n.options));
  const groups = new Map<string, SeasonRow[]>();
  for (const row of h.rows) {
    if (row.career !== career || !optionsInProgram.has(row.code)) continue;
    const id = key(row);
    const group = groups.get(id) ?? [];
    group.push(row);
    groups.set(id, group);
  }
  const seen = new Map<string, string>();
  const curricula = new Map<string, TermOffering | null>();
  const slots = new Set<string>();
  // Printed codes can span multiple careers or identities. An ambiguous
  // catalog anchor may not inherit the history of another identity.
  for (const batch of [catalog, ...(input.catalogs ?? [])]) {
    for (const row of batch.offerings) {
      if (!optionsInProgram.has(row.code)) continue;
      const id = row.campus + "|" + row.code;
      const value = key(row);
      const prior = seen.get(id);
      seen.set(
        id,
        row.career !== referenceCareers[career] ||
          (prior !== undefined && prior !== value)
          ? ""
          : value,
      );
      const previous = curricula.get(id);
      const slot = id + "|" + row.term;
      if (
        previous === null ||
        slots.has(slot) ||
        !row.verifiedRules ||
        row.status !== "fixed" ||
        !row.title.trim() ||
        !row.courseId ||
        !row.offering ||
        !catalog.terms.includes(row.term) ||
        row.campus !== batch.campus ||
        row.credits === null ||
        row.credits <= 0 ||
        row.credits > 99 ||
        row.credits !== row.min ||
        row.credits !== row.max ||
        (previous &&
          (previous.title !== row.title ||
            previous.credits !== row.credits ||
            JSON.stringify(previous.rules) !== JSON.stringify(row.rules) ||
            JSON.stringify(previous.tags) !== JSON.stringify(row.tags)))
      )
        curricula.set(id, null);
      else if (!previous || previous.term < row.term) curricula.set(id, row);
      slots.add(slot);
    }
  }
  const cache = new Map<string, SeasonSupport | undefined>();
  const recovered = new WeakMap<TermOffering, SeasonSupport>();
  const support = (
    row: TermOffering | null | undefined,
    term: string,
    existing?: OfferingEvidence,
  ) => {
    if (
      row &&
      recovered.has(row) &&
      row.term[3] === term[3] &&
      !catalog.terms.some((t) => t >= term)
    )
      return recovered.get(row);
    if (
      !row ||
      !row.verifiedRules ||
      row.status !== "fixed" ||
      !catalog.terms.includes(row.term) ||
      catalog.terms.some((t) => t >= term) ||
      row.term[3] !== term[3]
    )
      return;
    const id = key(row);
    if (!groups.has(id) || seen.get(row.campus + "|" + row.code) !== id) return;
    const k = id + "|" + term[3];
    if (!cache.has(k))
      cache.set(k, seasonalSupport(through, term, groups.get(id)!, existing));
    return cache.get(k);
  };
  // A missing season is not a missing course. The current curriculum still
  // provides every rule, title, tag and fixed unit. Only the observed term is
  // supplied by the independent enrollment or grade-release records.
  function project(
    code: string,
    term: string,
    campus: Campus,
    archive: OfferingEvidence,
  ) {
    if (
      catalog.terms.some((t) => t >= term || t[3] === term[3]) ||
      (term[3] === "4" && !options.summer) ||
      archive.observations.some((o) => o.state !== "unknown")
    )
      return;
    const id = campus + "|" + code;
    const current = curricula.get(id);
    if (!current || seen.get(id) !== key(current)) return;
    const group = groups.get(key(current));
    if (!group) return;
    const proof = seasonalSupport(through, term, group);
    if (!proof || !recurringSeason(through, term, proof)) return;
    const row = { ...current, term: proof.latest };
    recovered.set(row, { ...proof, curriculumTerm: current.term });
    const summary = summarizeSeasons(
      proof.latest,
      proof.strongYears.map((year) => ({
        term: String((year - 1900) * 10 + Number(term[3])),
        state: "offered" as const,
      })),
    );
    return { row, summary };
  }
  return { support, project };
}

// Compare one interchangeable elective or exchange the terms of two already
// eligible forecasts. Always compare to the original, avoiding cascaded swaps.
export function seasonalSwap(baseline: StudyPlan, alternative: StudyPlan) {
  if (
    baseline.blockedByExisting ||
    alternative.blockedByExisting ||
    baseline.gaps.length ||
    alternative.gaps.length ||
    baseline.scenarioOnly ||
    alternative.scenarioOnly ||
    baseline.budget?.remaining ||
    alternative.budget?.remaining ||
    baseline.picks.length !== alternative.picks.length
  )
    return;
  const different = (a: Proposal[], b: Proposal[]) => {
    const slots = new Set(b.map((p) => assignmentKey([p])));
    return a.filter((p) => !slots.has(assignmentKey([p])));
  };
  const before = different(baseline.picks, alternative.picks);
  const after = different(alternative.picks, baseline.picks);
  const exchange = before.length === 2;
  if (
    (!exchange && before.length !== 1) ||
    before.length !== after.length ||
    (exchange &&
      (before[0].term[3] === before[1].term[3] ||
        before[0].campus !== before[1].campus ||
        new Set(before.map((p) => p.code)).size !== 2 ||
        new Set(after.map((p) => p.code)).size !== 2)) ||
    JSON.stringify(baseline.checks) !== JSON.stringify(alternative.checks) ||
    JSON.stringify(baseline.terms) !== JSON.stringify(alternative.terms) ||
    JSON.stringify(baseline.budget) !== JSON.stringify(alternative.budget) ||
    JSON.stringify(baseline.degree) !== JSON.stringify(alternative.degree)
  )
    return;
  let improvement = 0;
  const changes = [];
  for (const next of after) {
    const old = exchange ? before.find((p) => p.code === next.code) : before[0];
    if (!old) return;
    const oldScore = old.offeringHistory?.score ?? 0;
    if (
      !next.offeringHistory ||
      next.offeringHistory.score <= oldScore ||
      !old.campus ||
      old.campus !== next.campus ||
      old.path !== next.path ||
      (exchange
        ? next.offeringHistory.risk !== "repeated" ||
          next.term !== before.find((p) => p !== old)?.term ||
          JSON.stringify(old.prerequisites) !==
            JSON.stringify(next.prerequisites)
        : old.term !== next.term || old.code === next.code) ||
      old.credits !== null ||
      next.credits !== null ||
      old.estimatedHours !== next.estimatedHours ||
      old.conditional !== next.conditional ||
      old.heavy !== next.heavy ||
      old.review.length ||
      next.review.length
    )
      return;
    improvement += next.offeringHistory.score - oldScore;
    changes.push({
      code: next.code,
      term: next.term,
      campus: next.campus,
      alternative: {
        code: old.code,
        term: old.term,
        campus: old.campus,
        score: oldScore,
        ...(old.offeringHistory && { sources: old.offeringHistory.sources }),
      },
    });
  }
  return { improvement, changes };
}
