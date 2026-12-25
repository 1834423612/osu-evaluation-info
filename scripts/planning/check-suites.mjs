#!/usr/bin/env node
/** Mandatory offline checks. These include the explicit local PostgreSQL 18 rehearsal. */
import { spawnSync } from "node:child_process";
import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const suites = [
  "tests/layout/core-icons.test.mjs",
  "tests/planning/academic-evidence.test.mjs",
  "tests/planning/study-features.test.mjs",
  "tests/planning/study-boundaries.test.mjs",
  "tests/planning/study-explanation.test.mjs",
  "tests/planning/study-adjustments.test.mjs",
  "tests/planning/study-recovery.test.mjs",
  "tests/planning/study-catalog.test.mjs",
  "tests/planning/reference-http.test.mjs",
  "tests/planning/study-draft-move.test.mjs",
  "tests/planning/study-export.test.mjs",
  "tests/planning/study-section-bridge.test.mjs",
  "tests/planning/study-workdays.test.mjs",
  "tests/planning/study-witness.test.mjs",
  "tests/planning/study-rating.test.mjs",
  "tests/planning/study-source-url.test.mjs",
  "tests/planning/study-export-privacy.test.mjs",
  "tests/planning/study-pdf.test.mjs",
  "tests/planning/study-pdf-preview.test.mjs",
  "tests/planning/study-portfolio.test.mjs",
  "tests/planning/study-diff.test.mjs",
  "tests/planning/study-history.test.mjs",
  "tests/planning/reference-history.test.mjs",
  "tests/planning/reference-history.pg18.mjs",
  "tests/planning/study-concurrency.test.mjs",
  "tests/planning/study-risk-graph.test.mjs",
  "tests/planning/visit-policy.test.mjs",
  "tests/planning/rule-resolution.test.mjs",
  "tests/planning/reference-grade-projection.test.mjs",
  "tests/planning/study-replay.test.mjs",
  "tests/planning/study-candidate.test.mjs",
  "tests/planning/waho-infosys-regression.test.mjs",
  "tests/planning/study-sample.test.mjs",
  "tests/planning/study-assessment.test.mjs",
  "tests/planning/study-credit-ledger.test.mjs",
  "tests/planning/study-export-v2.test.mjs",
  "tests/planning/simulation-exact.test.mjs",
  "tests/planning/simulation-audit.test.mjs",
  "tests/planning/simulation-worker.test.mjs",
  "tests/planning/next-term-search.test.mjs",
  "tests/planning/next-term-sections.test.mjs",
  "tests/planning/recommendation-campuses.test.mjs",
  "tests/planning/reference-solver-impact.test.mjs",
  "tests/planning/reference-solver-knowledge.test.mjs",
  "tests/planning/reference-solver-mansfield.test.mjs",
  "tests/planning/reference-solver-oracle.test.mjs",
  "tests/planning/reference-solver-search.test.mjs",
  "tests/planning/reference-cp-sat.test.mjs",
  "tests/planning/knowledge-postgres.test.mjs",
  "tests/planning/knowledge-rules.test.mjs",
  "tests/planning/knowledge.integration.test.mjs",
  "tests/syllabus/workload.test.mjs",
  "tests/analytics/privacy.test.mjs",
  "tests/catalog/browser-transport.test.mjs",
];
if (
  process.argv.length !== 2 ||
  process.env.KNOWLEDGE_PG18_TEST !== "1" ||
  !isAbsolute(process.env.PLANNING_ORTOOLS_PYTHON ?? "") ||
  !existsSync(process.env.PLANNING_ORTOOLS_PYTHON)
) {
  console.error(
    "Provide an absolute PLANNING_ORTOOLS_PYTHON and set KNOWLEDGE_PG18_TEST=1 for the temporary local cluster.",
  );
  process.exit(2);
}
const ids = new Set();
let total = 0;
for (const file of suites) {
  const result = spawnSync(
    process.execPath,
    ["--test", "--test-reporter=tap", file],
    {
      cwd: root,
      encoding: "utf8",
      timeout: 180000,
      maxBuffer: 4 * 1024 * 1024,
    },
  );
  const tap = result.stdout ?? "";
  const count = Number(tap.match(/^# pass (\d+)$/m)?.[1]);
  if (
    result.status !== 0 ||
    !(count > 0) ||
    !/^# skipped 0$/m.test(tap) ||
    !/^# todo 0$/m.test(tap) ||
    !/^# fail 0$/m.test(tap)
  ) {
    console.error("Required suite failed or did not run in full", file);
    process.exitCode = 1;
    continue;
  }
  total += count;
  for (const row of tap.split("\n"))
    if (/^ok \d+ - /.test(row))
      for (const id of row.match(/\b(?:[RM]\d\d|S[123])\b/g) ?? []) ids.add(id);
  console.log(file, count);
}
for (const key of ["S", "R", "M"]) {
  for (let i = 1; i <= (key === "S" ? 3 : 12); i++) {
    const id = key + String(i).padStart(key === "S" ? 1 : 2, "0");
    if (!ids.has(id)) {
      console.error("Missing mandatory case", id);
      process.exitCode = 1;
    }
  }
}
console.log(
  JSON.stringify({ total, ids: [...ids].sort(), passed: !process.exitCode }),
);
