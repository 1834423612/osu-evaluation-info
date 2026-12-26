import assert from "node:assert/strict";
import test from "node:test";
import { emptyPlan } from "../../src/lib/planning/model.ts";
import { addPlanningCourse } from "../../src/lib/planning/workspace.ts";
import { readReference } from "../../src/lib/planning/reference-http.ts";
import { extendWorkload } from "../../src/lib/planning/reference-workload.ts";
import { referenceEdition } from "../../src/lib/planning/reference-model.ts";
import { fixture, record } from "./reference-fixtures.mjs";
import { loadStudyCatalog } from "../../src/lib/planning/study-catalog.ts";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import { buildCreditLedger } from "../../src/lib/planning/study-credit-ledger.ts";
import { studyExportV2 } from "../../src/lib/planning/study-export-v2.ts";
import { campusIndex } from "../../src/lib/planning/study-campus.ts";

const catalog = {
  programId: 918,
  versionId: 30392,
  edition: referenceEdition,
  publication: "pub",
  publishedAt: "2026-12-13T00:00:00Z",
  campus: "COL",
  status: "published",
  terms: ["1272"],
  offerings: [],
};
const plan = addPlanningCourse(
  emptyPlan(),
  { subject: "ART", number: "2555" },
  "Spring2027",
  () => crypto.randomUUID(),
);
const offering = {
  campus: "COL",
  term: "1272",
  code: "ART 2555",
  courseId: "1",
  offering: "1",
  title: "Photography",
  status: "fixed",
  career: "Undergraduate",
  verifiedRules: true,
  min: 3,
  max: 3,
  credits: 3,
  fetchedAt: "2026-12-13T00:00:00Z",
  rules: [],
};
const load = {
  edition: referenceEdition,
  campus: "COL",
  term: "1272",
  career: "UGRD",
  publication: "pub",
  offerings: [offering, { ...offering, code: "OTHER 1000" }],
};

function scheduled(status, credits = null) {
  const f = fixture(
    { children: ["BIOL 1200"] },
    { terms: ["1272"], options: { count: 1, limit: 5 } },
  );
  f.catalog.offerings[0].tags = [];
  record(f, "ART 2555", status, "Spring2027", credits);
  return f;
}
function assertTotal(f, hours) {
  const before = structuredClone(f.plan);
  const result = solveReference(f);
  const row = result.terms[0];
  const ledger = buildCreditLedger(f, result);
  const exported = studyExportV2(f, result, "en").terms[0];
  const prior = exported.courses.find((r) => r.code === "ART 2555");
  assert.equal(prior.credits, hours);
  assert.equal(
    ledger.occurrences.find((r) => r.code === "ART 2555").hours,
    hours,
  );
  assert.equal(prior.estimatedHours, null);
  if (hours === null) {
    assert.equal(row.blocked, true);
    assert.equal(ledger.projected, null);
  } else {
    assert.equal(row.locked, hours);
    assert.equal(ledger.known, row.knownCredits);
    assert.equal(exported.knownCredits, row.knownCredits);
  }
  assert.deepEqual(f.plan, before);
  return { result, prior };
}
test("missing in-progress hours use the exact live fixed units in the solver, ledger and download", () => {
  const f = scheduled("in-progress");
  f.catalog.offerings.push(liveOffering());
  assertTotal(f, 3);
  f.plan.semesters[0].courses[0].credits = 4;
  assert.equal(assertTotal(f, 4).result.terms[0].blocked, true);
  f.plan.semesters[0].courses[0].credits = null;
  f.catalog.offerings.push({ ...liveOffering(), offering: "2" });
  assertTotal(f, null);
});

function liveOffering() {
  return { ...offering, tags: [] };
}

