import {
  referenceCareerKey,
  referenceCareer,
  type Campus,
  type HistoryRow,
  type TermOffering,
} from "./reference-model.ts";
import type { StudyInput } from "./reference-profile.ts";
type Observation = Pick<HistoryRow, "term" | "state">;
export type OfferingEvidence = {
  observations: Observation[];
  observed: number;
  known: number;
  requestedSeasons: number;
  coverage: number;
  recencySupport: number | null;
  lastOffered: string | null;
  simulationOnly: boolean;
  reason:
    | "published"
    | "regular"
    | "limited"
    | "recent_absence"
    | "old"
    | "unavailable"
    | "rule_season"
    | "ambiguous";
};
/** Missing calendar years retain their distance. A section count is never a denominator. */
export function summarizeSeasons(
  latest: string,
  rows: Observation[],
  { ruleSeason, decay = 0.7 }: { ruleSeason?: string; decay?: number } = {},
): OfferingEvidence {
  if (
    !/^1\d{2}[248]$/.test(latest) ||
    !Number.isFinite(decay) ||
    decay <= 0 ||
    decay > 1
  )
    throw Error("invalid_season");
  let total = 0,
    support = 0,
    known = 0,
    observed = 0,
    lastOffered: string | null = null;
  const observations: Observation[] = [];
  for (let age = 2; age >= 0; age--) {
    const term = String(Number(latest) - 10 * age);
    const values = new Set(
      rows.filter((r) => r.term === term).map((r) => r.state),
    );
    const state: Observation["state"] =
      values.size > 1
        ? "ambiguous"
        : (values.values().next().value ?? "unknown");
    observations.push({ term, state });
    if (state !== "offered" && state !== "absent") continue;
    total += decay ** age;
    known++;
    if (state === "offered") {
      lastOffered = term;
      support += decay ** age;
      observed++;
    }
  }
  const recent = observations[2].state;
  const reason =
    recent === "ambiguous"
      ? "ambiguous"
      : !observed
        ? observations.some((x) => x.state === "ambiguous")
          ? "ambiguous"
          : !known && ruleSeason === latest[3]
            ? "rule_season"
            : "unavailable"
        : recent === "absent"
          ? "recent_absence"
          : recent === "unknown"
            ? "old"
            : observed === 3
              ? "regular"
              : "limited";
  return {
    observations,
    known,
    observed,
    requestedSeasons: 3,
    coverage: known / 3,
    recencySupport: total ? support / total : null,
    lastOffered,
    reason,
    simulationOnly: reason === "recent_absence" || reason === "old",
  };
}
const id = (code: string, campus: Campus) => campus + "|" + code;
const matches = (a: TermOffering, b: HistoryRow) =>
  a.code === b.code &&
  a.courseId === b.courseId &&
  a.offering === b.offering &&
  a.title === b.title &&
  (a.credits === b.credits || (b.state === "absent" && b.credits === null));
export function historyIndex(input: StudyInput) {
  const { history: h, catalog, tree } = input;
  const latest = catalog.terms.slice().sort().at(-1) ?? "";
  const career = referenceCareerKey(tree.program);
  const usable =
    h?.state === "ready" &&
    !!h.version &&
    h.pages.every(
      (page) =>
        page.version === h.version &&
        page.publication === catalog.publication &&
        page.asOf === catalog.publishedAt &&
        page.career === career,
    );
  const valid = new Set<Campus>(),
    dates = new Map<Campus, string[]>();
  const conflicted = new Set<string>();
  const identity = new Map<string, TermOffering>();
  const records = new Map<string, Observation[]>();
  const cache = new Map<string, OfferingEvidence>();
  if (usable) {
    for (const batch of [catalog, ...(input.catalogs ?? [])]) {
      if (batch.publication !== catalog.publication) continue;
      for (const row of batch.offerings) {
        if (
          row.career !== referenceCareer(tree.program) ||
          batch.campus !== row.campus ||
          !catalog.terms.includes(row.term)
        )
          continue;
        const key = id(row.code, batch.campus);
        const previous = identity.get(key);
        if (previous?.term === row.term) conflicted.add(key);
        if (!previous || previous.term < row.term) {
          identity.set(key, row);
          conflicted.delete(key);
        }
      }
    }
    for (const page of h.pages) {
      const { campus } = page;
      const accepted = new Map(
        page.terms.map((t) => [
          t.term,
          !!(
            t.complete &&
            t.publishedAt &&
            Date.parse(t.publishedAt) <= Date.parse(page.asOf)
          ),
        ]),
      );
      valid.add(campus);
      dates.set(
        campus,
        page.terms.map((x) => x.term),
      );
      for (const r of page.entries) {
        const key = id(r.code, campus);
        const row = identity.get(key);
        if (!row) continue;
        const observed = records.get(key) ?? [];
        observed.push({
          term: r.term,
          state: conflicted.has(key)
            ? "ambiguous"
            : !accepted.get(r.term)
              ? "unknown"
              : r.state === "unknown"
                ? "unknown"
                : matches(row, r)
                  ? r.state
                  : "ambiguous",
        });
        records.set(key, observed);
      }
    }
  }
  function summary(
    code: string,
    term: string,
    campus: Campus,
  ): OfferingEvidence | undefined {
    if (!valid.has(campus) || !input.options.forecast || term <= latest) return;
    const key = id(code, campus),
      k = key + "|" + term[3];
    const old = cache.get(k);
    if (old) return old;
    const season = [...catalog.terms, ...(dates.get(campus) ?? [])]
      .filter((t) => t[3] === term[3] && t <= latest)
      .sort()
      .at(-1);
    if (!season) return;
    const result = summarizeSeasons(season, records.get(key) ?? []);
    cache.set(k, result);
    return result;
  }
  // A historic row is never published into the current catalog. Copy only the
  // latest matching curriculum, including its current restrictions and tags.
  function projection(
    code: string,
    term: string,
    campus: Campus,
  ): TermOffering | undefined {
    const data = summary(code, term, campus);
    if (
      !data?.lastOffered ||
      data.reason === "ambiguous" ||
      data.reason === "old" ||
      catalog.terms.includes(data.lastOffered)
    )
      return;
    const current = identity.get(id(code, campus));
    if (
      conflicted.has(id(code, campus)) ||
      !current?.verifiedRules ||
      current.status !== "fixed" ||
      current.credits === null ||
      !current.courseId ||
      !current.offering
    )
      return;
    return { ...current, term: data.lastOffered };
  }
  // A missing snapshot leaves the single-season fallback intact. A returned
  // record with unknown section evidence cannot certify a historical class.
  function hasObservation(code: string, term: string, campus: Campus) {
    return records.get(id(code, campus))?.some((r) => r.term === term) ?? false;
  }
  return { summary, projection, hasObservation };
}
