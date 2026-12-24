import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { externalFolder } from "./rehearse.mjs";
import { coverage } from "./directory.mjs";
import { hash } from "./release.mjs";
import { parseRule } from "../../../src/lib/planning/knowledge.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const official = resolve(root, "tests/planning/knowledge");
function run(command, args, suite) {
  const start = performance.now();
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    timeout: 120000,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      PYTHONDONTWRITEBYTECODE: "1",
      PLANNING_SCHEMA: "osu_planning_dev",
    },
  });
  const text = result.stdout + "\n" + result.stderr;
  const passed = Number(
    text.match(/^# pass (\d+)/m)?.[1] ??
      text.match(/^Ran (\d+) tests?/m)?.[1] ??
      0,
  );
  const skipped = Number(
    text.match(/^# skipped (\d+)/m)?.[1] ??
      text.match(/skipped=(\d+)/)?.[1] ??
      0,
  );
  const observed = [
    ...new Set(
      text.match(/K(?:0[1-9]|1[0-4])(?!\d)/gi)?.map((x) => x.toUpperCase()),
    ),
  ];
  return {
    suite,
    command: [command === process.execPath ? "node" : command, ...args].join(
      " ",
    ),
    exit: result.status,
    passed,
    skipped,
    observed,
    elapsedMs: Math.round(performance.now() - start),
  };
}

export async function audit({ fixtures = official, out, sourceId, college }) {
  if ((await realpath(fixtures)) !== (await realpath(official)))
    throw Error("Use the checked-in synthetic fixtures only");
  if (
    (sourceId !== undefined && !/^[a-zA-Z0-9.-]{1,100}$/.test(sourceId)) ||
    (college !== undefined && !/^[A-Za-z &-]{1,90}$/.test(college))
  )
    throw Error("Invalid index filter");
  const folder = await externalFolder(out);
  const save = async (name, value) =>
    writeFile(
      resolve(folder, name),
      typeof value === "string" ? value : JSON.stringify(value, null, 2) + "\n",
      { flag: "wx", mode: 0o600 },
    );
  const ledger = await coverage({ sourceId, college });
  const gold = JSON.parse(
    await readFile(resolve(official, "gold.json"), "utf8"),
  );
  const fixture = JSON.parse(
    await readFile(resolve(official, "registry.json"), "utf8"),
  );
  const cases = [];
  const counts = { valid: 20, invalid: 20, ambiguous: 10 };
  for (const [type, minimum] of Object.entries(counts)) {
    if (new Set(gold[type]).size < minimum)
      throw Error("Insufficient independent expression fixtures");
    for (const [ordinal, text] of gold[type].entries()) {
      const span = hash(text);
      let accepted = false,
        located = false;
      try {
        const rule = parseRule(text, ["TEST"], { scope: fixture.scope, span });
        accepted = true;
        located = rule.span === span;
      } catch {
        /* Unsupported expressions remain pending. */
      }
      const expected = type === "valid";
      cases.push({
        caseId: type + "-" + ordinal,
        scope: "synthetic-grammar",
        fixtureHash: span,
        expected,
        accepted,
        located,
        result:
          accepted === expected && (!accepted || located) ? "pass" : "fail",
      });
    }
  }
  const suites = [
    run(
      process.execPath,
      [
        "--test",
        "--test-reporter=tap",
        "tests/planning/knowledge-rules.test.mjs",
        "tests/planning/knowledge.integration.test.mjs",
        "tests/syllabus/workload.test.mjs",
      ],
      "node",
    ),
    run(
      "python3",
      [
        "-m",
        "unittest",
        "discover",
        "-s",
        "tests/planning",
        "-p",
        "test_sync.py",
        "-v",
      ],
      "python",
    ),
  ];
  const failed = cases.filter((c) => c.result === "fail");
  const ids = Array.from(
    { length: 14 },
    (_, i) => "K" + String(i + 1).padStart(2, "0"),
  );
  const missing = ids.filter(
    (id) => !suites.some((s) => s.observed.includes(id)),
  );
  const accepted = cases.filter((c) => c.accepted);
  const tp = accepted.filter((c) => c.expected).length;
  const valid = cases.filter((c) => c.expected).length;
  const summary = {
    mode: "offline",
    expressionCount: cases.length,
    accepted: accepted.length,
    failures: failed.length,
    unknown: cases.length - accepted.length,
    precision: [tp, accepted.length],
    recall: [tp, valid],
    evidenceLocated: [
      accepted.filter((c) => c.located).length,
      accepted.length,
    ],
    approvedPublic: 0,
    sourceCount: ledger.ledger.length,
    programCount: ledger.programCount,
    collegeCount: ledger.collegeCount,
    officialColleges: ledger.officialColleges.length,
    campusSummary: ledger.campusSummary,
    unverifiedProgramCampusPairs: ledger.matrix.length,
    missing,
    suites,
  };
  await mkdir(resolve(folder, "failures"));
  for (const item of failed)
    await save("failures/" + item.caseId + ".json", item);
  await save("summary.json", summary);
  await save("coverage.json", ledger);
  await save("manifest.json", {
    node: process.version,
    fixtureHash: hash(fixture),
    goldHash: hash(gold),
    indexDigest: ledger.indexDigest,
    expected: ids,
    synthetic: true,
  });
  await save(
    "cases.jsonl",
    cases.map((row) => JSON.stringify(row)).join("\n") + "\n",
  );
  await save("skips.json", [
    "No real academic claims approved",
    "Network and production excluded",
    "PostgreSQL 18 has a separate opt-in test",
  ]);
  await save(
    "timings.json",
    suites.map(({ suite, elapsedMs }) => ({ suite, elapsedMs })),
  );
  await save(
    "review.md",
    [
      "# Academic evidence review",
      "",
      "The directory measures public discovery. Every program and campus pairing still requires review.",
      "Expression coverage uses synthetic fields only. Unrecognized conditions stay pending.",
      "",
      "Unmapped programs " +
        ledger.unmapped.length +
        ". Restricted leads " +
        ledger.restricted.length +
        ". Orphan URLs " +
        ledger.orphan.length +
        ".",
      "Required IDs missing " + missing.length + ".",
    ].join("\n") + "\n",
  );
  console.log(JSON.stringify(summary));
  if (
    failed.length ||
    missing.length ||
    suites.some((s) => s.exit !== 0 || s.skipped || !s.passed)
  )
    throw Error("Offline audit incomplete");
  return summary;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const { values } = parseArgs({
    options: {
      offline: { type: "boolean" },
      fixtures: { type: "string" },
      out: { type: "string" },
      college: { type: "string" },
      "source-id": { type: "string" },
    },
  });
  if (!values.offline) throw Error("Use --offline");
  await audit({ ...values, sourceId: values["source-id"] });
}
