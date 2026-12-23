import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { applyAcademicCalendar } from "../../scripts/calendar/sync.mjs";
import {
  openActivationDates,
  ssleCourseKey,
} from "../../src/lib/calendar/ssle-roster.ts";
import { ssleNotices } from "../../src/lib/calendar/ssle.ts";
import {
  officialCalendars,
  academicDaySchema,
} from "../../src/lib/calendar/academic.ts";

const source =
  "https://registrar.osu.edu/faculty-support/survey-of-student-learning-experience-ssle/ssle-dates-autumn/";
function event(action, date, time, term = "Autumn 2026") {
  return {
    id: `ssle-${term.replace(" ", "-")}-full-${action}`,
    date,
    end: date,
    title: "SSLE " + action,
    categories: ["SSLE"],
    kind: "deadline",
    noClasses: false,
    ssle: {
      term,
      session: action === "reports" ? "" : "Full Term",
      action,
      time,
      timeZoneLabel: time ? "EST" : null,
      sourceUrl: source,
    },
  };
}
const opens = event("opens", "2026-11-28", "04:00"),
  closes = event("closes", "2026-12-10", "23:59"),
  report = event("reports", "2026-12-22", null);
const autumn = [opens, closes, report];
test("SSLE notices use the published minute, Eastern report date and selected term", () => {
  const at = (time, term) =>
    ssleNotices(autumn, new Date(time), term).map((n) => n.phase);
  assert.deepEqual(at("2026-11-28T08:59:59Z"), []);
  assert.deepEqual(at("2026-11-28T09:00:00Z", "1268"), ["open"]);
  assert.deepEqual(at("2026-12-08T16:00:00Z", "1272"), []);
  assert.deepEqual(at("2026-12-11T04:59:59Z"), ["closing"]);
  assert.deepEqual(at("2026-12-11T05:00:00Z"), []);
  assert.deepEqual(at("2026-12-22T04:59:59Z"), []);
  assert.deepEqual(at("2026-12-22T05:00:00Z"), ["reports"]);
  assert.deepEqual(at("2026-12-23T05:00:00Z"), []);
});
test("SSLE calendar preserves official time and source in shared events and keeps registration deadlines separate", () => {
  const sources = officialCalendars(
    autumn.map((row) => academicDaySchema.parse(row)),
    "zh",
    { mode: "concise", locale: "zh" },
  );
  const events = sources.find((c) => c.id === "osu-official-ssle").events;
  assert.equal(events.length, 3);
  assert.match(events[0].title, /问卷开放/);
  assert.match(events[0].officialScope, /全学期/);
  assert.equal(events[0].start, "2026-11-28T09:00:00.000Z");
  assert.equal(events[0].url, source);
  assert.deepEqual(
    [events[2].allDay, events[2].start, events[2].end],
    [true, "2026-12-22", "2026-12-23"],
  );
  assert.equal(
    sources.filter((c) => c.id !== "osu-official-ssle").flatMap((c) => c.events)
      .length,
    0,
  );
});
test("SSLE refresh reconciles only published terms, retains other calendars and preserves the last good schedule on failure", async () => {
  const db = new PGlite();
  const sync = (days, config) =>
    applyAcademicCalendar(
      db,
      "osu_planning_test",
      async () => ({ days }),
      config,
    );
  const registrar = {
    id: "101",
    date: opens.date,
    end: opens.end,
    title: "Registration",
    categories: [],
    kind: "deadline",
    noClasses: false,
  };
  const base = {
    start: "2025-01-01",
    end: "2028-12-31",
    sourceUrl: "https://registrar.osu.edu/academic-calendar/",
  };
  try {
    await sync([registrar], base);
    const scope = { ssle: true };
    await sync(autumn, scope);
    assert.equal((await sync(autumn, scope)).upserted, 0);
    await sync([event("reports", "2027-05-11", null, "Spring 2027")], scope);
    await sync([registrar], base);
    const revised = { ...closes, date: "2026-12-11", end: "2026-12-11" };
    assert.equal((await sync([opens, revised], scope)).removed, 1);
    await assert.rejects(sync([], scope), /Empty SSLE schedule/);
    const rows = (
      await db.query(
        "SELECT id,data,source_url FROM osu_planning_test.academic_calendar ORDER BY id",
      )
    ).rows;
    assert.equal(rows.length, 4);
    assert.equal(
      rows.find((row) => row.id === revised.id).data.date,
      revised.date,
    );
    assert.equal(rows.find((row) => row.id === revised.id).source_url, source);
    assert.equal(
      rows.find((row) => row.id === registrar.id).source_url,
      base.sourceUrl,
    );
    assert.ok(rows.some((row) => row.data.ssle?.term === "Spring 2027"));
  } finally {
    await db.close();
  }
});

