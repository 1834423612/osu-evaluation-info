import { test } from "node:test";
import assert from "node:assert/strict";
import {
  simulateSchedule,
  simulationDiagnostics,
  conflictsForMeeting,
  semesterCatalogCode,
  sessionSectionsForTerm,
} from "../../src/lib/planning/simulation.ts";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
import { mergeSnapshots } from "../../src/lib/planning/snapshots.ts";
import { timetableMeetings } from "../../src/lib/planning/timetable.ts";
import { calendarFromSimulation } from "../../src/lib/calendar/schedules.ts";
const preferences = { compact: true, buffer: 10, blocked: [] };
const section = (id, start, end, day = 0, dates = {}) => ({
  classNumber: id,
  section: id,
  component: "Lecture",
  enrollmentStatus: "Open",
  meetings: [{ days: [day], startTime: start, endTime: end, ...dates }],
});
const course = (number, sections) => ({
  subject: "CSE",
  catalogNumber: number,
  sections,
});
test("semester codes use OSU Spring, Summer and Autumn identifiers", () => {
  assert.equal(semesterCatalogCode("Spring2027"), "1272");
  assert.equal(semesterCatalogCode("Autumn2026"), "1268");
  assert.equal(semesterCatalogCode("Summer2027"), "1274");
  assert.throws(() => semesterCatalogCode("unassigned"));
});

// Spring 2027 Columbus class 3862 has four upstream meeting numbers. Rows
// 3, 4 and 5 describe the same Wednesday evening, with no room supplied.
function accounting() {
  const dates = { startDate: "2027-01-11", endDate: "2027-04-26" };
  const lecture = section("3862", "8:00 am", "8:55 am", 2, {
    ...dates,
    location: "Schoenbaum Hall 105",
  });
  lecture.section = "0100";
  lecture.session = "Regular Academic Term";
  lecture.instructionMode = "Hybrid Delivery";
  for (let i = 0; i < 3; i++)
    lecture.meetings.push({
      ...dates,
      days: [2],
      startTime: "7:15 pm",
      endTime: "9:00 pm",
      location: null,
    });
  return { key: "ACCTMIS 2200", sections: [lecture] };
}

test("duplicate Wednesday rows in a single OSU class do not block automatic or pinned schedules", () => {
  const choice = accounting();
  const original = structuredClone(choice);
  assert.deepEqual(simulationDiagnostics([choice], preferences).conflicts, []);
  for (const fixed of [{}, { [choice.key]: ["3862"] }]) {
    const result = simulateSchedule(
      [
        {
          subject: "ACCTMIS",
          catalogNumber: "2200",
          sections: choice.sections,
        },
      ],
      fixed,
      preferences,
    );
    assert.equal(result.alternatives.length, 1);
    assert.equal(result.conflicts.length, 0);
    assert.equal(result.choices[0].sections[0].meetings.length, 2);
  }
  assert.deepEqual(choice, original);
});

test("a repeated meeting still conflicts once with a blocked time and with another course", () => {
  const evening = section("1234", "20:00", "21:30", 2);
  const { conflicts } = simulationDiagnostics(
    [accounting(), { key: "CSE 1223", sections: [evening] }],
    { ...preferences, blocked: [{ days: [2], start: 1155, end: 1170 }] },
  );
  assert.deepEqual(
    conflicts.map((c) => [c.reason, c.start, c.end]),
    [
      ["blocked", 1155, 1170],
      ["overlap", 1200, 1260],
    ],
  );
});

test("each unique class period appears once on the grid and once per occurrence in the saved calendar", () => {
  const choices = [accounting()];
  const rows = timetableMeetings(choices);
  assert.deepEqual(
    rows.map((r) => [r.slots[0].start, r.slots[0].end, r.location]),
    [
      [480, 535, "Schoenbaum Hall 105"],
      [1155, 1260, null],
    ],
  );
  assert.equal(rows[1].sessionDates, "2027-01-11 – 2027-04-26");
  const calendar = calendarFromSimulation(
    emptyPlan(),
    "Spring2027",
    choices,
    [],
    "accounting",
  );
  assert.equal(calendar.events.length, 30);
  assert.equal(new Set(calendar.events.map((e) => e.start)).size, 30);
});

