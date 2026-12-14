import assert from "node:assert/strict";
import test from "node:test";
import { emptyPlan } from "../../src/lib/planning/model.ts";
import { addPlanningCourse } from "../../src/lib/planning/workspace.ts";
import { readReference } from "../../src/lib/planning/reference-http.ts";
import { extendWorkload } from "../../src/lib/planning/reference-workload.ts";
import { referenceEdition } from "../../src/lib/planning/reference-model.ts";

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
