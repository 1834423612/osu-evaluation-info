import { readFile } from "node:fs/promises";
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
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.argv.length !== 3)
    throw Error("Expected a JSON file of normalized public observations");
  console.log(
    JSON.stringify(
      rollingBacktest(JSON.parse(await readFile(process.argv[2], "utf8"))),
    ),
  );
}