test("different Wednesday dates in the same class keep independent details and conflict markers", () => {
  const choice = accounting();
  const evening = choice.sections[0].meetings[1];
  const dated = (date) => ({ ...evening, startDate: date, endDate: date });
  choice.sections[0].meetings = [dated("2027-01-13"), dated("2027-01-20")];
  const other = {
    key: "CSE 1223",
    sections: [section("1234", "20:00", "21:30", 2, dated("2027-01-20"))],
  };
  const { conflicts } = simulationDiagnostics([choice, other], preferences);
  assert.equal(conflicts.length, 1);
  const rows = timetableMeetings([choice]);
  assert.equal(rows.length, 2);
  const matching = (i, date) =>
    conflictsForMeeting(conflicts, { ...rows[i], ...rows[i].slots[0] }, date)
      .length;
  assert.equal(matching(0), 0);
  assert.equal(matching(1), 1);
  assert.equal(matching(0, "2027-01-13"), 0);
  assert.equal(matching(1, "2027-01-20"), 1);
  assert.equal(rows[0].sessionDates, "2027-01-13");
});

test("coincident rows keep distinct locations and real overlaps, even in one class", () => {
  const choice = accounting();
  const first = choice.sections[0].meetings[0];
  choice.sections[0].meetings = [first, { ...first, location: "Other Hall" }];
  assert.equal(
    simulationDiagnostics([choice], preferences).conflicts.length,
    1,
  );
  assert.equal(timetableMeetings([choice]).length, 2);
  choice.sections[0].meetings = [first, { ...first, startTime: "8:10 am" }];
  assert.equal(
    simulationDiagnostics([choice], preferences).conflicts.length,
    1,
  );
});

test("multi-day rows deduplicate only their shared day", () => {
  const choice = accounting();
  const first = choice.sections[0].meetings[0];
  choice.sections[0].meetings = [
    { ...first, days: [0, 2] },
    { ...first, days: [2, 4] },
  ];
  const rows = timetableMeetings([choice]);
  assert.deepEqual(
    rows.flatMap((r) => r.slots.map((s) => s.day)),
    [0, 2, 4],
  );
  assert.equal(
    simulationDiagnostics([choice], preferences).conflicts.length,
    0,
  );
});
test("cached course details do not treat credit or unassigned planner buckets as semesters", () => {
  const cached = {
    ...course("2111", [section("0010", "09:00", "10:00")]),
    termCode: "1272",
  };
  for (const bucket of [
    "credit",
    "unassigned",
    "Transfer Credits",
    "Exam Credits",
    "",
  ])
    assert.deepEqual(sessionSectionsForTerm(cached, bucket), []);
  assert.equal(sessionSectionsForTerm(cached, "Spring2027").length, 1);
  assert.deepEqual(sessionSectionsForTerm(cached, "Autumn2026"), []);
  assert.deepEqual(sessionSectionsForTerm(cached, "Spring2027", "missing"), []);
});

