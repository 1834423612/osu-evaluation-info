import { test } from "node:test";
import { summarizeGrades } from "../../src/lib/history/grade-summary.ts";
import { gradeMeaning } from "../../src/lib/history/grade-labels.ts";
import assert from "node:assert/strict";
import {
  fetchCourseSummary,
  fetchOfferingHistory,
} from "../../src/lib/history/offerings-client.ts";
test("both languages distinguish the full set of published grade labels", () => {
  const labels = [
    "A",
    "A-",
    "B",
    "B-",
    "B+",
    "C",
    "C-",
    "C+",
    "D",
    "D+",
    "E",
    "EN",
    "I",
    "IX",
    "P",
    "PA",
    "S",
    "U",
    "UEN",
    "W",
    "NEN",
    "NP",
    "No Grade",
  ];
  for (const locale of ["en", "zh"]) {
    for (const code of labels) {
      assert.notEqual(
        gradeMeaning(code, locale),
        gradeMeaning("?", locale),
        code,
      );
      assert.ok(gradeMeaning(code, locale).length > 0);
    }
    assert.equal(
      gradeMeaning("constructor", locale),
      gradeMeaning("?", locale),
    );
    assert.notEqual(gradeMeaning("P", locale), gradeMeaning("PA", locale));
    assert.notEqual(gradeMeaning("W", locale), gradeMeaning("EN", locale));
  }
  assert.match(gradeMeaning("P", "en"), /progress/i);
  assert.match(gradeMeaning("NEN", "zh"), /PA.*NP/);
  assert.match(gradeMeaning("UEN", "zh"), /S.*U/);
  assert.match(gradeMeaning("IX", "zh"), /延期/);
  assert.match(gradeMeaning("No Grade", "zh"), /未/);
});
test("grouped mark counts keep A–E, W, mixed labels and missing cells distinct", () => {
  const url = "https://foia.grades.llc/schools/osu/requests/43eeb95c";
  const summary = summarizeGrades(
    "1264",
    [url],
    [
      [
        ["A", "A-", "B+", "C", "D", "E", "EN", "W", "S"],
        [6, 2, 1, null, 0, 1, 2, 4, 12],
      ],
      [
        ["A", "B-", "D+", "W"],
        [1, 7, 3, null],
      ],
    ],
    39,
  );
  assert.deepEqual(summary, {
    term: "1264",
    sources: [url],
    sections: 2,
    reported: 39,
    bands: { A: 9, B: 8, C: null, D: 3, E: 1 },
    withdrawals: 4,
    includesW: true,
    other: 14,
    otherLabels: ["EN", "S"],
  });
  const old = summarizeGrades(
    "1258",
    [url],
    [
      [
        ["A", "D", "E"],
        [10, 0, null],
      ],
    ],
    10,
  );
  assert.equal(old.bands.D, 0);
  assert.equal(old.bands.E, null);
  assert.equal(old.includesW, false);
  assert.equal(old.withdrawals, null);
  assert.equal(old.other, null);
  assert.equal(
    summarizeGrades(
      "1262",
      [url],
      [
        [
          ["EN", "W"],
          [10, 0],
        ],
      ],
      10,
    ).withdrawals,
    0,
  );
  assert.equal(
    summarizeGrades(
      "1262",
      [url],
      [
        [
          ["EN", "W"],
          [10, 0],
        ],
      ],
      10,
    ).bands.E,
    null,
  );
  assert.equal(summarizeGrades("1262", [url], [[["A"], [10]]], 11), undefined);
  assert.equal(summarizeGrades("1262", [url], [[["A"], [5]]], 5), undefined);
  assert.equal(
    summarizeGrades("1262", [url], [[["A", "W"], [10]]], 10),
    undefined,
  );
  assert.equal(
    summarizeGrades(
      "1262",
      [url],
      [
        [
          ["A", "W"],
          [11, -1],
        ],
      ],
      10,
    ),
    undefined,
  );
});
test("cards share a campus batch, deduplicate keys and independently cancel", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (path, init) => {
    assert.equal(path, "/api/catalog/history");
    const q = JSON.parse(init.body);
    calls.push(q);
    return Response.json({
      version: "v2",
      campus: q.campus,
      courses: q.codes.map((code) => ({
        code,
        identity: "unknown",
        observations: [],
      })),
    });
  });
  const cancel = new AbortController();
  const a = fetchCourseSummary("COL", "ART 2100", cancel.signal);
  const b = fetchCourseSummary("COL", "ART 2100");
  const c = fetchCourseSummary("COL", "CHEM 1210");
  const d = fetchCourseSummary("MNS", "ART 2100");
  cancel.abort();
  await assert.rejects(a, { name: "AbortError" });
  assert.deepEqual(
    (await Promise.all([b, c, d])).map((x) => x.code),
    ["ART 2100", "CHEM 1210", "ART 2100"],
  );
  assert.deepEqual(
    calls.map((q) => [q.campus, q.codes]),
    [
      ["COL", ["ART 2100", "CHEM 1210"]],
      ["MNS", ["ART 2100"]],
    ],
  );
});
test("the 200-code bound counts courses rather than duplicate consumers", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (_, init) => {
    const q = JSON.parse(init.body);
    calls.push(q.codes);
    return Response.json({
      version: "v2",
      campus: q.campus,
      courses: q.codes.map((code) => ({
        code,
        identity: "unknown",
        observations: [],
      })),
    });
  });
  const codes = Array.from({ length: 201 }, (_, i) => "ART " + (1000 + i));
  const pending = [...codes, ...codes].map((code) =>
    fetchCourseSummary("COL", code, undefined, { latestBefore: "1272" }),
  );
  const result = await Promise.all(pending);
  assert.deepEqual(
    result.map((x) => x.code),
    [...codes, ...codes],
  );
  assert.deepEqual(
    calls.map((x) => x.length),
    [200, 1],
  );
  assert.deepEqual(calls.flat(), codes);
});
test("an optional summary with a bad source, total or term cannot replace a valid observation", async (t) => {
  const code = "ART 2100";
  const brief = summarizeGrades(
    "1262",
    ["https://foia.grades.llc/schools/osu/requests/36e4d3bb"],
    [
      [
        ["A", "E", "W"],
        [10, 0, 2],
      ],
    ],
    12,
  );
  let gradeSummary;
  t.mock.method(globalThis, "fetch", () =>
    Response.json({
      campus: "COL",
      version: "v2",
      courses: [
        {
          code,
          identity: "unknown",
          observations: [{ term: "1264", evidence: "enrolled" }],
          gradeSummary,
        },
      ],
    }),
  );
  const get = (latestBefore) =>
    fetchCourseSummary("COL", code, undefined, { latestBefore });
  gradeSummary = brief;
  assert.deepEqual((await get("1268")).gradeSummary, brief);
  assert.equal((await get(undefined)).gradeSummary, undefined);
  for (const bad of [
    { reported: 11 },
    { bands: null },
    { sources: ["javascript:alert(1)"] },
    { otherLabels: "I" },
    { term: "1268" },
    { term: "1265" },
    { withdrawals: -1 },
    { includesW: false },
  ]) {
    gradeSummary = { ...brief, ...bad };
    const course = await get("1268");
    assert.equal(course.gradeSummary, undefined);
    assert.equal(course.observations[0].term, "1264");
  }
});
test("transport failure, missing rows or wrong campus never read as absence", async (t) => {
  const q = { campus: "MNS", codes: ["ART 2100"] };
  let result;
  t.mock.method(globalThis, "fetch", async () => result);
  for (result of [
    new Response(null, { status: 503 }),
    Response.json({ campus: "MNS", version: "v", courses: [] }),
    Response.json({
      campus: "COL",
      version: "v",
      courses: [{ code: q.codes[0], observations: [] }],
    }),
  ])
    await assert.rejects(fetchOfferingHistory(q));
});
