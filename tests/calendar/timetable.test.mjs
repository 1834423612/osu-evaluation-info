import test from "node:test";
import assert from "node:assert/strict";
import { emptyPlan } from "../../src/lib/planning/model.ts";
import {
  registeredTerms,
  timetableSelection,
  saveTimetableSections,
  timetableOptions,
  projectTimetable,
  publicTimetable,
  timetableCalendar,
} from "../../src/lib/calendar/timetable.ts";

const row = {
  subject: "MATH",
  number: "1151",
  kind: "course",
  status: "in-progress",
  title: "Private note",
  section: "0010",
  credits: 5,
  page: 1,
};
const term = "Autumn2026",
  plan = () => ({
    ...emptyPlan(),
    semesters: [{ term, campus: "COL", courses: [row] }],
  });
const meeting = {
  days: [0, 2],
  startTime: "9:00 am",
  endTime: "9:50 am",
  startDate: "2026-08-31",
  endDate: "2026-09-09",
  location: "Classroom 102",
};
const section = {
  classNumber: "54321",
  section: "0010",
  component: "Lecture",
  instructionMode: "Distance Learning",
  session: "Full Term",
  instructors: [{ name: "Test instructor", email: "test@example.com" }],
  meetings: [meeting],
};
const course = {
  subject: "MATH",
  catalogNumber: "1151",
  title: "Calculus I",
  campusCode: "COL",
  termCode: "1268",
  sections: [section],
};
const holiday = {
  id: "1",
  date: "2026-09-07",
  end: "2026-09-07",
  title: "Labor Day, no classes",
  kind: "holiday",
  noClasses: true,
  categories: [],
};

