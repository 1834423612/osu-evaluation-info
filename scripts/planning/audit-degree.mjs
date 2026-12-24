// Synthetic inputs only. CP-SAT is an explicit offline opt-in.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, realpath, writeFile, access } from "node:fs/promises";
import { constants } from "node:fs";
import {
  basename,
  dirname,
  join,
  resolve,
  isAbsolute,
  relative,
  sep,
} from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { degreeCases } from "../../tests/planning/oracle/degree.mjs";
import { checkDegreeCase } from "../../tests/planning/oracle/degree-compare.mjs";

const { values } = parseArgs({
  options: {
    cases: { type: "string", default: "300" },
    seed: { type: "string", default: "20261223" },
    out: { type: "string" },
    cp: { type: "boolean", default: false },
  },
});
function number(value, min, max) {
  if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max)
    throw Error("invalid_count_or_seed");
  return Number(value);
}
const seed = number(values.seed, 0, 4294967295);
const count = number(values.cases, 1, 10000);
const root = await realpath(fileURLToPath(new URL("../../", import.meta.url)));
if (!values.out) throw Error("expected_external_output_directory");
const out = resolve(values.out);
const parent = await realpath(dirname(out));
const path = relative(root, join(parent, basename(out)));
if (path !== ".." && !path.startsWith(".." + sep) && !isAbsolute(path))
  throw Error("output_must_be_external");
const python = process.env.PLANNING_ORTOOLS_PYTHON;
if (values.cp) {
  if (!python || !isAbsolute(python))
    throw Error("expected_absolute_PLANNING_ORTOOLS_PYTHON");
  await access(python, constants.X_OK);
}
await mkdir(out, { mode: 0o700 });
await mkdir(join(out, "failures"));
const save = (name, data) =>
  writeFile(join(out, name), JSON.stringify(data, null, 2) + "\n", {
    flag: "wx",
  });
const start = performance.now();
const summary = {
  seed,
  cases: count,
  feasible: 0,
  infeasible: 0,
  routes: 0,
  failures: 0,
  cp: {
    enabled: values.cp,
    strict: 0,
    partial: 0,
    optimal: 0,
    infeasible: 0,
    unsupported: 0,
    unknown: 0,
  },
};
const logs = [],
  checks = [],
  timings = [];
const verifier = join(root, "scripts/planning/verify_schedule.py");
function flush() {
  if (!checks.length) return;
  const result = spawnSync(python, [verifier], {
    encoding: "utf8",
    timeout: 60000,
    maxBuffer: 4 * 1024 * 1024,
    input: JSON.stringify(checks.map((c) => ({ ...c.problem, mode: c.mode }))),
  });
  if (result.status !== 0) throw Error("offline_cp_sat_failed");
  const replies = JSON.parse(result.stdout);
  assert.equal(replies.length, checks.length);
  for (const [i, { rows, mode, id, route }] of checks.entries()) {
    const r = replies[i];
    const cp = summary.cp;
    cp[mode]++;
    if (r.status === "OPTIMAL") cp.optimal++;
    else if (r.status === "INFEASIBLE") cp.infeasible++;
    else if (r.status === "UNSUPPORTED") cp.unsupported++;
    else cp.unknown++;
    const ok =
      mode === "strict" && rows[0].omitted
        ? r.status === "INFEASIBLE"
        : r.status === "OPTIMAL" &&
          r.proven.every(Boolean) &&
          r.omitted === rows[0].omitted &&
          r.requiredMissing === rows[0].omitted &&
          !r.caution &&
          r.score === rows[0].score &&
          rows.some(
            (row) =>
              Object.keys(row.assignment).length ===
                Object.keys(r.assignment).length &&
              Object.entries(row.assignment).every(
                ([code, at]) => r.assignment[code] === at,
              ),
          );
    logs[id].checks.push({
      route,
      mode,
      status: r.status,
      proven: r.proven,
      stages: r.stages,
      ok,
    });
    if (!ok) logs[id].failure = "cp_disagreement";
  }
  checks.length = 0;
}
for (const f of degreeCases(seed, count)) {
  const started = performance.now();
  const { id, subSeed } = f;
  const record = {
    id,
    seed,
    subSeed,
    scope: "route",
    fixtureHash: createHash("sha256").update(JSON.stringify(f)).digest("hex"),
    checks: [],
  };
  logs.push(record);
  try {
    let route = 0;
    const result = checkDegreeCase(
      f,
      !values.cp
        ? undefined
        : (problem, rows) => {
            for (const mode of ["strict", "partial"])
              checks.push({ problem, rows, mode, id, route });
            route++;
          },
    );
    Object.assign(record, result);
    summary.routes += result.routes;
    summary[result.feasible ? "feasible" : "infeasible"]++;
  } catch (err) {
    record.failure =
      err instanceof assert.AssertionError
        ? err.message.split("\n")[0]
        : "solver_error";
  }
  timings.push(performance.now() - started);
  while (checks.length >= 96) flush();
}
flush();
for (const f of degreeCases(seed, count)) {
  const record = logs[f.id];
  if (record.failure) {
    summary.failures++;
    await save("failures/" + f.id + ".json", { input: f, record });
  }
}
if (values.cp && !summary.failures)
  assert.equal(summary.cp.strict + summary.cp.partial, summary.routes * 2);
const command =
  "node scripts/planning/audit-degree.mjs --seed " +
  seed +
  " --cases " +
  count +
  (values.cp ? " --cp" : "") +
  ' --out "$REPORT_DIR/degree-replay"';
await save("summary.json", summary);
await save("manifest.json", {
  generator: "synthetic-degree-v1",
  node: process.version,
  seed,
  count,
  command,
});
await save("coverage.json", {
  scope: "small synthetic routes",
  modes: [
    "raw enumeration",
    "production",
    "wide",
    ...(values.cp ? ["strict CP-SAT", "partial CP-SAT"] : []),
  ],
  ...summary,
});
await save("skips.json", values.cp ? [] : ["CP-SAT not requested"]);
await save("timings.json", {
  totalMs: performance.now() - start,
  caseMsWithoutPython: timings,
});
await writeFile(
  join(out, "cases.jsonl"),
  logs.map((l) => JSON.stringify(l)).join("\n") + "\n",
  { flag: "wx" },
);
await writeFile(
  join(out, "review.md"),
  "# Synthetic route checks\n\n" +
    summary.failures +
    " failures across " +
    count +
    " cases. " +
    summary.routes +
    " compiled routes. CP-SAT " +
    (values.cp ? "requested." : "not requested.") +
    "\n\nReplay from the repository root with a fresh output directory.\n\n    " +
    command +
    "\n",
  { flag: "wx" },
);
console.log(summary);
if (summary.failures) process.exitCode = 1;
