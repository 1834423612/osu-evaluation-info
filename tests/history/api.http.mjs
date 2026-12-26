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
test("compact results keep the grade term, campus and publication scope separate", async () => {
  const batch = (campus, latestBefore) =>
    read({
      campus,
      latestBefore,
      codes: [code, "MATH 1151", "NODATA 1000"],
    });
  const [business, math, missing] = (await batch("COL", "1272")).courses;
  assert.ok(
    math.gradeSummary,
    "a prior release is available even when the last offering has no grades",
  );
  assert.equal(math.gradeSummary.term, "1264");
  assert.equal(math.gradeSummary.reported, 71);
  assert.equal(math.gradeSummary.withdrawals, 12);
  assert.equal(business.gradeSummary.withdrawals, 4);
  assert.equal(business.gradeSummary.reported, 59);
  assert.equal(missing.gradeSummary, undefined);
  assert.equal(math.observations.length, 1);
  assert.ok(!("marks" in math.observations[0]));
  assert.ok(!("marks" in math.gradeSummary));
  assert.match(
    math.gradeSummary.sources[0],
    /grades\.llc\/schools\/osu\/requests\//,
  );
  const older = (await batch("COL", "1262")).courses[1].gradeSummary;
  assert.equal(older.term, "1258");
  assert.equal(older.withdrawals, null);
  assert.equal(older.includesW, false);
  const region = (await batch("MNS", "1264")).courses[1].gradeSummary;
  assert.equal(region.term, "1262");
  assert.equal(region.reported, 18);
  assert.equal(region.includesW, true);
  assert.equal(region.withdrawals, null);
  const allTerms = await read({
    campus: "COL",
    codes: [code],
    through: "1272",
  });
  assert.equal(allTerms.courses[0].gradeSummary, undefined);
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
test("course and byte limits are inclusive and never cache failures", async () => {
  const codes = Array.from({ length: 200 }, (_, i) => "NOEXIST " + (3000 + i));
  const result = await read({ campus: "COL", codes, latestBefore: "1272" });
  assert.deepEqual(
    result.courses.map((row) => row.code),
    codes,
  );
  for (const body of [
    { ...query, codes: [...codes, "NOEXIST 4200"], detail: false },
    { ...query, codes: ["TEST 7000.1000"] },
  ]) {
    const res = await call(body);
    assert.equal(res.status, 400);
    assert.match(res.headers.get("Cache-Control"), /no-store/);
  }
  const exact = JSON.stringify(query).padEnd(48 * 1024);
  for (const [body, status] of [
    [exact, 200],
    [exact + " ", 413],
  ]) {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });
    assert.equal(r.status, status);
    assert.match(r.headers.get("Cache-Control"), /no-store/);
    await r.arrayBuffer();
  }
  const stale = await call({
    ...query,
    publication: "00000000-0000-4000-8000-000000000000",
  });
  assert.equal(stale.status, 503);
  assert.deepEqual(await stale.json(), { error: "history_unavailable" });
  assert.match(stale.headers.get("Cache-Control"), /no-store/);
  const variants = ["TEST 7000.1", "TEST 7000.10"];
  const details = await Promise.all(
    variants.map((item) => read({ ...query, codes: [item, item] })),
  );
  assert.deepEqual(
    details.map((x) => x.courses[0].code),
    variants,
  );
  const both = await read({
    campus: "MNS",
    codes: [...variants, variants[0]],
    latestBefore: "1272",
  });
  assert.deepEqual(
    both.courses.map((x) => x.code),
    variants,
  );
});