test("complete missing sections by number without changing grade evidence or another term", () => {
  const p = plan();
  p.semesters[0].courses = [{ ...row, section: "10" }];
  p.schedule.sectionChoices = {
    Spring2027: { "MATH 1151": ["11111"] },
    [term]: { "PSYCH 1100": ["9631"] },
  };
  const lab = {
    ...section,
    classNumber: "65432",
    section: "0030",
    component: "Lab",
    meetings: [
      { ...meeting, days: [2], startTime: "11:00 am", endTime: "11:55 am" },
    ],
  };
  const data = {
    ...course,
    sections: [section, lab, { ...lab, section: "0040", classNumber: "74567" }],
  };
  const before = projectTimetable(p, term, [data], []);
  assert.equal(before.courses[0].unresolved, true);
  assert.equal(before.courses[0].sections.length, 1);
  assert.equal(timetableOptions(p, term, data).locked.size, 1);
  assert.equal(timetableOptions(p, term, { ...data, termCode: "1272" }), null);
  const key = timetableSelection(p, term);
  const changed = saveTimetableSections(p, term, key, "MATH 1151", "COL", [
    "65432",
  ]);
  assert.equal(changed.semesters, p.semesters);
  assert.deepEqual(
    changed.schedule.sectionChoices.Spring2027,
    p.schedule.sectionChoices.Spring2027,
  );
  assert.deepEqual(changed.schedule.sectionChoices[term]["PSYCH 1100"], [
    "9631",
  ]);
  assert.throws(() =>
    saveTimetableSections(changed, term, key, "MATH 1151", "COL", ["74567"]),
  );
  const after = projectTimetable(changed, term, [data], []);
  assert(!after.courses[0].unresolved);
  assert(after.meetings.some((m) => m.classNumber === "65432"));
  assert(!after.meetings.some((m) => m.classNumber === "74567"));
  assert.doesNotMatch(
    JSON.stringify(publicTimetable(after, false)),
    /65432|74567|9631/,
  );
});
test("only actual in-progress or explicitly registered courses in real terms are shown", () => {
  const p = plan();
  p.semesters.push(
    {
      term: "Spring 2027",
      courses: [
        { ...row, number: "1152", status: "planned", userStatus: "registered" },
      ],
    },
    {
      term: "Autumn2027",
      courses: [
        { ...row, number: "1153", status: "planned" },
        { ...row, number: "1154", userStatus: "dropped-no-w" },
        { ...row, number: "1155", status: "completed" },
        { ...row, number: "1156", evidenceRole: "option" },
      ],
    },
    {
      term: "Summer2027",
      creditOrigin: "transfer",
      courses: [{ ...row, number: "1157" }],
    },
  );
  assert.deepEqual(registeredTerms(p).sort(), [term, "Spring2027"]);
});
test("uses meeting dates, deduplicates repeated days and skips only official no-class periods", () => {
  const d = projectTimetable(
    plan(),
    term,
    [{ ...course, sections: [{ ...section, meetings: [meeting, meeting] }] }],
    [
      holiday,
      {
        ...holiday,
        date: "2026-09-02",
        end: "2026-09-02",
        title: "Offices closed",
        noClasses: false,
      },
    ],
  );
  assert.deepEqual(
    d.meetings.map((m) => m.date),
    ["2026-08-31", "2026-09-02", "2026-09-09"],
  );
  assert(d.meetings.every((m) => m.online && m.start === 540 && m.end === 590));
  assert.equal(d.holidays.length, 1);
  assert.equal(d.unscheduled.length, 0);
  assert.deepEqual(d.courses[0].sections[0].instructors, ["Test instructor"]);
  const pub = publicTimetable(d, false);
  assert.doesNotMatch(
    JSON.stringify(pub),
    /Classroom|Private note|Test instructor|test@example|54321|0010/,
  );
  assert.equal(publicTimetable(d, true).meetings[0].location, meeting.location);
  const feed = timetableCalendar(pub);
  assert.equal(feed.events[0].start, "2026-08-31T13:00:00.000Z");
  assert.equal(feed.events.length, 3);
});
test("preserves untimed online sections, refuses arbitrary first sections and campus or term mismatches", () => {
  const p = plan();
  p.semesters[0].courses = [{ ...row, section: undefined }];
  const dl = {
    ...section,
    classNumber: "45678",
    section: "0020",
    meetings: [],
  };
  const roster = { ...course, sections: [section, dl] };
  assert.equal(
    projectTimetable(p, term, [roster], []).courses[0].unresolved,
    true,
  );
  p.schedule.sectionChoices = { [term]: { "MATH 1151": ["45678"] } };
  const d = projectTimetable(p, term, [roster], []);
  assert.equal(d.unscheduled[0].classNumber, "45678");
  assert.equal(d.meetings.length, 0);
  assert.equal(timetableCalendar(d).events.length, 0);
  for (const bad of [{ termCode: "1264" }, { campusCode: "NWK" }]) {
    const missing = projectTimetable(p, term, [{ ...roster, ...bad }], []);
    assert.equal(missing.courses[0].unresolved, true);
    assert.equal(missing.unscheduled.length, 0);
  }
});
test("an imported lecture survives a conflicting simulation choice and a separate lab can still be added", () => {
  const p = plan();
  const alternative = { ...section, section: "0020", classNumber: "54322" };
  const lab = {
    ...section,
    component: "Lab",
    section: "0090",
    classNumber: "54329",
    meetings: [],
  };
  const roster = { ...course, sections: [section, alternative, lab] };
  p.schedule.sectionChoices = { [term]: { "MATH 1151": ["54322", "54329"] } };
  const d = projectTimetable(p, term, [roster], [holiday]);
  assert.deepEqual(
    d.courses[0].sections.map((s) => s.classNumber),
    ["54321", "54329"],
  );
  assert(d.meetings.every((m) => m.classNumber === "54321"));
  assert.equal(d.unscheduled[0].classNumber, "54329");
  p.semesters[0].courses = [{ ...row, section: undefined }];
  p.schedule.sectionChoices[term]["MATH 1151"] = ["54322", "54321"];
  const ambiguous = projectTimetable(p, term, [roster], [holiday]);
  assert(ambiguous.courses[0].unresolved);
  assert.equal(ambiguous.meetings.length, 0);
});
test("a bounded meeting crossing New York daylight saving time retains its wall clock and excludes an entire break", () => {
  const dates = { ...meeting, startDate: "2026-10-26", endDate: "2026-11-09" };
  const d = projectTimetable(
    plan(),
    term,
    [{ ...course, sections: [{ ...section, meetings: [dates] }] }],
    [{ ...holiday, date: "2026-10-28", end: "2026-11-04" }],
  );
  assert.deepEqual(
    timetableCalendar(d).events.map((e) => e.start),
    ["2026-10-26T13:00:00.000Z", "2026-11-09T14:00:00.000Z"],
  );
});
