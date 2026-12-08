import test from "node:test";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import {
  applyAcademicCalendar,
  loadSources,
} from "../../scripts/calendar/sync.mjs";

test("calendar sync is atomic, idempotent, and retains verified content only for unchanged Registrar identities", async () => {
  const db = new PGlite();
  const schema = "osu_planning_test";
  const day = {
    id: "7",
    date: "2027-01-01",
    end: "2027-01-01",
    title: "New Year's Day; offices closed",
    categories: [],
    kind: "holiday",
    noClasses: false,
  };
  const content = { text: "New Year's Day", secondaryText: "Offices Closed" };
  async function apply(days, ambiguousIds = []) {
    return applyAcademicCalendar(
      db,
      schema,
      async () => ({ days, ambiguousIds }),
      {
        sourceUrl: "https://registrar.osu.edu/",
        start: "2027-01-01",
        end: "2027-12-31",
      },
    );
  }
  const read = async () =>
    (
      await db.query(
        "SELECT data, fetched_at::text FROM osu_planning_test.academic_calendar ORDER BY id",
      )
    ).rows;
  try {
    assert.equal((await apply([{ ...day, content }])).upserted, 1);
    const initial = await read();
    assert.deepEqual(initial[0].data.content, content);
    assert.equal((await apply([{ ...day, content }])).upserted, 0);
    assert.equal((await apply([day])).upserted, 0);
    assert.deepEqual(await read(), initial);
    await assert.rejects(
      applyAcademicCalendar(
        db,
        schema,
        async () => {
          throw Error("canonical source failed");
        },
        {},
      ),
      /canonical source failed/,
    );
    assert.deepEqual(await read(), initial);
    assert.equal((await apply([day], ["7"])).upserted, 1);
    assert.equal((await read())[0].data.content, undefined);
    await apply([{ ...day, content }]);
    assert.equal(
      (await apply([{ ...day, title: "Changed holiday" }])).upserted,
      1,
    );
    assert.equal((await read())[0].data.content, undefined);
  } finally {
    await db.close();
  }
});

test("an incomplete Registrar snapshot cannot discard a semester, while a withdrawn event is removed", async () => {
  const db = new PGlite();
  const s = "osu_planning_test",
    config = { sourceUrl: "fixture", start: "2026-01-01", end: "2027-12-31" };
  const days = Array.from({ length: 35 }, (_, i) => ({
    id: String(i),
    date: i < 20 ? "2026-10-01" : "2027-01-01",
    end: i < 20 ? "2026-10-01" : "2027-01-01",
    title: "Event " + i,
    categories: [],
    noClasses: false,
    kind: "term",
  }));
  const apply = (rows) =>
    applyAcademicCalendar(db, s, async () => ({ days: rows }), config);
  try {
    await apply(days);
    await assert.rejects(apply(days.slice(0, 20)), /incomplete|remov/i);
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM osu_planning_test.academic_calendar",
        )
      ).rows[0].n,
      35,
    );
    assert.equal((await apply(days.slice(1))).removed, 1);
    let reads = 0;
    const refreshed = days
      .slice(1)
      .map((row) => ({ ...row, title: "Updated " + row.id }));
    const result = await applyAcademicCalendar(
      db,
      s,
      async () => {
        if (++reads === 1) {
          await apply(refreshed);
          return { days: days.slice(1) };
        }
        return { days: refreshed };
      },
      config,
    );
    assert.equal(reads, 2);
    assert.equal(result.upserted, 0);
  } finally {
    await db.close();
  }
});
test("HTTP success with invalid or incomplete canonical events is retried without refetching Content", async (t) => {
  let canonicalCalls = 0,
    contentCalls = 0;
  const entry = (i) => ({
    ID: i,
    DateTime: "2027-03-01T00:00:00Z",
    EndDateTime: "0001-01-01",
    Title: "Test " + i,
    Type: [],
  });
  t.mock.method(globalThis, "fetch", async (url) => {
    if (String(url).includes("content.osu.edu")) {
      contentCalls++;
      return Response.json({
        status: "success",
        data: {
          calendar: [{ date: "2027-03-01", title: "Test 1", text: "Test" }],
        },
      });
    }
    canonicalCalls++;
    const entries = Array.from({ length: 20 }, (_, i) =>
      entry(canonicalCalls === 1 ? 1 : i),
    );
    if (canonicalCalls === 2) entries[0].DateTime = "invalid";
    return Response.json({ Entries: entries });
  });
  const { days } = await loadSources("https://fixture.invalid/calendar");
  assert.equal(days.length, 20);
  assert.equal(canonicalCalls, 3);
  assert.equal(contentCalls, 1);
});
test("running the sync CLI directly performs a dry run on supported Node versions", () => {
  const fixture = `globalThis.fetch = async (url) => Response.json(String(url).includes("content.osu.edu")
    ? {status:"success",data:{calendar:[{date:"2027-03-01",title:"Event 0",text:"First event"}]}}
    : {Entries:Array.from({length:20},(_,ID)=>({ID, DateTime:"2027-03-01", EndDateTime:"0001-01-01", Title:"Event "+ID, Type:[]}))});`;
  const script = fileURLToPath(
    new URL("../../scripts/calendar/sync.mjs", import.meta.url),
  );
  const stdout = execFileSync(
    process.execPath,
    ["--import", "data:text/javascript," + encodeURIComponent(fixture), script],
    { encoding: "utf8", timeout: 10000 },
  );
  assert.deepEqual(JSON.parse(stdout), {
    entries: 20,
    contentRows: 1,
    matched: 1,
    apply: false,
  });
});

test("a failed supplemental source leaves the calendar refresh incomplete", async (t) => {
  const visited = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    visited.push(String(url));
    if (String(url).includes("content.osu.edu"))
      return new Response(null, { status: 503 });
    return Response.json({
      Entries: Array.from({ length: 20 }, (_, ID) => ({
        ID,
        DateTime: "2027-03-01",
        EndDateTime: "0001-01-01",
        Title: "Event " + ID,
        Type: [],
      })),
    });
  });
  await assert.rejects(
    loadSources("https://fixture.invalid/calendar"),
    /Incomplete OSU Content calendar/,
  );
  assert.ok(visited.includes("https://fixture.invalid/calendar"));
});
