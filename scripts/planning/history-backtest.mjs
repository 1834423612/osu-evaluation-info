import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  historyYears,
  recurringSeason,
  seasonalSupport,
  seasonPolicy,
} from "../../src/lib/planning/study-season-history.ts";
import { pathToFileURL } from "node:url";
import { summarizeSeasons } from "../../src/lib/planning/study-offering-evidence.ts";
const fields = ["campus", "career", "program", "code", "courseId", "offering"];
const empty = () => ({
  knownTruth: 0,
  unknownTruth: 0,
  covered: 0,
  hit: 0,
  missed: 0,
  falsePositive: 0,
  criticalMissed: 0,
  abstained: 0,
});
function score(counter, prediction, state, critical) {
  if (!["offered", "absent"].includes(state)) {
    counter.unknownTruth++;
    return;
  }
  counter.knownTruth++;
  if (prediction === null) counter.abstained++;
  else counter.covered++;
  if (state === "offered") {
    if (prediction) counter.hit++;
    else {
      counter.missed++;
      if (critical) counter.criticalMissed++;
    }
  } else if (prediction) counter.falsePositive++;
}
function snapshot(rows, cutoff, first = false) {
  const available = rows.filter((r) => r.time < cutoff);
  const selected = first
    ? Math.min(...available.map((r) => r.time))
    : Math.max(...available.map((r) => r.time));
  const release = available.filter((r) => r.time === selected);
  if (!release.length) return;
  return {
    ...release[0],
    state:
      new Set(release.map((r) => r.state)).size > 1
        ? "ambiguous"
        : release[0].state,
  };
}
// Consume only normalized public observations. Hold out the first release of
// each term. Later revisions can affect subsequent folds, never earlier ones.
export function rollingBacktest(rows) {
  const groups = new Map(),
    folds = new Map();
  for (const row of rows) {
    if (row.accepted === false) continue;
    const time = Date.parse(row.publishedAt);
    if (
      !Number.isFinite(time) ||
      !/^1\d{2}[248]$/.test(row.term) ||
      !fields.every((f) => typeof row[f] === "string" && row[f].length)
    )
      throw Error("invalid_history_observation");
    const identity = JSON.stringify([
      ...fields.map((f) => row[f]),
      row.term[3],
    ]);
    const terms = groups.get(identity) ?? new Map();
    const list = terms.get(row.term) ?? [];
    list.push({ ...row, time });
    terms.set(row.term, list);
    groups.set(identity, terms);
  }
  for (const terms of groups.values())
    for (const [term, releases] of terms) {
      const truth = snapshot(releases, Infinity, true);
      const prior = [3, 2, 1]
        .map((age) => String(Number(term) - 10 * age))
        .flatMap((t) => snapshot(terms.get(t) ?? [], truth.time) ?? []);
      if (!prior.length) continue;
      const evidence = summarizeSeasons(String(Number(term) - 10), prior);
      const latest = evidence.observations.at(-1).state;
      const { program, campus, career, critical } = truth;
      const frequency =
        evidence.known < 2
          ? "insufficient"
          : evidence.observed < 2
            ? "infrequent"
            : "frequent";
      const labels = { term, campus, career, program, frequency };
      const key = JSON.stringify(labels);
      const fold = folds.get(key) ?? {
        ...labels,
        legacy: empty(),
        history: empty(),
      };
      const legacy =
        latest === "offered" ? true : latest === "absent" ? false : null;
      score(fold.legacy, legacy, truth.state, critical);
      score(
        fold.history,
        evidence.reason === "recent_absence" ? true : legacy,
        truth.state,
        critical,
      );
      folds.set(key, fold);
    }
  return [...folds]
    .sort(([a], [b]) => a.localeCompare(b, "en"))
    .map(([, value]) => value);
}
const blank = () => ({
  comparisons: 0,
  changed: 0,
  baselineHits: 0,
  enhancedHits: 0,
  baselineUnknown: 0,
  enhancedUnknown: 0,
  baselineOnly: 0,
  enhancedOnly: 0,
});
const emptyRecurrence = () => ({
  priorStrong: 0,
  observedAgain: 0,
  unknown: 0,
  repeated: 0,
  repeatedObservedAgain: 0,
  repeatedUnknown: 0,
});
const seasons = { 2: "SP", 4: "SU", 8: "AU" };
const cutoffMonth = { 2: "01", 4: "05", 8: "08" };
const strong = new Set(["grade_observed", "grade_and_enrolled", "enrolled"]);

/** Compare the tie-breaker in isolation. Pairs are adjacent public codes
 * from the same campus and subject observed in the previous same season.
 * These are proxies for alternatives, never claims of audit equivalence. */