test("simulation fills an unselected section around fixed classes", () => {
  const result = simulateSchedule(
    [
      course("1111", [section("a", "09:00", "10:00")]),
      course("2222", [
        section("b", "09:30", "10:30"),
        section("c", "10:10", "11:10"),
      ]),
    ],
    { "CSE 1111": ["a"] },
    preferences,
  );
  assert.equal(result.choices[1].sections[0].classNumber, "c");
  assert.equal(result.conflicts.length, 0);
});
test("fixed conflicting classes remain fixed and identify both courses", () => {
  const result = simulateSchedule(
    [
      course("1111", [section("a", "09:00", "10:00")]),
      course("2222", [
        section("b", "09:30", "10:30"),
        section("c", "12:00", "13:00"),
      ]),
    ],
    { "CSE 2222": ["b"] },
    preferences,
  );
  assert.equal(result.choices[1].sections[0].classNumber, "b");
  assert.equal(result.conflicts.length, 1);
});
test("diagnostics identify exact sections, overlap, blocked time and insufficient travel separately", () => {
  const { conflicts } = simulationDiagnostics(
    [
      {
        key: "CSE 1111",
        sections: [
          section("001", "09:00", "10:00"),
          { ...section("002", "14:00", "14:50"), component: "Laboratory" },
        ],
      },
      { key: "CSE 2222", sections: [section("003", "09:40", "10:30")] },
      { key: "CSE 3333", sections: [section("004", "10:35", "11:30")] },
    ],
    { ...preferences, blocked: [{ days: [0], start: 550, end: 560 }] },
  );
  assert.deepEqual(
    conflicts.map(({ reason, start, end }) => [reason, start, end]),
    [
      ["blocked", 550, 560],
      ["overlap", 580, 600],
      ["buffer", 630, 635],
    ],
  );
  assert.deepEqual(
    conflicts[1].meetings.map((meeting) => meeting.classNumber),
    ["003", "001"],
  );
  assert.equal(conflicts[2].requiredMinutes, 10);
  assert.equal(conflicts[0].meetings.length, 1);
  assert.equal(conflicts[0].right, "blocked");
});
test("a lecture and its own lab remain separately identifiable on a conflicting weekday", () => {
  const lecture = section("01", "08:30", "09:20");
  lecture.meetings[0].days = [0, 2];
  const lab = {
    ...section("02", "09:10", "09:50", 2),
    component: "Laboratory",
  };
  const { conflicts } = simulationDiagnostics(
    [{ key: "CSE 1111", sections: [lecture, lab] }],
    preferences,
  );
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].day, 2);
  assert.deepEqual(
    conflicts[0].meetings.map(({ classNumber }) => classNumber),
    ["01", "02"],
  );
  const meeting = conflicts[0].meetings[0];
  assert.deepEqual(conflictsForMeeting(conflicts, { ...meeting, day: 0 }), []);
  assert.equal(conflictsForMeeting(conflicts, meeting).length, 1);
});
test("a second-session conflict does not mark the first teaching weeks", () => {
  const { conflicts } = simulationDiagnostics(
    [
      { key: "MATH 1111", sections: [section("001", "09:00", "10:00")] },
      {
        key: "CSE 1111",
        sections: [
          section("002", "09:30", "11:00", 0, { startDate: "2027-03-01" }),
        ],
      },
    ],
    preferences,
  );
  const event = conflicts[0].meetings[1];
  assert.equal(conflictsForMeeting(conflicts, event, "2027-03-08").length, 1);
  assert.equal(conflictsForMeeting(conflicts, event, "2027-02-15").length, 0);
});
test("simulation exposes ranked, distinct compatible timetables without fixing automatic sections", () => {
  const result = simulateSchedule(
    [
      course("1111", [section("fixed", "09:00", "10:00")]),
      course("2222", [
        section("overlap", "09:30", "10:30"),
        section("near", "10:10", "11:00"),
        section("later", "12:00", "13:00"),
      ]),
    ],
    { "CSE 1111": ["fixed"] },
    preferences,
  );
  assert.equal(result.alternatives.length, 2);
  assert.deepEqual(result.choices, result.alternatives[0].choices);
  assert.deepEqual(
    result.alternatives.map(
      (option) => option.choices[1].sections[0].classNumber,
    ),
    ["near", "later"],
  );
  assert.ok(
    result.alternatives.every((option) => option.conflicts.length === 0),
  );
  assert.ok(
    result.alternatives.every(
      (option) => option.choices[0].sections[0].classNumber === "fixed",
    ),
  );
  const pinned = simulateSchedule(
    [
      course("2222", [
        section("near", "10:10", "11:00"),
        section("later", "12:00", "13:00"),
      ]),
    ],
    { "CSE 2222": ["later"] },
    preferences,
  );
  assert.equal(pinned.alternatives.length, 1);
  assert.equal(pinned.choices[0].sections[0].classNumber, "later");
});
test("simulation alternatives stay bounded and retain a diagnosed result when every choice conflicts", () => {
  const result = simulateSchedule(
    [
      course(
        "1111",
        Array.from({ length: 80 }, (_, i) =>
          section(String(i), "09:00", "10:00", i % 5),
        ),
      ),
    ],
    {},
    preferences,
  );
  assert.ok(result.alternatives.length > 1);
  assert.ok(result.alternatives.length <= 24);
  assert.equal(
    new Set(
      result.alternatives.map((a) => a.choices[0].sections[0].classNumber),
    ).size,
    result.alternatives.length,
  );
  assert.equal(result.capped, true);
  const blocked = simulateSchedule(
    [
      course("1111", [
        section("a", "09:00", "10:00"),
        section("b", "11:00", "12:00"),
      ]),
    ],
    {},
    { ...preferences, blocked: [{ days: [0], start: 0, end: 1440 }] },
  );
  assert.deepEqual(blocked.alternatives, []);
  assert.equal(blocked.diagnosticFallback.conflicts.length, 1);
  assert.deepEqual(blocked.conflicts, blocked.diagnosticFallback.conflicts);
  assert.equal(blocked.report.result, "infeasible");
  assert.deepEqual(simulateSchedule([], {}, preferences).alternatives, []);
});
test("blocked days and compact preferences select a suitable alternative", () => {
  const courses = [
    course("1111", [section("a", "09:00", "10:00", 1)]),
    course("2222", [
      section("b", "10:10", "11:00", 0),
      section("c", "10:10", "11:00", 1),
      section("d", "15:00", "16:00", 1),
    ]),
  ];
  const result = simulateSchedule(
    courses,
    {},
    { ...preferences, blocked: [{ days: [0], start: 0, end: 1440 }] },
  );
  assert.equal(result.choices[1].sections[0].classNumber, "c");
  assert.equal(result.conflicts.length, 0);
});
test("different sessions can share a time and missing times remain unknown", () => {
  const first = section("a", "09:00", "10:00", 0, {
    startDate: "2027-01-01",
    endDate: "2027-02-28",
  });
  const second = section("b", "09:00", "10:00", 0, {
    startDate: "2027-03-01",
    endDate: "2027-04-30",
  });
  assert.equal(
    simulationDiagnostics(
      [
        { key: "a", sections: [first] },
        { key: "b", sections: [second] },
      ],
      preferences,
    ).conflicts.length,
    0,
  );
  const result = simulateSchedule(
    [course("1111", [{ ...first, meetings: [] }]), course("2222", [])],
    {},
    preferences,
  );
  assert.deepEqual(result.unknown, ["CSE 1111"]);
  assert.deepEqual(result.unavailable, ["CSE 2222"]);
});
test("simulation preferences and selected sections survive validation and imports", () => {
  const plan = emptyPlan();
  plan.schedule.sectionChoices = { Spring2027: { "CSE 1111": ["12345"] } };
  plan.schedule.simulationPreferences = { Spring2027: preferences };
  assert.deepEqual(
    mergeSnapshots(planSchema.parse(plan), emptyPlan()).schedule.sectionChoices,
    plan.schedule.sectionChoices,
  );
  assert.throws(() =>
    planSchema.parse({
      ...plan,
      schedule: {
        ...plan.schedule,
        simulationPreferences: {
          Spring2027: {
            ...preferences,
            blocked: [{ days: [0], start: 900, end: 800 }],
          },
        },
      },
    }),
  );
});

