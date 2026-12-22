import { test } from "node:test";
import assert from "node:assert/strict";
import {
  courseQuery,
  findStudyCourses,
  historicalCourse,
  studySelection,
  supplementCourse,
  availableHours,
} from "../../src/lib/lists/course-finder.ts";
import { studySchema } from "../../src/lib/lists/model.ts";

const scope = { term: "1268", campus: "COL", query: "math1151" };
const row = {
  id: "math",
  termCode: "1268",
  campusCode: "col",
  subject: "MATH",
  catalogNumber: "1151",
  title: "Calculus",
  creditsMin: 5,
  creditsMax: 5,
  attributes: ["GEN Foundation: Mathematical and Quantitative Reasoning"],
  sections: [
    { instructors: [{ name: "Noah Smith", email: "smith.1@osu.edu" }] },
  ],
  evaluation: {
    metrics: [
      { instrument: "SEI", score: 4.2, responseCount: 15, lastTerm: "1248" },
    ],
  },
};
const db = {
  meta: { campus: "COL" },
  catalog: {
    "MATH 1151": {
      seasons: {
        8: { title: "Old calculus", observed: "1258", credits: 4, tags: [] },
      },
      metrics: [
        { instrument: "SSLE", score: 4.5, responseCount: 12, lastTerm: "1258" },
      ],
      peer: { difficulty: 3, reports: 17 },
    },
  },
};
const reference = {
  code: "TEST-BS",
  versionLabel: "AU2026",
  meta: { campus: "COL" },
  variants: [
    {
      degree: [{ tag: "F2", codes: ["MATH 1151"] }],
      requirements: { "MATH 1151": "Foundation" },
    },
  ],
  edges: [["MATH 1151", "MATH 1152"]],
};
const study = {
  campus: "COL",
  program: "TEST-BS",
  versionLabel: "AU2026",
  track: "",
  minimum: 0,
  sources: [],
  assumptions: "",
  versions: [],
};
const search = (
  overrides = {},
  fn = async () => ({ courses: [row], sourceMode: "index" }),
) =>
  findStudyCourses(
    { ...scope, ...overrides },
    fn,
    new AbortController().signal,
  );

