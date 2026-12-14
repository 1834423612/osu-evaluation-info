import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { PGlite } from "@electric-sql/pglite";
import ICAL from "ical.js";
import { snapshot } from "../user-data/fixtures.mjs";
import { emptyPlan } from "../../src/lib/planning/model.ts";
import { calendarSchema } from "../../src/lib/calendar/model.ts";
test("calendar feeds stay current without exposing private sources, revoke old tokens, and permanent favorite codes renew only on request", async (t) => {
  process.env.USER_DATA_SCHEMA = "osu_calendar_test";
  process.env.DATABASE_URL = "postgresql://synthetic.invalid/test";
  process.env.USER_DATA_SECRET = "synthetic-calendar-test-secret-000000000000";
  const db = new PGlite();
  const query = async (sql, values) => {
    const result = await db.query(sql, values);
    return { ...result, rowCount: result.affectedRows ?? result.rows.length };
  };
  global.osuEvaluationPool = {
    query,
    connect: async () => ({ query, release() {} }),
  };
  const { domainSQL } = await import("../../src/lib/user-data/namespace.ts");
  try {
    await db.exec(
      "CREATE SCHEMA osu_planning_dev;CREATE TABLE osu_planning_dev.academic_calendar(data jsonb)",
    );
    for (const file of [
      "20261114_user_data_base.sql",
      "20261114_sharing.sql",
      "20261114_share_requests.sql",
      "20261116_planning.sql",
      "20261117_calendars.sql",
      "20261117_calendar_refresh.sql",
      "20261117_sharing_permanent.sql",
    ])
      await db.exec(
        domainSQL(
          await readFile(
            new URL("../../db/migrations/" + file, import.meta.url),
            "utf8",
          ),
        ),
      );
    const { writePlanningBackup } =
      await import("../../src/lib/planning/cloud.ts");
    const { publishCalendar, publicCalendar } =
      await import("../../src/lib/calendar/sharing.ts");
    const official = {
      id: "holiday",
      date: "2027-01-18",
      end: "2027-01-18",
      title: "Official holiday",
      kind: "holiday",
      noClasses: true,
      categories: [],
    };
    await query(
      "INSERT INTO osu_planning_dev.academic_calendar(data) VALUES($1)",
      [JSON.stringify(official)],
    );
    const officialPlan = emptyPlan();
    officialPlan.schedule.calendars = [
      calendarSchema.parse({
        id: "combined",
        title: "With official dates",
        kind: "combined",
        sourceIds: ["osu-official-holidays"],
        reminders: [60, 1440],
        includeAcademic: true,
        range: { start: "2027-01-01", end: "2027-02-01" },
        events: [],
        updatedAt: "2027-01-01",
      }),
    ];
    await writePlanningBackup("official-owner", 0, officialPlan);
    const officialLink = await publishCalendar("official-owner", {
      calendarIds: ["combined"],
      categories: ["holiday"],
      nickname: "",
      expiresIn: 0,
    });
    const officialShared = await publicCalendar(
      officialLink.id,
      officialLink.token,
    );
    assert.equal(
      officialShared.calendars[0].events.length,
      1,
      "overlay and reference do not duplicate the same date",
    );
    assert.deepEqual(
      officialShared.calendars[0].events[0].reminders,
      [60, 1440],
    );
    await query("UPDATE osu_planning_dev.academic_calendar SET data=$1", [
      JSON.stringify({ ...official, title: "Updated official date" }),
    ]);
    assert.equal(
      (await publicCalendar(officialLink.id, officialLink.token)).calendars[0]
        .events[0].title,
      "Updated official date",
    );
    await t.test(
      "existing combined and direct official links render the owner’s current preference in JSON and iCalendar",
      async () => {
        const sourceTitle =
          "Thanksgiving Day; no classes, offices closed | Autumn semester, 7-week session 2";
        await query("UPDATE osu_planning_dev.academic_calendar SET data=$1", [
          JSON.stringify({ ...official, title: sourceTitle }),
        ]);
        const personal = calendarSchema.parse({
          id: "notes",
          title: "My dates",
          kind: "personal",
          includeAcademic: false,
          updatedAt: "2027-01-02",
          events: [
            {
              id: "mine",
              title: sourceTitle,
              description: "My notes",
              start: "2027-01-18",
              end: "2027-01-19",
              category: "event",
              allDay: true,
            },
          ],
        });
        const imported = calendarSchema.parse({
          ...personal,
          id: "imported",
          kind: "feed",
          title: "Imported ICS",
          refreshedAt: new Date().toISOString(),
          events: [
            { ...personal.events[0], id: "import", description: "Feed notes" },
          ],
        });
        officialPlan.schedule.calendars.push(personal, imported);
        officialPlan.schedule.calendars[0].sourceIds.push(
          personal.id,
          imported.id,
        );
        const updated = await writePlanningBackup(
          "official-owner",
          1,
          officialPlan,
        );
        const linkInput = {
          categories: ["holiday", "event"],
          nickname: "",
          expiresIn: 604800,
        };
        const mixed = await publishCalendar("official-owner", {
          ...linkInput,
          calendarIds: ["combined"],
        });
        const direct = await publishCalendar("official-owner", {
          ...linkInput,
          calendarIds: ["osu-official-holidays"],
        });
        const other = await publishCalendar("second-owner", {
          ...linkInput,
          calendarIds: ["osu-official-holidays"],
        });
        await assert.rejects(
          publishCalendar("second-owner", {
            ...linkInput,
            calendarIds: ["combined"],
          }),
          { code: "calendar_not_synced" },
        );
        const hook = registerHooks({
          resolve(specifier, context, nextResolve) {
            if (specifier.startsWith("@/lib/"))
              return nextResolve(
                new URL(
                  "../../src/" + specifier.slice(2) + ".ts",
                  import.meta.url,
                ).href,
                context,
              );
            return nextResolve(specifier, context);
          },
        });
        let publicGET, feedGET, subscriptionGET;
        try {
          ({ GET: publicGET } =
            await import("../../src/app/api/calendar/public/route.ts"));
          ({ GET: feedGET } =
            await import("../../src/app/api/calendar/feed/route.ts"));
          ({ GET: subscriptionGET } =
            await import("../../src/app/api/calendar/feed.ics/route.ts"));
        } finally {
          hook.deregister();
        }
        const read = async (link) => {
          const params = new URLSearchParams({ id: link.id, key: link.token });
          const url = "https://example.org/api/calendar/";
          const json = await publicGET(new Request(url + "public?" + params));
          const feed = await subscriptionGET(new Request(url + "feed.ics?" + params));
          const legacy = await feedGET(new Request(url + "feed?" + params));
          assert.equal(json.status, 200);
          assert.equal(feed.status, 200);
          assert.equal(legacy.status, 200);
          assert.match(feed.headers.get("content-type"), /^text\/calendar\b/i);
          assert.doesNotMatch(feed.headers.get("content-disposition") ?? "", /attachment/i);
          assert.match(feed.headers.get("cache-control"), /no-store/);
          assert.equal(feed.headers.get("location"), null);
          assert.equal(feed.headers.get("set-cookie"), null);
          assert.match(await legacy.text(), /^BEGIN:VCALENDAR\r\n/);
          const data = await json.json();
          assert.equal(
            new Date(data.expiresAt).getTime(),
            new Date(link.expiresAt).getTime(),
          );
          const events = data.calendars[0].events;
          const feedEvents = ICAL.Component.fromString(await feed.text())
            .getAllSubcomponents("vevent")
            .map((entry) => new ICAL.Event(entry));
          assert.equal(feedEvents.length, events.length);
          for (const event of events) {
            const uid =
              link.id +
              "-" +
              (event.id.startsWith("official-")
                ? event.id
                : data.calendars[0].id + "-" + event.id) +
              "@calendar.waho";
            const exported = feedEvents.find((entry) => entry.uid === uid);
            assert.ok(exported, uid);
            assert.equal(exported.summary, event.title);
            assert.equal(exported.description, event.description);
            assert.equal(exported.startDate.toString(), event.start);
            assert.equal(exported.endDate.toString(), event.end);
          }
          const officialEvent = events.find(
            (event) => event.id === "official-holiday",
          );
          const personalEvents = events.filter(
            (event) => event.id !== "official-holiday",
          );
          assert.equal(officialEvent.start, "2027-01-18");
          assert.equal(officialEvent.end, "2027-01-19");
          return { officialEvent, personalEvents };
        };
        const before = await read(mixed);
        for (const [route, get] of [["feed.ics", subscriptionGET], ["feed", feedGET]]) {
          const unavailable = await get(new Request(
            "https://example.org/api/calendar/" + route + "?" +
              new URLSearchParams({ id: mixed.id, key: "X".repeat(43) }),
          ));
          assert.equal(unavailable.status, 404);
          assert.equal(unavailable.headers.get("location"), null);
          assert.doesNotMatch(await unavailable.text(), /VCALENDAR|official-owner/);
        }
        assert.equal(before.officialEvent.title, "Thanksgiving Day");
        assert.equal(
          (await read(direct)).officialEvent.title,
          "Thanksgiving Day",
        );
        assert.equal(before.personalEvents.length, 2);
        assert.ok(
          before.personalEvents.every((event) => event.title === sourceTitle),
        );
        const set = (version, mode, locale) =>
          writePlanningBackup("official-owner", version, {
            ...officialPlan,
            schedule: {
              ...officialPlan.schedule,
              officialCalendarPresentation: { mode, locale },
            },
          });
        const saved = await set(updated.version, "concise", "zh");
        for (const link of [mixed, direct]) {
          const current = await read(link);
          assert.equal(current.officialEvent.title, "感恩节");
        }
        assert.equal(
          (await read(other)).officialEvent.title,
          "Thanksgiving Day",
        );
        const oldClient = await writePlanningBackup(
          "official-owner",
          saved.version,
          {
            ...officialPlan,
            reviewed: true,
          },
        );
        assert.deepEqual(oldClient.plan.schedule.officialCalendarPresentation, {
          mode: "concise",
          locale: "zh",
        });
        await set(oldClient.version, "original", "zh");
        const after = await read(mixed);
        assert.deepEqual(after.personalEvents, before.personalEvents);
        for (const current of [after, await read(direct)]) {
          assert.equal(current.officialEvent.title, sourceTitle);
        }
      },
    );
    const plan = emptyPlan();
    plan.schedule.calendars = [
      calendarSchema.parse({
        id: "calendar-a",
        title: "Synthetic calendar",
        kind: "feed",
        feedUrl: "https://example.edu/private-feed",
        refreshedAt: new Date().toISOString(),
        reminders: [10, 30],
        events: [
          {
            id: "event",
            title: "Synthetic event",
            start: "2027-01-01",
            end: "2027-01-02",
            allDay: true,
            category: "assignment",
          },
        ],
        updatedAt: "2027-01-01",
      }),
    ];
    await writePlanningBackup("account-a", 0, plan);
    const input = {
      calendarIds: ["calendar-a"],
      categories: ["assignment"],
      nickname: "Public nickname",
      expiresIn: 0,
    };
    const link = await publishCalendar("account-a", input);
    assert.equal(link.expiresAt, null);
    const { calendarLinks } = await import("../../src/lib/calendar/sharing.ts");
    assert.match(link.intentProof, /^[a-f0-9]{64}$/);
    assert.equal((await calendarLinks("account-a"))[0].intentProof, link.intentProof);
    const shared = await publicCalendar(link.id, link.token);
    assert.equal(shared.intentProof, link.intentProof);
    assert.equal(shared.calendars[0].events.length, 1);
    assert.deepEqual(shared.calendars[0].events[0].reminders, [10, 30]);
    const { exportCalendar } = await import("../../src/lib/calendar/ical.ts");
    assert.equal(
      (
        exportCalendar(
          "Device subscription",
          shared.calendars[0].events,
          shared.id,
        ).match(/BEGIN:VALARM/g) ?? []
      ).length,
      2,
    );
    assert.doesNotMatch(
      JSON.stringify(shared),
      /private-feed|account-a|fingerprint|feedUrl/,
    );
    const same = await publishCalendar("account-a", input);
    assert.equal(same.id, link.id);
    assert.equal(same.token, link.token);
    assert.equal(same.intentProof, link.intentProof);
    plan.schedule.calendars[0].events[0].title = "Changed event";
    await writePlanningBackup("account-a", 1, plan);
    assert.equal(
      (await publicCalendar(link.id, link.token)).calendars[0].events[0].title,
      "Changed event",
    );
    await query(
      "UPDATE osu_calendar_test.calendar_link SET revoked_at=now() WHERE id=$1",
      [link.id],
    );
    await assert.rejects(publicCalendar(link.id, link.token));
    const replaced = await publishCalendar("account-a", input);
    assert.notEqual(replaced.token, link.token);
    assert.equal(replaced.id, link.id);
    assert.notEqual(replaced.intentProof, link.intentProof);
    assert.equal((await calendarLinks("account-a"))[0].intentProof, replaced.intentProof);
    await assert.rejects(publicCalendar(link.id, link.token));
    const { refreshStoredFeeds } =
      await import("../../src/lib/calendar/refresh.ts");
    const refreshPlan = emptyPlan();
    refreshPlan.schedule.calendars = [
      calendarSchema.parse({
        ...plan.schedule.calendars[0],
        refreshedAt: "2020-01-01",
      }),
    ];
    await writePlanningBackup("refresh-owner", 0, refreshPlan);
    let reads = 0;
    const refreshed = await refreshStoredFeeds(
      "refresh-owner",
      ["calendar-a"],
      refreshPlan.schedule.calendars,
      async () => {
        reads++;
        return "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:updated\r\nDTSTART;VALUE=DATE:20270111\r\nDTEND;VALUE=DATE:20270112\r\nSUMMARY:Updated subscription\r\nEND:VEVENT\r\nEND:VCALENDAR";
      },
    );
    assert.equal(refreshed[0].events[0].title, "Updated subscription");
    assert.equal(refreshed[0].title, "Synthetic calendar");
    assert.deepEqual(refreshed[0].reminders, [10, 30]);
    await refreshStoredFeeds(
      "refresh-owner",
      ["calendar-a"],
      refreshPlan.schedule.calendars,
      async () => {
        reads++;
        throw Error("outage");
      },
    );
    assert.equal(reads, 1, "database lease prevents duplicate source reads");
    await query(
      "UPDATE osu_calendar_test.calendar SET refresh_after='-infinity',data=jsonb_set(data,'{refreshedAt}','\"2020-01-01\"') WHERE owner_id='refresh-owner'",
    );
    const kept = await refreshStoredFeeds(
      "refresh-owner",
      ["calendar-a"],
      refreshPlan.schedule.calendars,
      async () => {
        throw Error("outage");
      },
    );
    assert.equal(kept[0].events[0].title, "Updated subscription");
    await query(
      "INSERT INTO osu_calendar_test.principal(id) VALUES('u:account-a')",
    );
    const {
      createShare,
      readShare,
      resolveShareCode,
      manageShare,
      listShares,
    } = await import("../../src/lib/user-data/sharing.ts");
    const actor = { id: "u:account-a", owners: ["u:account-a"] };
    const favorite = await createShare(actor, {
      snapshot,
      visibility: "public",
      expiresIn: 0,
    });
    assert.equal(favorite.expiresAt, null);
    assert.equal((await readShare(favorite.id)).id, favorite.id);
    await query(
      "UPDATE osu_calendar_test.share_code SET expires_at=now()-interval '1 hour' WHERE share_id=$1",
      [favorite.id],
    );
    await assert.rejects(resolveShareCode(favorite.code));
    assert.equal((await listShares(actor.owners)).length, 1);
    const renewed = await manageShare(actor, favorite.id, "renew-code");
    assert.match(renewed.code, /^\d{6}$/);
    assert.equal((await resolveShareCode(renewed.code)).id, favorite.id);
    assert.equal((await listShares(actor.owners)).length, 1);
    assert.equal(
      (await manageShare(actor, favorite.id, "renew-code")).code,
      renewed.code,
    );
    await assert.rejects(
      manageShare(
        { id: "u:other", owners: ["u:other"] },
        favorite.id,
        "renew-code",
      ),
    );
  } finally {
    global.osuEvaluationPool = undefined;
    await db.close();
  }
});