test("course ribbons require a matching activation and agreement across possible sessions", () => {
  const other = (day) => ({
    ...day,
    id: day.id + "-short",
    ssle: { ...day.ssle, session: "Short" },
  });
  const days = [
    ...autumn,
    other(opens),
    other({ ...closes, date: "2026-12-05" }),
  ];
  const dates = (at) => openActivationDates(days, new Date(at), "Autumn 2026");
  assert.deepEqual([...dates("2026-11-28T09:00:00Z")], ["2026-11-28"]);
  assert.equal(dates("2026-12-06T05:00:00Z").size, 0);
  assert.equal(dates("2026-11-28T08:59:59Z").size, 0);
  assert.equal(
    openActivationDates(days, new Date("2026-12-01T12:00:00Z"), "Spring 2026")
      .size,
    0,
  );
  assert.equal(
    ssleCourseKey("col", "art", "1234.01"),
    ssleCourseKey("COL", "ART", "1234.01"),
  );
  assert.notEqual(
    ssleCourseKey("col", "art", "1234.01"),
    ssleCourseKey("mns", "art", "1234.01"),
  );
  assert.notEqual(
    ssleCourseKey("col", "art", "1234.01"),
    ssleCourseKey("col", "art", "1234"),
  );
});

test("only a verified SSLE publication marks its own courses for exactly fourteen days", async () => {
  const {
    buildSSLEWindows,
    getSSLECourseNotice,
    getSSLEGlobalNotice,
    createSSLECalendarICS,
    getSSLEMomentInstant,
  } = await import("../../src/lib/calendar/ssle-lifecycle.ts");
  const cycle = {
    termCode: "1268",
    termLabel: "Autumn 2026",
    windows: buildSSLEWindows(autumn),
    reportsAt: { date: report.date, time: null, timeZoneLabel: null },
    reportsSourceUrl: source,
  };
  const course = {
    id: "listed",
    termCode: "1268",
    sections: [
      { listed: true, evidence: "verified", window: cycle.windows[0] },
    ],
  };
  const input = { cycle, calendarFreshness: "current" };
  assert.equal(
    getSSLEGlobalNotice(input, new Date("2026-12-22T12:00Z")).phase,
    "release-day",
  );
  assert.equal(
    getSSLECourseNotice(course, input, new Date("2026-12-11T05:00Z")).phase,
    "awaiting-release",
  );
  assert.equal(
    getSSLEGlobalNotice(input, new Date("2026-12-11T04:59:59Z")).phase,
    "closing",
  );
  assert.match(
    createSSLECalendarICS(cycle, new Date()),
    /DTSTART;VALUE=DATE:20261222/,
  );
  assert.equal(
    getSSLEMomentInstant({
      date: "2026-11-01",
      time: "01:30",
      timeZoneLabel: "ET",
    }),
    null,
  );
  const publication = {
    termCode: "1268",
    revision: "first",
    publishedAt: "2026-12-23T10:05:17Z",
    courseIds: ["listed"],
    coverage: "complete-term",
    sourceUrl: source,
    freshness: "current",
  };
  const published = {
    ...input,
    publications: [
      publication,
      {
        ...publication,
        revision: "second",
        publishedAt: "2026-12-25T10:05:17Z",
        courseIds: ["other"],
      },
    ],
  };
  const before = new Date("2027-01-06T10:05:16Z"),
    after = new Date("2027-01-06T10:05:17Z");
  assert.equal(getSSLECourseNotice(course, published, before).phase, "updated");
  assert.equal(getSSLECourseNotice(course, published, after).phase, "quiet");
  assert.equal(
    getSSLECourseNotice({ ...course, id: "other" }, published, after).phase,
    "updated",
  );
  assert.notEqual(
    getSSLECourseNotice({ ...course, id: "absent" }, published, before).phase,
    "updated",
  );
});

