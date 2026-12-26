// Start a local dev server against the verified external v2 import.
import test from "node:test";
import assert from "node:assert/strict";
const url = new URL("/api/catalog/history", process.env.BASE_URL);
assert.equal(url.hostname, "127.0.0.1");
function call(body, signal) {
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
}
const code = "ACCTMIS 2200";
const query = { campus: "MNS", codes: [code], detail: true };
async function read(body) {
  const response = await call(body);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Cache-Control"), /no-store/);
  const text = await response.text();
  assert.doesNotMatch(
    text,
    /grade_doc|class_number|waho_local|BDP|\.xlsx|credential|passwor|student|instructor|source_lines|postgresql:|[0-9]{16}/i,
  );
  return JSON.parse(text);
}
test("bounded public inputs and duplicate course keys", async () => {
  for (const extra of [
    { codes: [] },
    { campus: "XYZ" },
    { codes: ["TEST 1100;"] },
    { codes: [code, "ART 2100"] },
    { through: "1263" },
    { from: "1268", through: "1264" },
    { career: "other" },
    { profile: "BDP" },
    { codes: Array(201).fill(code) },
  ]) {
    assert.equal((await call({ ...query, ...extra })).status, 400);
  }
  assert.equal((await call({ x: "x".repeat(100000) })).status, 413);
  assert.equal(
    (await read({ ...query, codes: [code, code], detail: false })).courses
      .length,
    1,
  );
  const summary = (
    await read({ ...query, detail: false, latestBefore: "1268" })
  ).courses[0].observations;
  assert.equal(summary.length, 1);
  assert.ok(summary[0].term < "1268");
  assert.ok(!("marks" in summary[0]));
});
test("eight autumn records with distinct grade, enrollment and schedule evidence", async () => {
  const [m, c] = await Promise.all([
    read(query),
    read({ ...query, campus: "COL" }),
  ]);
  const fall = m.courses[0].observations.filter(
    (o) => o.term.endsWith("8") && o.term >= "1198" && o.term <= "1268",
  );
  assert.equal(fall.length, 8);
  assert.equal(m.courses[0].coverage.terms, m.courses[0].observations.length);
  assert.ok(m.courses[0].coverage.first <= "1198");
  assert.ok(m.courses[0].coverage.last >= "1268");
  assert.deepEqual(
    fall
      .filter((o) => o.gradeSections)
      .map((o) => o.term)
      .sort(),
    ["1198", "1208", "1218", "1238", "1248"],
  );
  for (const o of fall) {
    assert.equal(o.eariEnrolled, null);
    assert.equal(
      !!o.gradeSections,
      o.sources.some((s) => s.kind === "grade" && s.url.includes("/requests/")),
    );
  }
  const [a, b] = ["1254", "1264"].map((t) =>
    c.courses[0].observations.find((r) => r.term === t),
  );
  assert.deepEqual(
    [
      a.reportedTotal,
      a.eariEnrolled,
      b.reportedTotal,
      b.eariEnrolled,
      b.gradeSections,
      b.eariSections,
    ],
    [33, 39, 59, 59, 1, 2],
  );
  assert.equal(
    b.sources.find((s) => s.kind === "grade").url,
    "https://foia.grades.llc/schools/osu/requests/43eeb95c",
  );
  assert.ok(
    b.sources.some((s) => s.kind === "eari" && s.url.endsWith("strm=1264")),
  );
});
test("as-of, inference, identity and recovery", async () => {
  const course = async (extra) =>
    (await read({ ...query, ...extra })).courses[0];
  assert.equal(
    (await course({ asOf: "2011-01-01T00:00:00Z" })).observations.length,
    0,
  );
  assert.equal(
    (await course({ codes: ["NODATA 1000"] })).observations.length,
    0,
  );
  const raw = await course({ campus: "COL" });
  assert.ok(
    raw.observations.some(
      (x) => x.inferred && x.originalTerm === "1208" && x.term === "1202",
    ),
  );
  const strict = await course({ campus: "COL", excludeInferred: true });
  assert.ok(!strict.observations.some((x) => x.inferred));
  assert.ok(
    strict.observations.some((x) => x.term === "1208" && x.gradeSections > 0),
  );
  const req = {
    detail: false,
    career: "UGRD",
    through: "1268",
    identities: [{ code, courseId: "147656", offering: "3" }],
  };
  assert.equal((await course(req)).identity, "matched");
  assert.equal(
    (
      await call({
        ...query,
        ...req,
        publication: "00000000-0000-4000-8000-000000000000",
      })
    ).status,
    503,
  );
  assert.notEqual(
    (
      await course({
        ...req,
        identities: [{ code, courseId: "147656", offering: "1" }],
      })
    ).identity,
    "matched",
  );
  const controller = new AbortController();
  const pending = call(query, controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.ok((await course({})).observations.length);
});
test("a partially reported class count is not a precise total", async () => {
  const result = await read({
    ...query,
    campus: "NWK",
    codes: ["EDUTL 5191.01"],
  });
  const fall = result.courses[0].observations.find((r) => r.term === "1238");
  assert.equal(fall.listedSections, 7);
  assert.equal(fall.schedulePositive, 6);
  assert.equal(fall.scheduleEnrolled, null);
});
