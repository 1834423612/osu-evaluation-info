import test from "node:test";
import assert from "node:assert/strict";
import {
  busyFragment,
  exportWeek,
  teachingWeeks,
  readBusy,
  weekOf,
  weekStarts,
  timetableWeek,
  weekRange,
} from "../../src/lib/timetable/week.ts";
const base = {
  start: "2026-10-28",
  end: "2026-11-11",
  holidays: [],
  courses: [],
  meetings: [],
};
const meeting = (date, start, end) => ({
  date,
  start,
  end,
  code: "MATH 1151",
  instructors: ["Name"],
  location: "Private",
  campus: "COL",
});
test("semester handout keeps split sessions, holidays, overlapping availability and never doubles weekly repeats", () => {
  const table = {
    ...base,
    start: "2026-10-26",
    end: "2026-11-16",
    holidays: [
      {
        date: "2026-11-02",
        end: "2026-11-02",
        noClasses: true,
        kind: "holiday",
        title: "No classes",
      },
    ],
    meetings: ["2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16"]
      .map((date) => meeting(date, 550, 605))
      .concat([
        { ...meeting("2026-11-15", 600, 660), code: "LAB 1100" },
        { ...meeting("2026-11-16", 600, 645), code: "Second class" },
      ]),
  };
  const rendered = exportWeek(table, "2026-11-02", true, false);
  assert.equal(rendered.meetings.length, 3);
  assert.equal(rendered.days, 7);
  assert.deepEqual(rendered.meetings[0].weeks, [1, 3, 4]);
  assert.equal(teachingWeeks(rendered.meetings[0].weeks, "zh"), "第 1、3–4 周");
  assert.equal(
    exportWeek(table, "2026-11-02", false, false).meetings.length,
    0,
  );
  const busy = exportWeek(table, "2026-11-02", true, true);
  assert.equal(busy.meetings.length, 2);
  assert.equal(busy.meetings[0].end, 645);
  assert.doesNotMatch(JSON.stringify(busy), /Private|MATH|Name|COL|LAB/);
});
test("weeks keep all seven wall dates across DST, and include real weekend classes", () => {
  assert.deepEqual(weekStarts(base), [
    "2026-10-26",
    "2026-11-02",
    "2026-11-09",
  ]);
  assert.equal(weekOf("2026-11-01"), "2026-10-26");
  assert.match(weekRange("2026-10-26", "en"), /Nov/);
  const week = timetableWeek(
    {
      ...base,
      meetings: [
        meeting("2026-11-01", 440, 540),
        meeting("2026-11-02", 600, 620),
      ],
    },
    "2026-10-26",
  );
  assert.equal(week.days, 7);
  assert.equal(week.start, 420);
  assert.equal(week.meetings.length, 1);
  assert.equal(week.meetings[0].day, 6);
});
test("only time ranges survive a manager link and adjacent busy sessions are merged", () => {
  const w = timetableWeek(
    {
      ...base,
      meetings: [
        meeting("2026-11-02", 670, 770),
        meeting("2026-11-02", 610, 720),
        meeting("2026-11-02", 770, 810),
        meeting("2026-11-04", 440, 490),
      ],
    },
    "2026-11-02",
  );
  assert.deepEqual(
    w.meetings.map((m) => m.lanes),
    [2, 2, 1, 1],
  );
  const v = busyFragment(w);
  assert.equal(v, "1.2026-11-02.0-610-810.2-440-490");
  const result = readBusy(v);
  assert.doesNotMatch(JSON.stringify(result), /Private|MATH|Name|COL/);
  assert.equal(result.meetings.length, 2);
  assert.deepEqual(result.courses, []);
  assert.equal(busyFragment(timetableWeek(base, "2026-11-02")), null);
  for (const part of [
    "",
    "1.2026-11-03.0-0-120",
    "1.2026-11-02.0-0-9999",
    v + ".2-441-445",
    v + "#secrets",
    v + ".7-480-490",
    "1.2026-02-30.0-20-40",
  ])
    assert.throws(() => readBusy(part));
});
test("official no-class ranges suppress even overlapping blocks on screen and in exports", () => {
  const w = timetableWeek(
    {
      ...base,
      meetings: [
        meeting("2026-11-04", 600, 710),
        meeting("2026-11-03", 600, 680),
      ],
      holidays: [
        {
          date: "2026-11-03",
          end: "2026-11-05",
          noClasses: true,
          title: "No classes",
        },
      ],
    },
    "2026-11-02",
  );
  assert.equal(w.meetings.length, 0);
  assert.deepEqual(w.closed, [false, true, true, true, false, false, false]);
  assert.equal(busyFragment(w), null);
});