test("catalog numbers normalize without stripping suffixes or changing names and instructors", () => {
  assert.equal(courseQuery("  math１１５１ "), "MATH 1151");
  assert.equal(courseQuery("knsfhp 1150.02"), "KNSFHP 1150.02");
  assert.equal(courseQuery("CHEM 1210H"), "CHEM 1210H");
  assert.equal(courseQuery("Ada Lovelace"), "Ada Lovelace");
});
test("current live results win independently of response order and exact code never becomes a neighbor", async () => {
  const seen = [];
  const result = await search({}, async (url) => {
    const u = new URL(url, "https://local.invalid");
    seen.push(u.pathname);
    assert.equal(u.searchParams.get("campus"), "col");
    assert.equal(u.searchParams.get("term"), "1268");
    assert.equal(u.searchParams.get("q"), "MATH 1151");
    return u.pathname.endsWith("/search")
      ? {
          sourceMode: "index",
          courses: [
            { ...row, title: "Stale" },
            { ...row, catalogNumber: "1152" },
          ],
        }
      : {
          sourceMode: "official",
          courses: [
            { ...row, title: "Fresh", creditsMin: 4, creditsMax: 4 },
            { ...row, campusCode: "MNS" },
          ],
        };
  });
  assert.equal(seen.length, 2);
  assert.equal(result.items.length, 1);
  const selected = supplementCourse(result.items[0], db);
  assert.equal(selected.title, "Fresh");
  assert.equal(selected.min, 4);
  assert.deepEqual(selected.instructors, ["Noah Smith"]);
  assert.deepEqual(
    selected.metrics.map((m) => m.instrument),
    ["SEI", "SSLE"],
  );
  assert.equal(selected.difficulty, 3);
  const course = studySelection(selected, 4, scope.term, study, reference);
  assert.deepEqual(course.areas, ["F2"]);
  assert.equal(course.requirement, "Foundation");
  assert.deepEqual(course.next, ["MATH 1152"]);
  assert.equal(course.review, false);
  assert.equal(
    studySelection(
      selected,
      4,
      scope.term,
      { ...study, versionLabel: "AU2023" },
      reference,
    ).requirement,
    "",
  );
  assert.equal(
    studySelection(
      selected,
      4,
      scope.term,
      { ...study, campus: "MNS" },
      reference,
    ).requirement,
    "",
  );
  assert.ok(
    studySchema.safeParse({
      ...study,
      versions: [
        { name: "First", note: "", courses: [course], checks: [], gaps: [] },
      ],
    }).success,
  );
});
test("different term evidence stays historical, never implies an offering in the chosen term", async () => {
  const result = await search({ term: "1298" }, async (url) => {
    if (url.includes("term=")) throw new Error("term missing");
    return { courses: [row], sourceMode: "index" };
  });
  const [hit] = result.items;
  assert.equal(hit.observed, "1268");
  assert.equal(studySelection(hit, 5, "1298", study).review, true);
  assert.equal(studySelection(hit, 5, "1298", study).period, "1298");
  const empty = await search({ campus: "MNS" });
  assert.equal(empty.items.length, 0);
});
test("ranges require a deliberate in-range choice, including a genuine zero credit course", async () => {
  const [hit] = (
    await search({ query: "Noah Smith" }, async () => ({
      courses: [{ ...row, creditsMin: 1, creditsMax: 4 }],
      sourceMode: "index",
    }))
  ).items;
  assert.equal(availableHours(hit, ""), null);
  assert.equal(availableHours(hit, "5"), null);
  assert.equal(availableHours(hit, "2,5"), 2.5);
  assert.equal(availableHours({ ...hit, min: 0, max: 0 }, ""), 0);
  assert.equal(availableHours({ ...hit, min: 0, max: 3 }, "-1"), null);
});
test("unavailable, empty and cancelled requests remain distinct", async () => {
  const unavailable = await search({}, async () => {
    throw new Error("offline");
  });
  assert.equal(unavailable.unavailable, true);
  const empty = await search({}, async () => ({ courses: [] }));
  assert.equal(empty.unavailable, false);
  const stop = new AbortController();
  stop.abort();
  await assert.rejects(
    findStudyCourses(scope, async () => ({ courses: [row] }), stop.signal),
    { name: "AbortError" },
  );
});

test("an exact archive lookup uses matching campus and season, without borrowing another semester's GE tags", () => {
  const records = structuredClone(db);
  records.catalog["MATH 1151"].seasons[8].tags = ["F2"];
  const historical = historicalCourse(scope, records);
  assert.equal(historical.observed, "1258");
  assert.equal(historical.source, "archive");
  assert.deepEqual(historical.areas, ["F2"]);
  assert.equal(historicalCourse({ ...scope, campus: "MNS" }, records), null);
  assert.equal(
    historicalCourse({ ...scope, query: "MATH 1152" }, records),
    null,
  );
  const current = { ...historical, observed: "1268", areas: [] };
  assert.deepEqual(supplementCourse(current, records).areas, []);
});

test("missing same-term GE and assessment data is filled without replacing live credits or teachers", async () => {
  const result = await search({}, async (url) =>
    url.includes("/search")
      ? { sourceMode: "index", courses: [row] }
      : {
          sourceMode: "official",
          courses: [
            {
              ...row,
              creditsMin: 3,
              creditsMax: 3,
              attributes: [],
              evaluation: undefined,
              sections: [{ instructors: [{ name: "Current Lecturer" }] }],
            },
          ],
        },
  );
  assert.equal(result.items.length, 1);
  const [hit] = result.items;
  assert.equal(hit.min, 3);
  assert.deepEqual(hit.areas, ["F2"]);
  assert.deepEqual(hit.instructors, ["Current Lecturer"]);
  assert.equal(hit.metrics[0].instrument, "SEI");
});

test("a superseded search cannot publish a late result", async () => {
  const controller = new AbortController();
  let release;
  const response = new Promise((done) => {
    release = done;
  });
  const result = findStudyCourses(scope, () => response, controller.signal);
  controller.abort();
  release({ courses: [row] });
  await assert.rejects(result, { name: "AbortError" });
});
