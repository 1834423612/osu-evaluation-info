import assert from "node:assert/strict";
import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import {
  projectSimulations,
  publicFile,
  serializeSimulations,
} from "../../scripts/planning/generate-simulated-examples.mjs";
import {
  simulationSchema,
  simulationTerms,
} from "../../src/components/planning/simulated-schema.ts";

const frozen = new URL("./study-examples.json", import.meta.url);

test("planning logic stays independent of simulated schedules and their source", async () => {
  const root = new URL("../../src/lib/planning/", import.meta.url);
  for (const file of await readdir(root)) {
    if (!file.endsWith(".ts")) continue;
    const source = await readFile(new URL(file, root), "utf8");
    assert.ok(
      !/["'`][^"'`\n]*(?:ai-examples-au26|study-examples\.json|simulated-(?:examples|schema))/.test(
        source,
      ),
      file,
    );
  }
});

function synthetic() {
  const row = {
    id: 1,
    code: "TEST-BA",
    title: "Test Program",
    college: "Arts and Sciences",
    version: 22,
    versionLabel: "AU2024",
    track: "Sample path",
    trackZh: "示例方向",
    assumptions: "Assume placement.",
    assumptionsZh: "假定分级已通过。",
    terms: Array.from({ length: 8 }, (_, i) => ["TEST " + (1200 + i)]),
    units: Array.from({ length: 8 }, () => [3]),
    sources: ["https://test.osu.edu/program"],
    privateNote: "private",
    edges: [1, 2],
    milestones: [["TEST 1201", 1]],
    minimum: 121,
    scenario: { tracks: { optional: true } },
    sample: "development",
    awards: 20,
  };
  return {
    edition: "20261212-r02",
    publishedAt: "2026-12-14T02:14:21.802Z",
    cases: [row],
  };
}

test("the public artifact matches the full frozen schema without exposing grading or cohort fields", async () => {
  const raw = JSON.parse(await readFile(frozen, "utf8"));
  const output = await readFile(publicFile, "utf8");
  const projected = projectSimulations(raw);
  assert.equal(projected.programs.length, 30);
  assert.ok(simulationSchema.safeParse(JSON.parse(output)).success);
  // Compare only a boolean so a stale artifact cannot print any schedules.
  assert.ok(
    output === (await serializeSimulations(raw)),
    "Refresh the static gallery using generate-simulated-examples.mjs",
  );
  assert.ok(projected.programs.every((p) => p.terms.length === 8));
  assert.equal(simulationTerms.length, 8);
});

test("the IS simulation opens by public program id and pairs the exact course suffix with its sample units", async () => {
  const { programs } = JSON.parse(await readFile(publicFile, "utf8"));
  const p = programs.find((p) => p.id === 918);
  assert.equal(p.code, "INFOSYS-BS");
  assert.ok(
    p.terms[0].some(
      ([code, hours]) => code === "ENGLISH 1110.01" && hours === 3,
    ),
  );
  assert.ok(
    p.terms[3].some(([code, hours]) => code === "MATH 2366" && hours === 2),
  );
  assert.match(p.assumptionsZh, /哥伦布/);
  assert.ok(p.sources.some((s) => s.startsWith("https://fisher.osu.edu/")));
});

test("only display fields survive the projection and a practicum stays reserved", () => {
  const input = synthetic();
  input.cases[0].terms[1] = ["@TEST 4189 concurrent practicum I|2.5"];
  input.cases[0].units[1] = [2.5];
  const value = projectSimulations(input);
  const p = value.programs[0];
  assert.deepEqual(p.terms[1], [["TEST 4189", 2.5, "reserved"]]);
  assert.deepEqual(p.terms[0], [["TEST 1200", 3]]);
  assert.deepEqual(Object.keys(p).sort(), [
    "assumptions",
    "assumptionsZh",
    "code",
    "college",
    "id",
    "sources",
    "terms",
    "title",
    "track",
    "trackZh",
    "version",
    "versionLabel",
  ]);
  assert.ok(!JSON.stringify(value).includes("private"));
  assert.equal(
    input.cases[0].terms[1][0],
    "@TEST 4189 concurrent practicum I|2.5",
  );
});

test("units drift, unsafe sources, public identifiers with credentials and private detail fail closed", () => {
  for (const mutate of [
    (row) => row.terms.pop(),
    (row) => row.units[0].push(3),
    (row) => (row.units[0][0] = -1),
    (row) => (row.terms[0][0] = "@TEST 4189 practicum|4"),
    (row) => (row.terms[0][0] = "TEST 1234.XX"),
    (row) => (row.sources = ["javascript:alert('x')"]),
    (row) => (row.sources = ["https://osu.edu.bad.test/"]),
    (row) => (row.sources = ["https://user:secret@osu.edu/"]),
    (row) => (row.sources = ["https://osu.edu/?token=secret"]),
    (row) => (row.assumptions = "person@example.com"),
  ]) {
    const f = synthetic();
    mutate(f.cases[0]);
    assert.throws(() => projectSimulations(f));
  }
  const dup = synthetic();
  dup.cases.push(dup.cases[0]);
  assert.throws(() => projectSimulations(dup));
  const value = projectSimulations(synthetic());
  value.programs[0].edges = [];
  assert.equal(simulationSchema.safeParse(value).success, false);
});