test("term-scoped reference units fill only existing work, never an offering, rule match or earned credit", async () => {
  for (const status of ["planned", "in-progress"]) {
    const f = scheduled(status);
    const catalog = f.catalog;
    const calls = [];
    const refreshed = await loadStudyCatalog(
      f.tree,
      "COL",
      [],
      new AbortController().signal,
      async (url, init) => {
        calls.push(url);
        assert.equal(init.credentials, "omit");
        assert.equal(init.referrerPolicy, "no-referrer");
        return Response.json(
          url.includes("view=workload")
            ? {
                ...load,
                publication: catalog.publication,
                offerings: catalog.offerings,
                referenceHours: { "ART 2555": 3 },
              }
            : catalog,
        );
      },
    );
    assert.equal(calls.length, 2);
    assert(!calls.join(" ").includes("2555"));
    Object.assign(f, refreshed);
    const { result, prior } = assertTotal(f, 3);
    assert.equal(prior.observedTerm, null);
    assert.equal(result.picks.length, 0);
    assert.equal(buildCreditLedger(f, result).earned, 0);
    const index = campusIndex(f);
    assert.equal(index.at("ART 2555", "1272", "COL"), undefined);
    assert.deepEqual(index.candidates("ART 2555", "1272"), []);
    if (status === "planned") {
      assert.equal(prior.needsReview, true);
      assert.equal(
        result.matches.some((r) => r.code === "ART 2555"),
        false,
      );
    }
  }
});
test("unknown, conflicting and out-of-scope workload stays unknown", () => {
  for (const mutate of [
    (f) => (f.catalog.referenceHours[0].term = "1268"),
    (f) => (f.catalog.referenceHours[0].campus = "MNS"),
    (f) => (f.catalog.referenceHours[0].career = "GRAD"),
    (f) => (f.catalog.referenceHours[0].hours = { "ART 2555.01": 3 }),
    (f) => (f.catalog.referenceHours[0].hours = { "ART 2555": -3 }),
    (f) =>
      f.catalog.offerings.push({
        ...liveOffering(),
        status: "variable",
        credits: null,
        min: 1,
        max: 4,
      }),
    (f) =>
      f.catalog.offerings.push({
        ...liveOffering(),
        status: "inactive",
        credits: null,
      }),
    (f) => (f.plan.semesters[0].courses[0].status = "completed"),
    (f) => (f.plan.semesters[0].courses[0].credits = 4),
    (f) =>
      (f.plan.semesters[0].courses[0].studySuggestion = {
        kind: "season",
        term: "Spring2027",
        observedTerm: "1262",
      }),
  ]) {
    const f = scheduled("planned");
    f.catalog.referenceHours = [
      { term: "1272", campus: "COL", career: "UGRD", hours: { "ART 2555": 3 } },
    ];
    mutate(f);
    assertTotal(f, null);
  }
  const f = scheduled("planned");
  f.catalog.referenceHours = [
    { term: "1272", campus: "COL", career: "UGRD", hours: { "ART 2555": 3 } },
  ];
  const [c] = f.plan.semesters[0].courses;
  c.kind = "placeholder";
  assert.equal(campusIndex(f).existingHours(c, "1272", "COL"), null);
  assert(
    !studyExportV2(f, solveReference(f), "en").terms[0].courses.some(
      (r) => r.code === "ART 2555",
    ),
  );
});
test("existing work is resolved locally using public term data alone", async () => {
  const requests = [];
  const read = async (url, init) => {
    requests.push(url);
    assert.equal(init.credentials, "omit");
    assert.equal(init.referrerPolicy, "no-referrer");
    assert.equal(init.body, undefined);
    return Response.json(load);
  };
  const signal = new AbortController().signal;
  const first = await extendWorkload(catalog, "UGRD", plan, signal, read);
  assert.deepEqual(requests, [
    "/api/planning/reference?view=workload&campus=COL&term=1272&career=UGRD",
  ]);
  assert.deepEqual(first.offerings, [offering]);
  assert.deepEqual(catalog.offerings, []);
  assert.deepEqual(
    await extendWorkload(first, "UGRD", plan, signal, read),
    first,
  );
  assert.deepEqual(
    await extendWorkload(catalog, "UGRD", emptyPlan(), signal, read),
    catalog,
  );
  assert.equal(requests.length, 1);
});
test("a different publication, campus, term, version or career cannot contribute load", async () => {
  for (const change of [
    { campus: "MNS" },
    { career: "GRAD" },
    { publication: "new" },
    { term: "1268" },
    { edition: "other" },
    { offerings: [{ ...offering, career: "Graduate" }] },
  ]) {
    const data = await extendWorkload(
      catalog,
      "UGRD",
      plan,
      new AbortController().signal,
      async () => Response.json({ ...load, ...change }),
    );
    assert.equal(data.offerings.length, 0);
  }
  const error = await extendWorkload(
    catalog,
    "UGRD",
    plan,
    new AbortController().signal,
    async () => {
      throw Error("offline");
    },
  );
  assert.equal(error.offerings.length, 0);
  await assert.rejects(
    extendWorkload(catalog, "UGRD", plan, AbortSignal.abort(), async () =>
      Response.json(load),
    ),
  );
});
test("only bounded public workload identifiers are valid", async () => {
  const input =
    "https://example.invalid/api/planning/reference?view=workload&campus=COL&term=1272&career=UGRD";
  const run = (url) =>
    readReference(new Request(url), () => ({
      workload: async (campus, term, career) => ({ campus, term, career }),
    }));
  const response = await run(input);
  assert.deepEqual(await response.json(), {
    campus: "COL",
    term: "1272",
    career: "UGRD",
  });
  assert.equal(response.headers.get("cache-control"), "no-store");
  for (const u of [
    input + "&plan=x",
    input + "&term=1278",
    input.replace("1272", "1273"),
    input.replace("UGRD", "all"),
    input.replace("COL", "XYZ"),
  ]) {
    assert.equal((await run(u)).status, 400);
  }
});