export function seasonalHoldout(rows, targets, mode) {
  if (!["strict", "correspondence"].includes(mode))
    throw Error("invalid_release_policy");
  const total = blank(),
    recurrence = emptyRecurrence(),
    recurrenceFolds = new Map(),
    failures = [],
    folds = new Map();
  const seen = new Set();
  const available = rows.flatMap((row) => {
    const date =
      row.publishedAt ??
      (mode === "correspondence" ? row.lastCorrespondence : null);
    if (
      !date ||
      row.inferred ||
      !(strong.has(row.evidence) || row.evidence === "schedule_only")
    )
      return [];
    if (
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      !/^1\d\d[248]$/.test(row.term) ||
      !/^1\d\d[248]$/.test(row.reportTerm) ||
      row.reportTerm < row.term
    )
      throw Error("invalid_season_observation");
    const id = JSON.stringify([
      row.campus,
      row.code,
      row.term,
      row.reportTerm,
      date,
      row.evidence,
    ]);
    if (seen.has(id)) return [];
    seen.add(id);
    return [{ ...row, date, sources: [] }];
  });
  for (const target of [...new Set(targets)].sort()) {
    const season = seasons[target[3]];
    const cutoff =
      "20" + target.slice(1, 3) + "-" + cutoffMonth[target[3]] + "-01";
    const last = String(Number(target) - 10);
    const groups = new Map();
    const truth = new Set();
    for (const row of available) {
      const { campus, code, term, reportTerm, date, evidence } = row;
      if (term === target && strong.has(evidence))
        truth.add(campus + "|" + code);
      if (
        term[3] !== target[3] ||
        term >= target ||
        reportTerm >= target ||
        date >= cutoff ||
        Number(term) < Number(target) - 10 * historyYears
      )
        continue;
      const key = campus + "|" + code.slice(0, code.lastIndexOf(" "));
      const group = groups.get(key) ?? new Map();
      const record = group.get(code) ?? [];
      record.push(row);
      group.set(code, record);
      groups.set(key, group);
    }
    for (const key of [...groups.keys()].sort()) {
      const campus = key.split("|")[0];
      const candidates = [...groups.get(key)]
        .filter(([, records]) => records.some((r) => r.term === last))
        .map(([code, records]) => ({
          code,
          ...seasonalSupport(last, target, records),
        }))
        .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
      // This measures follow-up documentation only. The package has no
      // contemporary curriculum anchors or exhaustive negative labels.
      const cohort = target + "|" + campus;
      const bySeason = recurrenceFolds.get(cohort) ?? {
        term: target,
        campus,
        season,
        ...emptyRecurrence(),
      };
      for (const c of candidates) {
        if (!c.strongYears.includes(2000 + Number(last.slice(1, 3)))) continue;
        const hit = truth.has(campus + "|" + c.code);
        const repeat = recurringSeason(last, target, c);
        for (const counts of [recurrence, bySeason]) {
          counts.priorStrong++;
          counts[hit ? "observedAgain" : "unknown"]++;
          if (repeat) {
            counts.repeated++;
            counts[hit ? "repeatedObservedAgain" : "repeatedUnknown"]++;
          }
        }
      }
      if (bySeason.priorStrong) recurrenceFolds.set(cohort, bySeason);
      for (let i = 0; i + 1 < candidates.length; i += 2) {
        const baseline = candidates[i],
          other = candidates[i + 1];
        const enhanced = other.score > baseline.score ? other : baseline;
        const coverage =
          Math.max(baseline.years.length, other.years.length) > 1
            ? "multiple"
            : "one";
        const group = { term: target, season, campus, coverage };
        const label = JSON.stringify(group);
        const fold = folds.get(label) ?? { ...group, ...blank() };
        const hitA = truth.has(campus + "|" + baseline.code);
        const hitB = truth.has(campus + "|" + enhanced.code);
        for (const counter of [fold, total]) {
          counter.comparisons++;
          if (baseline !== enhanced) counter.changed++;
          counter[hitA ? "baselineHits" : "baselineUnknown"]++;
          counter[hitB ? "enhancedHits" : "enhancedUnknown"]++;
          if (hitA && !hitB) counter.baselineOnly++;
          if (!hitA && hitB) counter.enhancedOnly++;
        }
        if (hitA && !hitB && failures.length < 12)
          failures.push({
            term: target,
            campus,
            baseline: baseline.code,
            enhanced: enhanced.code,
          });
        folds.set(label, fold);
      }
    }
  }
  return {
    mode,
    datedObservations: available.length,
    total,
    recurrence,
    recurrenceFolds: [...recurrenceFolds.values()],
    folds: [...folds.values()],
    failures,
  };
}

function packageHoldout(path, manifest) {
  const script = fileURLToPath(
    new URL("./history-observations.py", import.meta.url),
  );
  const data = execFileSync(
    "python3",
    [script, path, ...(manifest ? [manifest] : [])],
    { encoding: "utf8", maxBuffer: 128 * 1024 * 1024 },
  );
  const rows = data
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const terms = [...new Set(rows.map((row) => row.term))].sort();
  const targets = [];
  for (let t = Number(terms[0]) + 10; t <= Number(terms.at(-1)); t++)
    if (seasons[t % 10]) targets.push(String(t));
  const report = {
    policy: seasonPolicy,
    observations: rows.length,
    targets,
    strict: seasonalHoldout(rows, targets, "strict"),
    retrospective: seasonalHoldout(rows, targets, "correspondence"),
  };
  console.log(JSON.stringify(report));
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (
    process.argv[2] === "--seasonal" &&
    (process.argv.length === 4 || process.argv.length === 5)
  ) {
    packageHoldout(process.argv[3], process.argv[4]);
  } else if (process.argv.length !== 3)
    throw Error("Expected a JSON file of normalized public observations");
  else
    console.log(
      JSON.stringify(
        rollingBacktest(JSON.parse(await readFile(process.argv[2], "utf8"))),
      ),
    );
}