test("overlapping SSLE batches retain separate states until term reports", async () => {
  const { buildSSLEWindows, getSSLEGlobalNotice } = await import("../../src/lib/calendar/ssle-lifecycle.ts");
  const [full] = buildSSLEWindows(autumn);
  const second = { ...full, id: "second", session: "7-week Session 2", opens: { ...full.opens, date: "2026-12-03" } };
  const input = {cycle: {termCode: "1268", windows: [second, full], reportsAt: {date: report.date, time: null}}, calendarFreshness: "current"};
  const at = (day) => getSSLEGlobalNotice(input, new Date(day + "T17:00Z"));
  const between = at("2026-12-01"), both = at("2026-12-04");
  assert.equal(between.visible, true);
  assert.deepEqual(between.sessions.map(s => [s.window.session, s.phase]), [["Full Term", "open"], ["7-week Session 2", "before-open"]]);
  assert.deepEqual(both.sessions.map(s => s.phase), ["open", "open"]);
  assert.notEqual(between.dismissKey, both.dismissKey);
  assert.deepEqual(at("2026-12-09").sessions.map(s => s.phase), ["closing", "closing"]);
  assert.equal(at("2026-12-22").sessions, undefined);
});

test("AU 26 waits past Eastern report day until a verified import, without changing other terms", async () => {
  const { getSSLEGlobalNotice, buildSSLEWindows } = await import("../../src/lib/calendar/ssle-lifecycle.ts");
  const cycle = {
    termCode: "1268",
    windows: buildSSLEWindows(autumn),
    reportsAt: { date: report.date, time: null, timeZoneLabel: null },
  };
  const at = (time, release = null, term = "1268") =>
    getSSLEGlobalNotice(
      { cycle: { ...cycle, termCode: term }, calendarFreshness: "current", release },
      new Date(time),
    );
  assert.equal(at("2026-12-23T04:59:59Z").phase, "release-day");
  const waiting = at("2026-12-23T05:00:00Z");
  assert.equal(waiting.phase, "delayed");
  assert.equal(waiting.title, "AU2026 教学评价等待发布");
  assert.equal(waiting.countdown, null);
  assert.equal(waiting.tone, "amber");
  const detected = { expectedDate: report.date, firstDetectedAt: "2027-01-04T10:00:00Z" };
  const now = "2027-01-04T11:00:00Z";
  assert.equal(at(now).phase, "delayed");
  const syncing = at(now, detected);
  assert.equal(syncing.phase, "syncing");
  assert.notEqual(syncing.dismissKey, waiting.dismissKey);
  assert.equal(syncing.publicationRevision, null);
  const complete = { ...detected, syncedAt: now, rowCount: 12, courseCount: 5 };
  for (const invalid of [{rowCount: 0}, {courseCount: 0}, {syncedAt: "2027-01-04T09:00:00Z"}, {syncedAt: "2027-01-04T12:00:00Z"}])
    assert.equal(at(now, { ...complete, ...invalid }).phase, "syncing");
  assert.equal(at(now, { ...complete, firstDetectedAt: null }).phase, "delayed");
  assert.equal(at(now, complete, "1272").visible, false);
  const published = at(now, complete);
  assert.equal(published.phase, "updated");
  assert.equal(published.updatedAt, now);
  assert.equal(published.updatedCourseCount, 5);
  assert.notEqual(published.dismissKey, syncing.dismissKey);
  assert.equal(at("2027-01-18T11:00:00Z", complete).visible, false);
});
