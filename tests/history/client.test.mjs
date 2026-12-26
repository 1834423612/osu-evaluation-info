import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fetchCourseSummary,
  fetchOfferingHistory,
} from "../../src/lib/history/offerings-client.ts";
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
