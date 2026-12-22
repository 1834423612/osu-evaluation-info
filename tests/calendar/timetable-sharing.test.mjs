import { test } from "node:test";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { emptyPlan } from "../../src/lib/planning/model.ts";
import { calendarSchema } from "../../src/lib/calendar/model.ts";

test("timetable grants are term-scoped, private by default and track synced changes, revocation and official holidays", async () => {
  process.env.USER_DATA_SCHEMA = "osu_timetable_test";
  process.env.PLANNING_SCHEMA = "osu_planning_timetable_test";
  process.env.DATABASE_URL = "postgresql://synthetic.invalid/test";
  process.env.USER_DATA_SECRET = "synthetic-timetable-test-secret-000000000";
  const db = new PGlite();
  const query = async (sql, values) => {
    const r = await db.query(sql, values);
    return { ...r, rowCount: r.affectedRows ?? r.rows.length };
  };
  global.osuEvaluationPool = {
    query,
    connect: async () => ({ query, release() {} }),
  };
  try {
    const { domainSQL } = await import("../../src/lib/user-data/namespace.ts");
    for (const key of [
      "20261114_user_data_base",
      "20261116_planning",
      "20261117_calendars",
      "20261117_calendar_refresh",
    ])
      await db.exec(
        domainSQL(
          await readFile(
            new URL("../../db/migrations/" + key + ".sql", import.meta.url),
            "utf8",
          ),
        ),
      );
    await db.exec(
      "CREATE SCHEMA osu_planning_timetable_test;CREATE TABLE osu_planning_timetable_test.academic_calendar(data jsonb)",
    );
    const { writePlanningBackup } =
      await import("../../src/lib/planning/cloud.ts");
    const {
      calendarLinkInput,
      publishCalendar,
      publicCalendar,
      calendarLinks,
    } = await import("../../src/lib/calendar/sharing.ts");
    const term = "Autumn2026";
    const scope = { timetableTerm: term, planningVersion: 1, expiresIn: 0 };
    assert(
      !calendarLinkInput.safeParse({
        ...scope,
        calendarIds: ["notes"],
        categories: ["class"],
      }).success,
    );
    const owner = "timetable-test",
      plan = emptyPlan();
    const row = {
      kind: "course",
      subject: "MATH",
      number: "1151",
      title: "Private label",
      page: 1,
      section: "0010",
      credits: 5,
      status: "planned",
      userStatus: "registered",
      evidenceRole: "observation",
    };
    plan.semesters = [
      { term, campus: "COL", reportedCredits: 5, courses: [row] },
      {
        term: "Spring2027",
        campus: "COL",
        reportedCredits: 5,
        courses: [{ ...row, number: "1152" }],
      },
    ];
    plan.schedule.calendars = [
      calendarSchema.parse({
        id: "notes",
        title: "Private calendar",
        kind: "personal",
        updatedAt: "2026-08-01",
        events: [
          {
            id: "event",
            title: "Private class",
            category: "class",
            start: "2026-09-01",
            end: "2026-09-02",
            allDay: true,
          },
        ],
      }),
    ];
    const auditLog = [];
    const audit = async (_tx, action, target) =>
      auditLog.push({ action, target });
    const saved = await writePlanningBackup(owner, 0, plan, undefined, audit);
    const input = calendarLinkInput.parse({
      ...scope,
      planningVersion: saved.version,
    });
    await assert.rejects(publishCalendar("other", input, audit));
    await assert.rejects(
      publishCalendar(
        owner,
        { ...input, planningVersion: saved.version + 1 },
        audit,
      ),
    );
    const link = await publishCalendar(owner, input, audit);
    const lookup = async ({ subject, catalog, campus, term }) => {
      assert.deepEqual(
        [subject, catalog, campus, term],
        ["MATH", "1151", "col", "1268"],
      );
      return {
        subject,
        catalogNumber: catalog,
        title: "Calculus I",
        campusCode: "COL",
        termCode: term,
        sections: [
          {
            classNumber: "22222",
            section: "0010",
            component: "Lecture",
            instructionMode: "In Person",
            session: "Full Term",
            instructors: [{ name: "Private instructor" }],
            meetings: [
              {
                days: [0],
                startDate: "2026-08-31",
                endDate: "2026-09-07",
                startTime: "9:00am",
                endTime: "10:00am",
                location: "Room 203",
              },
            ],
          },
        ],
      };
    };
    const day = {
      date: "2026-09-07",
      end: "2026-09-07",
      kind: "holiday",
      id: "1",
      title: "Labor Day",
      noClasses: true,
      categories: [],
    };
    await query(
      "INSERT INTO osu_planning_timetable_test.academic_calendar(data) VALUES ($1)",
      [JSON.stringify(day)],
    );
    const read = (grant) => publicCalendar(grant.id, grant.token, lookup);
    assert.equal((await calendarLinks(owner)).length, 0);
    assert.equal((await calendarLinks(owner, "timetable"))[0].id, link.id);
    const view = await read(link);
    assert.equal(view.timetable.meetings.length, 1);
    assert.doesNotMatch(
      JSON.stringify(view),
      /Private|1152|Room 203|0010|22222/,
    );
    // Exercise the HTTP handler and production resolution path. Only the
    // public course mirror is substituted, keeping the back end local.
    global.timetableCatalog = async (input) => ({
      course: await lookup(input),
    });
    const hooks = registerHooks({
      resolve(specifier, ctx, next) {
        if (
          specifier === "@/lib/calendar/sharing" ||
          specifier === "@/lib/calendar/ical"
        )
          return {
            url: new URL(
              "../../src/" + specifier.slice(2) + ".ts",
              import.meta.url,
            ).href,
            shortCircuit: true,
          };
        if (
          specifier === "../catalog/mirror.ts" &&
          ctx.parentURL?.endsWith("/calendar/sharing.ts")
        )
          return {
            url: "data:text/javascript,export const getCatalogCourseMirror=globalThis.timetableCatalog",
            shortCircuit: true,
          };
        return next(specifier, ctx);
      },
    });
    let feed;
    try {
      const { GET } = await import("../../src/app/api/calendar/feed/route.ts");
      const response = await GET(
        new Request(
          "http://localhost/api/calendar/feed.ics?" +
            new URLSearchParams({ id: link.id, key: link.token }),
        ),
      );
      assert.equal(response.status, 200);
      assert.match(response.headers.get("content-type"), /^text\/calendar/);
      feed = await response.text();
    } finally {
      hooks.deregister();
      delete global.timetableCatalog;
    }
    assert.match(feed, /SUMMARY:MATH 1151/);
    assert.match(feed, /REFRESH-INTERVAL;VALUE=DURATION:PT1H/);
    assert.doesNotMatch(feed, /Room 203|Private|20260907T/);
    await query(
      "UPDATE osu_planning_timetable_test.academic_calendar SET data=$1",
      [JSON.stringify({ ...day, noClasses: false })],
    );
    assert.equal((await read(link)).timetable.meetings.length, 2);
    const include = await publishCalendar(
      owner,
      { ...input, includeLocations: true },
      audit,
    );
    await assert.rejects(read(link));
    assert.equal(
      (await read(include)).calendars[0].events[0].location,
      "Room 203",
    );
    plan.semesters[1].courses = [];
    const again = await writePlanningBackup(
      owner,
      saved.version,
      plan,
      undefined,
      audit,
    );
    assert(!auditLog.some((e) => e.action === "calendar.update"));
    row.userStatus = "dropped-no-w";
    await assert.rejects(
      publicCalendar(include.id, include.token, async (request) => {
        await writePlanningBackup(owner, again.version, plan, undefined, audit);
        return lookup(request);
      }),
      /unavailable/,
    );
    assert.equal(
      auditLog.filter((e) => e.action === "calendar.update").length,
      1,
    );
    assert.equal((await read(include)).calendars[0].events.length, 0);
    await query(
      "UPDATE osu_timetable_test.calendar_link SET revoked_at=now() WHERE id=$1",
      [include.id],
    );
    await assert.rejects(read(include));
  } finally {
    delete global.osuEvaluationPool;
    await db.close();
  }
});
