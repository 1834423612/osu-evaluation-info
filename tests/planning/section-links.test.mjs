import assert from "node:assert/strict";
import test from "node:test";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
import { semesterCourseLookups } from "../../src/lib/planning/course-catalog.ts";
import { calendarFromSimulation } from "../../src/lib/calendar/schedules.ts";
import {
  createScenario,
  editScenario,
  scenarioPlan,
} from "../../src/lib/planning/scenarios.ts";
import {
  registeredCourses,
  projectTimetable,
  timetableSelection,
  saveTimetableSections,
} from "../../src/lib/calendar/timetable.ts";
import {
  sectionRoster,
  previewSectionChanges,
  applySectionChanges,
  simulationSections,
  timetableUrl,
} from "../../src/lib/planning/section-links.ts";
import {
  simulateSchedule,
  defaultSimulationPreferences,
} from "../../src/lib/planning/simulation.ts";

const term = "Autumn2026",
  code = "MATH 1151";
test("a registered course retains the campus on its academic record through simulation and calendar saving", () => {
  const p = plan();
  p.semesters[0].campus = "MNS";
  p.schedule.campuses = { [term]: "COL" };
  const actual = {
    ...roster,
    campusCode: "MNS",
    sections: roster.sections.map((s) => ({ ...s, campusCode: "MNS" })),
  };
  assert.equal(semesterCourseLookups(p, term)[0].campus, "MNS");
  assert.equal(sectionRoster(p, term).get(code).campus, "MNS");
  const selection = simulationSections(p, term, [actual], {});
  assert.equal(selection.blocked.size, 0);
  const { choices } = simulateSchedule(
    [actual],
    selection.fixed,
    defaultSimulationPreferences,
  );
  const saved = calendarFromSimulation(p, term, choices, [], "example");
  assert.ok(saved.events.length > 0);
  assert.ok(saved.events.every((e) => e.description.includes("MNS")));
  assert.throws(() =>
    calendarFromSimulation(
      p,
      term,
      [{ key: code, sections: [lecture] }],
      [],
      "wrong-campus",
    ),
  );
});
test("equal codes at two campuses cannot overwrite a shared section slot", () => {
  const p = plan();
  p.semesters.push({
    ...p.semesters[0],
    campus: "NWK",
    courses: [{ ...p.semesters[0].courses[0], id: "other" }],
  });
  assert.equal(sectionRoster(p, term).get(code), null);
  assert.deepEqual(
    [...simulationSections(p, term, [roster], {}).blocked],
    [code],
  );
  assert.throws(() =>
    previewSectionChanges(
      p,
      term,
      [roster],
      [{ key: code, sections: [lecture, lab] }],
    ),
  );
});
const section = (classNumber, section, component, start) => ({
  classNumber,
  section,
  component,
  termCode: "1268",
  campusCode: "COL",
  session: "Regular Academic Term",
  instructors: [],
  instructionMode: "In Person",
  meetings: [
    {
      days: [0, 2],
      startTime: start + ":00",
      endTime: start + ":50",
      startDate: "2026-08-31",
      endDate: "2026-09-12",
      location: "Hall 1",
    },
  ],
});
const lecture = section("51001", "0010", "Lecture", "10");
const alternative = section("51002", "0020", "Lecture", "11");
const lab = section("51003", "0030", "Lab", "12");
const late = section("51004", "0040", "Lab", "15");
const roster = {
  subject: "MATH",
  catalogNumber: "1151",
  title: "Calculus",
  campusCode: "COL",
  termCode: "1268",
  sections: [lecture, alternative, lab, late],
};
function plan(changes = {}, picks = ["51004"]) {
  const p = emptyPlan();
  p.semesters = [
    {
      term,
      reportedCredits: null,
      campus: "COL",
      courses: [
        {
          id: "math",
          subject: "MATH",
          number: "1151",
          section: "10",
          kind: "course",
          status: "in-progress",
          credits: 5,
          evidenceRole: "observation",
          page: 1,
          ...changes,
        },
      ],
    },
  ];
  p.schedule.sectionChoices = {
    [term]: { [code]: picks },
    Spring2027: { [code]: ["55555"] },
  };
  return planSchema.parse(p);
}
const simulation = (p, overrides = {}) => {
  const { fixed, blocked } = simulationSections(p, term, [roster], overrides);
  assert.deepEqual([...blocked], []);
  return simulateSchedule([roster], fixed, defaultSimulationPreferences);
};
test("recorded lecture and explicit timetable lab are pinned in every simulation, including multi-component courses", () => {
  const p = plan();
  const seats = sectionRoster(p, term);
  assert.equal(seats.get(code).registered, true);
  const output = simulation(p);
  assert.equal(output.alternatives.length, 1);
  assert.deepEqual(
    output.choices[0].sections.map((s) => s.classNumber).sort(),
    ["51001", "51004"],
  );
  const trial = simulation(p, { [code]: [] });
  assert.equal(trial.alternatives.length, 2);
  for (const alternative of trial.alternatives)
    assert.ok(
      alternative.choices[0].sections.some((s) => s.classNumber === "51001"),
    );
  assert.deepEqual(p.schedule.sectionChoices[term][code], ["51004"]);
  assert.deepEqual(
    previewSectionChanges(p, term, [roster], output.choices).changes,
    [],
  );
});
test("a confirmed trial updates the registered timetable without changing enrollment, imported section, unrelated terms or calendar groups", () => {
  const p = plan(),
    before = structuredClone(p);
  const trial = simulation(p, { [code]: ["51003"] });
  const preview = previewSectionChanges(p, term, [roster], trial.choices);
  assert.deepEqual(
    preview.changes.map((c) => [c.code, c.registered, c.before, c.after]),
    [[code, true, ["51004"], ["51003"]]],
  );
  const next = applySectionChanges(p, preview);
  assert.deepEqual(p, before);
  assert.deepEqual(next.semesters, before.semesters);
  assert.deepEqual(
    next.schedule.sectionChoices.Spring2027,
    before.schedule.sectionChoices.Spring2027,
  );
  assert.deepEqual(next.schedule.calendars, p.schedule.calendars);
  assert.deepEqual(
    projectTimetable(next, term, [roster], [])
      .courses[0].sections.map((s) => s.classNumber)
      .sort(),
    ["51001", "51003"],
  );
  const concurrent = saveTimetableSections(
    p,
    term,
    timetableSelection(p, term, true),
    code,
    "COL",
    [],
    true,
  );
  assert.throws(() => applySectionChanges(concurrent, preview));
});
test("an independent preview never registers a draft or changes the main timetable", () => {
  const source = plan(),
    draft = plan({ status: "planned" }, []);
  const all = createScenario(source, "Winter variant", "alt", draft);
  const p = scenarioPlan(all, "alt");
  const trials = simulation(p);
  assert.equal(trials.alternatives.length, 4);
  const preview = previewSectionChanges(p, term, [roster], trials.choices);
  assert.equal(preview.changes[0].registered, false);
  const updated = editScenario(all, "alt", (current) =>
    applySectionChanges(current, preview),
  );
  const saved = scenarioPlan(updated, "alt");
  assert.deepEqual(
    updated.schedule.sectionChoices,
    source.schedule.sectionChoices,
  );
  assert.equal(registeredCourses(saved, term).length, 0);
  assert.equal(registeredCourses(saved, term, true)[0].choices.length, 2);
  assert.equal(simulation(saved).alternatives.length, 1);
  assert.equal(saved.semesters[0].courses[0].userStatus, undefined);
  assert.equal(sectionRoster(saved, "unassigned").size, 0);
  const params = new URL(
    timetableUrl(term, { id: "alt", title: "Private name" }, true),
    "https://example.invalid",
  ).searchParams;
  assert.equal(params.get("plan"), "alt");
  assert.equal(params.get("mode"), "preview");
  assert.equal(params.get("term"), term);
  assert.ok(!params.toString().includes("Private"));
});
test("missing, ambiguous or mismatched seats never silently become automatic sections", () => {
  for (const p of [
    plan({}, ["00000"]),
    plan({}, ["51003", "51004"]),
    plan({ section: "UNKNOWN" }, []),
  ]) {
    assert.deepEqual(
      [...simulationSections(p, term, [roster], {}).blocked],
      [code],
    );
  }
  const stale = plan({}, ["00000"]);
  assert.equal(simulation(stale, { [code]: [] }).alternatives.length, 2);
  for (const changed of [
    { termCode: "1272" },
    { campusCode: "NWK" },
    { sections: [...roster.sections, { ...late }] },
  ]) {
    const mismatch = { ...roster, ...changed };
    assert.deepEqual(
      [...simulationSections(plan(), term, [mismatch], {}).blocked],
      [code],
    );
  }
  assert.throws(() =>
    previewSectionChanges(
      plan(),
      term,
      [roster],
      [{ key: code, sections: [alternative, late] }],
    ),
  );
  assert.throws(() =>
    previewSectionChanges(
      plan(),
      term,
      [roster],
      [{ key: code, sections: [lecture, lab, late] }],
    ),
  );
});
