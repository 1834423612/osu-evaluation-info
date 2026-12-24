import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { emptyPlan } from "../../src/lib/planning/model.ts";
import { calendarSchema } from "../../src/lib/calendar/model.ts";

test("live calendar publication follows the public projection in the backup transaction", async () => {
  process.env.USER_DATA_SCHEMA = "osu_cal_update";
  process.env.PLANNING_SCHEMA = "osu_planning_calendar_update";
  process.env.DATABASE_URL = "postgresql://synthetic.invalid/test";
  process.env.USER_DATA_SECRET = "synthetic-calendar-transaction-fixture";
  process.env.AUTH_DEV_BASE_URL = "http://localhost:3000";
  process.env.USER_DATA_TRUSTED_PROXY_HEADER = "x-addr";
  const priorFetch = global.fetch;
  const db = new PGlite();
  const query = async (sql, values) => {
    const result = await db.query(sql, values);
    return { ...result, rowCount: result.affectedRows ?? result.rows.length };
  };
  global.osuEvaluationPool = {
    query,
    connect: async () => ({ query, release() {} }),
  };
  try {
    const { domainSQL } = await import("../../src/lib/user-data/namespace.ts");
    for (const file of [
      "20261114_user_data_base",
      "20261114_sync",
      "20261116_planning",
      "20261117_calendars",
      "20261117_calendar_refresh",
      "20261213_publication",
      "20261213_publication_geo",
    ]) {
      await db.exec(
        domainSQL(
          await readFile(
            new URL("../../db/migrations/" + file + ".sql", import.meta.url),
            "utf8",
          ),
        ),
      );
    }
    await db.exec(
      "CREATE SCHEMA osu_planning_calendar_update;CREATE TABLE osu_planning_calendar_update.academic_calendar(data jsonb)",
    );
    const { writePlanningBackup, readPlanningBackup } =
      await import("../../src/lib/planning/cloud.ts");
    const { publishCalendar, publicCalendar } =
      await import("../../src/lib/calendar/sharing.ts");
    const { publicationRecorder, readPublicationEvidence } =
      await import("../../src/lib/user-data/publication.ts");
    const account = "account-fixture";
    const audit = publicationRecorder(
      new Headers({ "user-agent": "Example", "x-addr": "192.0.2.1" }),
      { accountId: account },
      { ...process.env, USER_DATA_TRUSTED_PROXY_HEADER: "x-addr" },
    );
    const evidence = async () =>
      (
        await query(
          "SELECT * FROM osu_cal_update.publication_event WHERE action='calendar.update'",
        )
      ).rows.map((r) => readPublicationEvidence(r));
    const plan = emptyPlan();
    const base = {
      title: "A",
      kind: "personal",
      events: [],
      updatedAt: "v1",
      includeAcademic: false,
    };
    const event = {
      id: "row",
      category: "exam",
      title: "Test",
      start: "2027-03-12",
      end: "2027-03-13",
      allDay: true,
    };
    const origin = calendarSchema.parse({
      ...base,
      id: "source",
      events: [event, { ...event, id: "other", category: "assignment" }],
    });
    const combined = calendarSchema.parse({
      ...base,
      id: "selected",
      kind: "combined",
      sourceIds: [origin.id],
    });
    const privateCal = calendarSchema.parse({ ...base, id: "private" });
    plan.schedule.calendars = [combined, origin, privateCal];
    const write = (version, rec = audit) =>
      writePlanningBackup(account, version, plan, undefined, rec);
    await write(0);
    const input = {
      calendarIds: [combined.id],
      categories: ["exam"],
      nickname: "",
      expiresIn: 0,
    };
    const link = await publishCalendar(account, input, audit);
    const duplicate = structuredClone(plan);
    duplicate.schedule.calendars.push({ ...origin, title: "Ambiguous" });
    await assert.rejects(
      writePlanningBackup(account, 1, duplicate, undefined, audit),
      { code: "invalid" },
    );
    const originalProof = (await publicCalendar(link.id, link.token))
      .intentProof;
    assert.ok(originalProof && originalProof !== link.token);
    const read = async () =>
      (await publicCalendar(link.id, link.token)).calendars[0].events[0];
    privateCal.title = "Local";
    origin.events[1].title = "Hidden";
    origin.title = "Not exposed";
    const hooks = registerHooks({
      resolve(specifier, context, next) {
        if (specifier === "@/lib/auth/server")
          return {
            url: "data:text/javascript,export async function accountSession(){return {user:{id:'account-fixture',emailVerified:true}}}",
            shortCircuit: true,
          };
        if (specifier.startsWith("@/lib/"))
          return next(
            new URL("../../src/" + specifier.slice(2) + ".ts", import.meta.url)
              .href,
            context,
          );
        return next(specifier, context);
      },
    });
    const { PUT } = await import("../../src/app/api/planning/backup/route.ts");
    hooks.deregister();
    const beforeStaleWrites = await readPlanningBackup(account);
    for (const [stalePlan, format] of [
      [null, {}],
      [{ ...plan, schemaVersion: 3 }, {}],
      [null, { "X-Waho-Planning-Format": "4" }],
      [{ ...plan, schemaVersion: 4 }, { "X-Waho-Planning-Format": "4" }],
    ]) {
      const refused = await PUT(
        new Request("http://localhost:3000/api/planning/backup", {
          method: "PUT",
          headers: {
            origin: "http://localhost:3000",
            "content-type": "application/json",
            ...format,
          },
          body: JSON.stringify({
            accountId: account,
            version: 1,
            plan: stalePlan,
          }),
        }),
      );
      assert.equal(refused.status, 409);
      assert.equal((await refused.json()).error, "planning_upgrade_required");
      assert.deepEqual(await readPlanningBackup(account), beforeStaleWrites);
    }
    const { uploadPlanningBackup } =
      await import("../../src/lib/planning/client-sync.ts");
    const { setAuthenticatedAccount } =
      await import("../../src/lib/saved/scope.ts");
    setAuthenticatedAccount(account);
    const attempts = [];
    global.fetch = async (url, init) => {
      assert.equal(url, "/api/planning/backup");
      const headers = new Headers(init.headers);
      headers.set("origin", "http://localhost:3000");
      headers.set("x-addr", "192.0.2.1");
      headers.set("user-agent", "Example");
      const res = await PUT(
        new Request("http://localhost:3000" + url, { ...init, headers }),
      );
      attempts.push({
        status: res.status,
        scope: headers.get("X-Waho-Publication-Scope"),
        check: headers.get("X-Waho-Calendar-Check"),
        update: headers.get("X-Waho-Calendar-Update"),
      });
      return res;
    };
    await uploadPlanningBackup(account, 1, plan, async () => true);
    assert.deepEqual(attempts.splice(0), [
      { status: 200, scope: null, check: "1", update: null },
    ]);
    assert.equal((await evidence()).length, 0);
    origin.events[0].title = "New exam";
    const stop = async (...args) => {
      await audit(...args);
      throw Error("audit rejected");
    };
    await assert.rejects(write(2, stop), /audit rejected/);
    assert.equal((await readPlanningBackup(account)).version, 2);
    assert.equal((await read()).title, "Test");
    assert.equal((await evidence()).length, 0);
    await uploadPlanningBackup(account, 2, plan, async () => false);
    assert.deepEqual(attempts.splice(0), [
      { status: 428, scope: null, check: "1", update: null },
    ]);
    assert.equal((await readPlanningBackup(account)).version, 2);
    await uploadPlanningBackup(account, 2, plan, async () => true);
    assert.deepEqual(attempts.splice(0), [
      { status: 428, scope: null, check: "1", update: null },
      { status: 200, scope: "u:" + account, check: null, update: "1" },
    ]);
    await write(2);
    assert.equal((await read()).title, "New exam");
    const [record] = await evidence();
    assert.equal(record.accountId, account);
    assert.equal(record.target, link.id);
    assert.equal(record.address, "192.0.2.1");
    assert.doesNotMatch(JSON.stringify(record), /New exam|Hidden|Local/);
    assert.equal((await evidence()).length, 1);
    combined.reminders = [10];
    await write(3);
    assert.deepEqual((await read()).reminders, [10]);
    origin.kind = "feed";
    origin.feedUrl = "https://example.invalid/feed";
    origin.refreshedAt = new Date().toISOString();
    await write(4);
    assert.equal((await evidence()).length, 3);
    await query(
      "UPDATE osu_cal_update.calendar_link SET expires_at=now()-interval '1 second' WHERE id=$1",
      [link.id],
    );
    combined.title = "Changed after expiry";
    await write(5);
    assert.equal((await evidence()).length, 3);
    const again = await publishCalendar(account, input, audit);
    assert.notEqual(again.token, link.token);
    assert.notEqual(
      (await publicCalendar(again.id, again.token)).intentProof,
      originalProof,
    );
    await assert.rejects(read());
    await writePlanningBackup(account, 6, null, undefined, audit);
    assert.equal((await evidence()).length, 4);
    const { delegatedCalendarRecorder } =
      await import("../../src/lib/user-data/publication.ts");
    const delegated = delegatedCalendarRecorder(
      new Headers({ "x-addr": "192.0.2.2", "user-agent": "Synthetic sync" }),
      "grant-fixture",
      account,
    );
    const { writeAccountSnapshot } =
      await import("../../src/lib/development/accounts.ts");
    await writeAccountSnapshot(
      account,
      { planningVersion: 7, cursor: 0 },
      { planning: plan, favorites: [] },
      undefined,
      delegated,
    );
    const machine = (
      await query(
        "SELECT * FROM osu_cal_update.publication_event WHERE action='calendar.machine-update'",
      )
    ).rows.map((r) => readPublicationEvidence(r));
    assert.equal(machine.length, 1);
    assert.equal(machine[0].accountId, null);
    assert.equal(machine[0].grantId, "grant-fixture");
    assert.equal(machine[0].issuerAccountId, account);
    assert.equal(machine[0].target, link.id);
    // One changed calendar can be visible through several links; only one
    // record per link, regardless of the number of changed direct sources.
    const many = await publishCalendar(
      account,
      { ...input, calendarIds: [combined.id, origin.id] },
      audit,
    );
    origin.events[0].title = "All";
    await write(8);
    assert.equal((await evidence()).length, 6);
    assert.deepEqual(
      (await evidence()).map((r) => r.target).sort(),
      [link.id, link.id, link.id, link.id, link.id, many.id].sort(),
    );
    const official = await publishCalendar(
      account,
      {
        ...input,
        calendarIds: ["osu-official-holidays"],
        categories: ["holiday"],
      },
      audit,
    );
    plan.schedule.officialCalendarPresentation = {
      mode: "concise",
      locale: "zh",
    };
    await write(9);
    const records = await evidence();
    assert.ok(records.some((r) => r.target === official.id));
    const count = records.length;
    delete plan.schedule.officialCalendarPresentation;
    origin.updatedAt = "timestamp-only";
    await write(10);
    assert.equal((await evidence()).length, count);
    origin.refreshedAt = "2020-01-01T00:00:00Z";
    await write(11);
    const { refreshStoredFeeds } =
      await import("../../src/lib/calendar/refresh.ts");
    const calendars = await refreshStoredFeeds(
      account,
      [combined.id],
      plan.schedule.calendars,
      async () => {
        return [
          "BEGIN:VCALENDAR",
          "VERSION:2.0",
          "BEGIN:VEVENT",
          "UID:r",
          "DTSTART;VALUE=DATE:20270111",
          "DTEND;VALUE=DATE:20270112",
          "SUMMARY:Automatic subscription",
          "END:VEVENT",
          "END:VCALENDAR",
        ].join("\r\n");
      },
    );
    assert.equal(
      calendars.find((c) => c.id === origin.id).events[0].title,
      "Automatic subscription",
    );
    assert.equal((await evidence()).length, count);
    const feedEvidence = async () =>
      (
        await query(
          "SELECT * FROM osu_cal_update.publication_event WHERE action='calendar.feed-refresh'",
        )
      ).rows.map((r) => readPublicationEvidence(r));
    const automatic = await feedEvidence();
    assert.deepEqual(
      automatic.map((row) => row.target).sort(),
      [link.id, many.id].sort(),
    );
    for (const row of automatic) {
      assert.equal(row.grantId, row.target);
      assert.equal(row.issuerAccountId, account);
      assert.equal(row.accountId, null);
      assert.equal(row.guest, null);
      assert.equal(row.source, "calendar-subscription");
      assert.equal(row.address, null);
      assert.equal(row.userAgent, null);
      assert.equal(row.browser, undefined);
      assert.doesNotMatch(
        JSON.stringify(row),
        /feedUrl|example\.invalid|Automatic subscription/,
      );
    }
    // A failed event write must never publish the fetched ICS or advance the plan.
    const versionBefore = (await readPlanningBackup(account)).version;
    await query(
      "ALTER TABLE osu_cal_update.publication_event ADD CONSTRAINT no_refreshed_feed CHECK (action <> 'calendar.feed-refresh') NOT VALID",
    );
    await query(
      `UPDATE osu_cal_update.calendar SET refresh_after='-infinity', data=jsonb_set(data,'{refreshedAt}','"2020-01-01"') WHERE id=$1`,
      [origin.id],
    );
    let attempted = 0;
    const previous = await refreshStoredFeeds(
      account,
      [combined.id],
      plan.schedule.calendars,
      async () => {
        attempted++;
        return "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:later\r\nCATEGORIES:exam\r\nDTSTART;VALUE=DATE:20270111\r\nDTEND;VALUE=DATE:20270112\r\nSUMMARY:Rejected update\r\nEND:VEVENT\r\nEND:VCALENDAR";
      },
    );
    assert.equal(attempted, 1);
    assert.equal(
      previous.find((c) => c.id === origin.id).events[0].title,
      "Automatic subscription",
    );
    assert.equal((await readPlanningBackup(account)).version, versionBefore);
    assert.equal((await feedEvidence()).length, 2);
    // Revoke during the gap between the authorization read and event load.
    let revoked = false;
    global.osuEvaluationPool.query = async (sql, args) => {
      const result = await query(sql, args);
      if (!revoked && sql.includes("SELECT link.*")) {
        revoked = true;
        await query(
          "UPDATE osu_cal_update.calendar_link SET revoked_at=now() WHERE id=$1",
          [many.id],
        );
      }
      return result;
    };
    await assert.rejects(publicCalendar(many.id, many.token), {
      code: "unavailable",
    });
    assert.equal(revoked, true);
  } finally {
    global.fetch = priorFetch;
    delete global.osuEvaluationPool;
    await db.close();
  }
});

test("non-publication conflicts, authentication changes and network failures never replay a backup", async () => {
  const { uploadPlanningBackup } =
    await import("../../src/lib/planning/client-sync.ts");
  const previous = global.fetch;
  try {
    for (const status of [401, 403, 409, 428, 429, 500, 503, 0]) {
      let attempts = 0;
      global.fetch = async (_url, init) => {
        assert.equal(init.headers["X-Waho-Planning-Format"], "8");
        attempts++;
        if (!status) throw Error("offline");
        return Response.json({ error: "another_error" }, { status });
      };
      const result = uploadPlanningBackup("example", 1, null, async () => true);
      if (status) assert.equal((await result).status, status);
      else await assert.rejects(result, /offline/);
      assert.equal(attempts, 1);
    }
  } finally {
    global.fetch = previous;
  }
});
