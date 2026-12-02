import test from "node:test";
import assert from "node:assert/strict";
import { academicEvents } from "../../src/lib/calendar/academic.ts";
import { calendarEventSchema } from "../../src/lib/calendar/model.ts";
import * as week from "../../src/lib/calendar/week.ts";

const official = academicEvents([
  {
    id: "break",
    date: "2027-03-14",
    end: "2027-03-20",
    title: "Spring break — no classes",
    categories: ["Spring"],
    noClasses: true,
    kind: "holiday",
  },
  {
    id: "offices",
    date: "2027-03-21",
    end: "2027-03-21",
    title: "Offices closed",
    categories: [],
    noClasses: false,
    kind: "holiday",
  },
]);

test("official no-class metadata survives calendar validation without treating office closures as class holidays", () => {
  assert.equal(calendarEventSchema.parse(official[0]).noClasses, true);
  assert.equal(calendarEventSchema.parse(official[1]).noClasses, false);
});

test("only official all-day no-class dates shade a week column, using exclusive date-only boundaries", () => {
  const personal = { ...official[0], id: "personal", noClasses: undefined };
  const timed = {
    ...official[0],
    id: "official-timed",
    allDay: false,
    start: "2027-03-14T23:00:00Z",
    end: "2027-03-15T02:00:00Z",
  };
  const events = [...official, personal, timed];
  assert.deepEqual(week.noClassEventsForDate?.(events, "2027-03-13"), []);
  assert.deepEqual(week.noClassEventsForDate?.(events, "2027-03-14"), [
    official[0],
  ]);
  assert.deepEqual(week.noClassEventsForDate?.(events, "2027-03-20"), [
    official[0],
  ]);
  assert.deepEqual(week.noClassEventsForDate?.(events, "2027-03-21"), []);
  assert.deepEqual(week.noClassEventsForDate?.(events, "2028-03-14"), []);
});

test("week bands stop at exclusive ends, clip at week boundaries and keep simultaneous events separate", () => {
  const days = [
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
    "2027-01-03",
  ];
  const event = (id, start, end) => ({ ...official[0], id, start, end });
  const entries = [
    event("next", "2027-01-04", "2027-01-05"),
    event("one", "2026-12-28", "2026-12-29"),
    event("recess", "2026-12-24", "2027-01-02"),
    event("new-year", "2027-01-01", "2027-01-02"),
    event("continues", "2027-01-03", "2027-01-06"),
  ];
  assert.deepEqual(
    week
      .weekEventBands(week.allDayEventsByDate(entries, days))
      .map(({ event, first, last }) => [event.id, first, last]),
    [
      ["recess", 0, 4],
      ["one", 0, 0],
      ["new-year", 4, 4],
      ["continues", 6, 6],
    ],
  );
});
