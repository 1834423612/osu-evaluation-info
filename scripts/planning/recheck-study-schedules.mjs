// Save and reopen real solver output in memory. Accept only the public,
// frozen catalog used by the offline comparison, never a student's plan.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { planSchema, serializePlan } from "../../src/lib/planning/model.ts";
import {
  applyReferenceSchedule,
  solveReference,
} from "../../src/lib/planning/reference-solver.ts";
import { runComparison } from "./run-study-comparison.mjs";

const volume = (t) => t.load + (t.reservedHours ?? 0);
const gapKey = (g) =>
  [g.kind, g.path, g.title, g.distribution?.selector].join("|");
const pending = (d) => ["missing", "partial", "review"].includes(d.state);

export function recheck(input, first = solveReference(input)) {
  assert.equal(input.plan.semesters.length, 0, "Use a new synthetic learner");
  const id = input.tree.program.id;
  if (!first.picks.length) return { id, state: "empty" };
  let sequence = 0;
  const saved = applyReferenceSchedule(
    input,
    first,
    () => "simulation-" + ++sequence,
    { acknowledge: true, drafts: true },
  );
  const restored = planSchema.parse(JSON.parse(serializePlan(saved)));
  const rows = restored.semesters.flatMap((s) => s.courses);
  const drafts = new Set(
    rows.filter((c) => c.studySuggestion).map((c) => c.id),
  );
  assert.equal(rows.length, first.picks.length);
  assert.ok(
    rows.every(
      (c) =>
        c.status === "planned" &&
        (!c.studySuggestion || (c.credits === null && !c.catalogPlacement)),
    ),
  );
  assert.ok(!restored.allocations.some((a) => drafts.has(a.courseId)));
  const again = solveReference({ ...input, plan: restored });
  assert.ok(!again.matches.some((m) => drafts.has(m.courseId)));
  const seen = new Set(first.picks.map((c) => c.code));
  const repeats = again.picks
    .filter((p) => seen.has(p.code))
    .map((p) => p.code);
  const gaps = new Set(first.gaps.map(gapKey));
  const newGaps = again.gaps.map(gapKey).filter((k) => !gaps.has(k));
  const lost = (first.degree ?? [])
    .filter(
      (d) =>
        !pending(d) &&
        !(again.degree ?? []).some(
          (item) => item.key === d.key && !pending(item),
        ),
    )
    .map((d) => d.key);
  const changedTerms = first.terms
    .filter((t, i) => {
      const now = again.terms[i];
      return (
        !now ||
        t.term !== now.term ||
        Math.abs(volume(t) - volume(now)) > 0.001 ||
        (t.reservedHours ?? 0) !== (now.reservedHours ?? 0) ||
        now.heavy !== t.heavy
      );
    })
    .map((t) => t.term);
  const invalid = !!again.blockedByExisting || !!repeats.length;
  const changed =
    again.picks.length ||
    newGaps.length ||
    lost.length ||
    changedTerms.length ||
    again.budget?.projected !== first.budget?.projected;
  return {
    id,
    state: invalid ? "invalid" : changed ? "changed" : "stable",
    initialGaps: first.gaps.length,
    drafted: drafts.size,
    placed: rows.length - drafts.size,
    additional: again.picks.map((p) => p.code),
    repeats,
    newGaps,
    lost,
    changedTerms,
  };
}

export async function replaySchedules(args, corpus) {
  const { values } = parseArgs({
    args,
    strict: true,
    options: {
      "snapshot-dir": { type: "string" },
      cohort: { type: "string" },
      scenario: { type: "string" },
    },
  });
  assert.ok(values["snapshot-dir"], "--snapshot-dir DIR is required");
  const results = [];
  const { manifest } = await runComparison(args, corpus, {
    solve(input) {
      const first = solveReference(input);
      results.push(recheck(input, first));
      return first;
    },
  });
  const counts = { stable: 0, changed: 0, empty: 0, invalid: 0 };
  for (const row of results) counts[row.state]++;
  return { manifest, counts, results };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const corpus = JSON.parse(
    await readFile(
      new URL("../../tests/planning/study-examples.json", import.meta.url),
      "utf8",
    ),
  );
  const report = await replaySchedules(process.argv.slice(2), corpus);
  console.log(JSON.stringify(report, null, 2));
  if (report.counts.stable !== report.results.length) process.exitCode = 1;
}