test("invalid dates do not crash the simulator and closed sections remain flagged", () => {
  const a = section("a", "09:00", "10:00", 0, {
    startDate: "invalid",
    endDate: "invalid",
  });
  a.enrollmentStatus = "Closed";
  a.availabilityState = "ready";
  a.availability = {
    source: "official-availability",
    fetchedAt: "2026-11-23T12:00:00Z",
    isOpen: false,
    enrollmentStatus: "Closed",
    enrollmentCapacity: null,
    enrollmentTotal: null,
    availableSeats: 0,
    waitlistCapacity: null,
    waitlistTotal: null,
  };
  const result = simulateSchedule(
    [course("1111", [a]), course("2222", [section("b", "09:30", "10:30")])],
    {},
    preferences,
  );
  assert.equal(result.conflicts.length, 1);
  assert.deepEqual(result.restricted, ["CSE 1111"]);
});

test("verified zero seats and waitlists remain restricted even with missing status text", () => {
  const current = (id, availability) => ({
    ...section(id, "09:00", "10:00"),
    enrollmentStatus: "Open",
    availabilityState: "ready",
    availability: {
      source: "official-availability",
      fetchedAt: "2026-11-23T12:00:00Z",
      isOpen: null,
      enrollmentStatus: "",
      enrollmentCapacity: 30,
      enrollmentTotal: 30,
      availableSeats: 0,
      waitlistCapacity: 10,
      waitlistTotal: 0,
      ...availability,
    },
  });
  const result = simulateSchedule(
    [
      course("1111", [current("full", {})]),
      course("2222", [
        current("wait", { enrollmentStatus: "Wait List", waitlistTotal: 3 }),
      ]),
    ],
    {},
    { ...preferences, buffer: 0 },
  );
  assert.deepEqual(result.restricted, ["CSE 1111", "CSE 2222"]);
});
