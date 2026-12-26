import { test } from "node:test";
import { overallGrades } from "../../src/lib/history/overall-grades.ts";
import { gradeSignal, groupMarks } from "../../src/lib/history/grade-signal.ts";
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
test("grade cues use eligible letters only and never soften a large D/E share", () => {
  const check = (marks, reported, expected) => {
    const { kind, count, letters } = gradeSignal(
      groupMarks(marks),
      reported,
      marks.W,
    );
    assert.deepEqual([kind, count, letters], expected);
  };
  check({ A: 29 }, 29, ["small", null, 29]);
  check({ A: 30, E: null }, 30, ["high", 30, 30]);
  check({ A: 26, "A-": 4, "B+": 8, C: 2 }, 40, ["high", 30, 40]);
  check({ A: 29, "B-": 9, C: 2 }, 40, ["typical", 38, 40]);
  check({ A: 30, B: 7, C: 3 }, 40, ["typical", 37, 40]);
  check({ A: 38, C: 2, W: 5 }, 45, ["withdrawals", 5, 40]);
  check({ A: 90, EN: 10 }, 100, ["mixed", null, 90]);
  check({ A: 91, EN: 9 }, 100, ["high", 91, 91]);
  check({ A: 34, "D+": 1, D: 2, E: 3 }, 40, ["low", 6, 40]);
  check({ A: 35, E: 5 }, 40, ["typical", 35, 40]);
  check({ A: 12, B: 14, C: 14, D: 8, E: 4, W: 12, EN: 7 }, 71, ["low", 12, 52]);
  check({ D: 17, E: 3, W: 11 }, 31, ["small", null, 20]);
  check({ W: 30, S: 30, EN: 18 }, 78, ["none", null, 0]);
  check({ A: 35 }, null, ["none", null, 35]);
  check({ A: 35 }, 34, ["none", null, 35]);
  assert.deepEqual(groupMarks({ A: null, B: 0, "C+": 4, EN: 6 }), {
    A: null,
    B: 0,
    C: 4,
    D: null,
    E: null,
  });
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
test("overall shares weight by published A–E volume and actual elapsed seasons", () => {
  const release = (term, a, e, w) =>
    summarizeGrades(
      term,
      ["https://foia.grades.llc/schools/osu/requests/36e4d3bb"],
      [
        [
          ["A", "E", "W"],
          [a, e, w],
        ],
      ],
      a + e + w,
    );
  const recent = release("1264", 40, 0, 11);
  const old = release("1234", 0, 80, 0);
  const oldest = release("1204", 0, 40, 0);
  const noLetters = release("1252", 0, 0, 100);
  assert.equal(overallGrades([recent], "decay"), null);
  assert.equal(overallGrades([recent, noLetters], "decay"), null);
  assert.equal(overallGrades([recent, recent], "decay"), null);
  const series = [recent, noLetters, old, oldest];
  const weighted = overallGrades(series, "decay");
  assert.deepEqual(weighted.bands, { A: 40, B: null, C: null, D: null, E: 50 });
  assert.equal(weighted.signal.letters, 90);
  assert.equal(weighted.signal.kind, "low");
  assert.equal(weighted.n, 160);
  assert.deepEqual(
    weighted.releases.map((r) => r.term),
    ["1264", "1234", "1204"],
  );
  assert.equal(overallGrades(series, "pooled").signal.letters, 160);
  assert.equal(overallGrades(series, "pooled").bands.E, 120);
  assert.equal(old.bands.E, 80, "no mutation of cached summaries");
  const winter = overallGrades(
    [release("1262", 30, 0, 0), release("1258", 0, 30, 0)],
    "decay",
  );
  assert.ok(Math.abs(winter.bands.E - 30 * 2 ** (-1 / 9)) < 1e-9);
  assert.equal(
    overallGrades(
      [release("1262", 60, 0, 30), release("1258", 40, 0, 30)],
      "decay",
    ).signal.kind,
    "mixed",
  );
  assert.equal(
    overallGrades(
      [release("1262", 10, 0, 0), release("1258", 10, 0, 0)],
      "pooled",
    ).signal.kind,
    "small",
  );
});
test("a bad series cannot poison a valid single-term card", async (t) => {
  const code = "MATH 1151";
  const latest = summarizeGrades(
    "1264",
    ["https://foia.grades.llc/schools/osu/requests/43eeb95c"],
    [
      [
        ["A", "D"],
        [40, 10],
      ],
    ],
    50,
  );
  const prior = { ...latest, term: "1258" };
  let gradeSeries;
  t.mock.method(globalThis, "fetch", () =>
    Response.json({
      campus: "COL",
      version: "v",
      courses: [
        {
          code,
          observations: [],
          identity: "unknown",
          gradeSummary: latest,
          gradeSeries,
        },
      ],
    }),
  );
  const get = () =>
    fetchCourseSummary("COL", code, undefined, {
      latestBefore: "1268",
      from: "1242",
    });
  gradeSeries = [latest, prior];
  assert.deepEqual((await get()).gradeSeries, gradeSeries);
  for (gradeSeries of [
    true,
    [],
    [latest],
    [prior, latest],
    [latest, latest],
    [latest, null],
    [{ ...latest, bands: { ...latest.bands, A: 41, D: 9 } }, prior],
    [latest, { ...prior, term: "1268" }],
    [latest, { ...prior, term: "1238" }],
    [latest, { ...prior, reported: 49 }],
    [latest, { ...prior, sources: ["javascript:alert(1)"] }],
  ]) {
    const row = await get();
    assert.equal(row.gradeSeries, undefined);
    assert.deepEqual(row.gradeSummary, latest);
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
