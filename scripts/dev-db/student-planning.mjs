import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { applySsleRoster } from "../calendar/ssle-roster-archive.mjs";
import { academicDaySchema } from "../../src/lib/calendar/academic.ts";
import { newYorkDate, newYorkTime } from "../../src/lib/calendar/dates.ts";
import { calendarFromSimulation } from "../../src/lib/calendar/schedules.ts";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
import {
  planningSchema,
  planningTable,
} from "../../src/lib/planning/namespace.ts";
import { publicCatalogSchema } from "../../src/lib/planning/public-catalog.ts";
import { createScenario } from "../../src/lib/planning/scenarios.ts";

const file = (path) =>
  readFile(new URL("../../" + path, import.meta.url), "utf8");
const localDay = newYorkDate();
const day = (offset) =>
  new Date(Date.parse(localDay) + offset * 86400000).toISOString().slice(0, 10);

async function loadPrograms(db) {
  // Use the checked-in, validated planning directory without contacting the Registrar.
  const sql = (await file("db/schemas/planning.sql")).replaceAll(
    "osu_planning",
    '"' + planningSchema() + '"',
  );
  await db.query(sql);
  const [directory, curricula, subjects, sources] = await Promise.all(
    ["directory", "curricula", "subjects", "sample-sources"].map(async (name) =>
      JSON.parse(await file("data/planning/" + name + ".json")),
    ),
  );
  const catalog = publicCatalogSchema.parse({
    schemaVersion: 1,
    directory,
    curricula,
    subjects: subjects.subjects,
    sources: sources.sources,
  });
  const payload = JSON.stringify(catalog);
  await db.query(
    `INSERT INTO ${planningTable("catalog_release")}(id,catalog) VALUES($1,$2)`,
    [createHash("sha256").update(payload).digest("hex"), payload],
  );
}

export async function seedPlanning(db, courses) {
  await loadPrograms(db);
  const days = [
    ["2026-08-25", "First day of classes | Autumn semester", "term"],
    [
      "2026-11-26",
      "Thanksgiving break | Autumn semester",
      "holiday",
      "2026-11-27",
    ],
    [
      "2026-12-10",
      "Final examinations | Autumn semester",
      "exam",
      "2026-12-16",
    ],
    ["2027-01-11", "First day of classes | Spring semester", "term"],
    ["2027-01-18", "Martin Luther King Jr. Day | No classes", "holiday"],
    ["2027-01-22", "Last day to add a class | Spring semester", "deadline"],
    ["2027-03-15", "Spring break | No classes", "holiday", "2027-03-19"],
    [
      "2027-04-28",
      "Final examinations | Spring semester",
      "exam",
      "2027-05-04",
    ],
  ].map(([date, title, kind, end = date]) => ({
    id: "demo-" + date,
    title,
    date,
    end,
    kind,
    noClasses: kind === "holiday",
    categories: [kind],
  }));

  // Put an active and a completed evaluation window in reach even when the
  // sandbox is first initialized during a school break.
  for (const [termCode, term, start] of [
    ["1262", "Spring 2026", "2026-04-12"],
    ["1264", "Summer 2026", "2026-07-15"],
    ["1268", "Autumn 2026", day(-3)],
    ["1272", "Spring 2027", day(30)],
  ]) {
    const sourceUrl =
      "https://registrar.osu.edu/faculty-support/survey-of-student-learning-experience-ssle/";
    const offsetDay = (offset) =>
      new Date(Date.parse(start) + offset * 86400000)
        .toISOString()
        .slice(0, 10);
    for (const [session, action, offset, time] of [
      ["Full Term", "opens", 0, "04:00"],
      ["Full Term", "closes", 12, "23:59"],
      ["7-week Session 2", "opens", 2, "04:00"],
      ["7-week Session 2", "closes", 5, "23:59"],
      ["", "reports", 21, null],
    ]) {
      const date = offsetDay(offset);
      days.push({
        id: `ssle-${termCode}-${session === "7-week Session 2" ? "7w2" : "full"}-${action}`,
        date,
        end: date,
        title: `SSLE ${action} · ${term}`,
        categories: ["SSLE"],
        kind: "deadline",
        noClasses: false,
        ssle: {
          term,
          session,
          action,
          time,
          timeZoneLabel: null,
          sourceUrl,
        },
      });
    }
    const rows = courses
      .filter((c) => c.termCode === termCode)
      .flatMap((c) =>
        c.sections.flatMap((s) =>
          s.instructors.map((instructor) => {
            const [firstName, ...last] = instructor.name.split(" ");
            return {
              campus: c.campusCode,
              department: c.subjectName || c.subject,
              subject: c.subject,
              catalogNumber: c.catalogNumber,
              component: s.component || "LEC",
              classNumber: s.classNumber,
              firstName,
              lastName: last.join(" "),
              activationDate: s.sessionCode === "7W2" ? offsetDay(2) : start,
              accurateAsOf: localDay,
              comments:
                s.section === "002" ? "Combined lecture and discussion" : "",
            };
          }),
        ),
      );
    const campuses = [...new Set(rows.map((r) => r.campus))],
      departments = [...new Set(rows.map((r) => r.department))];
    const partitions = campuses.flatMap((campus) =>
      departments.map((department) => ({
        campus,
        department,
        rowCount: rows.filter(
          (r) => r.campus === campus && r.department === department,
        ).length,
      })),
    );
    await applySsleRoster(db, planningSchema(), async () => ({
      term,
      sourceUrl: "https://registrar-apps.osu.edu/ssle/onlinesslelist2.asp",
      accurateAsOf: localDay,
      campuses,
      departments,
      rows,
      partitions,
    }));
  }
  for (const row of days) {
    const entry = academicDaySchema.parse(row);
    await db.query(
      `INSERT INTO ${planningTable("academic_calendar")}(id,data,source_url) VALUES($1,$2,$3)`,
      [
        entry.id,
        JSON.stringify(entry),
        entry.ssle?.sourceUrl ?? "https://registrar.osu.edu/academic-calendar/",
      ],
    );
  }
  return days;
}

const label = (c) => c.subject + " " + c.catalogNumber;
function personalCalendar(name) {
  const events = [
    [-1, 9, 50, "MATH 1151 · Review session", "class", "Math Tower 104"],
    [0, 12, 45, "Study group · " + name, "event", "Thompson Library"],
    [0, 12.5, 60, "CSE 2221 · Office hours", "event", "Dreese Labs"],
    [1, 16, 90, "Calculus practice exam", "exam", "Hitchcock Hall"],
    [3, 19, 60, "Software design project", "assignment", "Online"],
    [7, 11, 45, "Semester planning", "event", "Student Union"],
  ].map(([offset, hour, duration, title, category, location], index) => ({
    id: "event-" + index,
    title,
    category,
    location,
    start: newYorkTime(day(offset), hour * 60),
    end: newYorkTime(day(offset), hour * 60 + duration),
    allDay: false,
  }));
  events.push({
    id: "project",
    title: "Project showcase",
    category: "event",
    start: day(2),
    end: day(4),
    allDay: true,
  });
  return {
    id: "study",
    title: name + " · Study sessions",
    kind: "personal",
    color: "violet",
    icon: "star",
    reminders: [15, 60],
    includeAcademic: false,
    events,
    updatedAt: new Date().toISOString(),
  };
}

export function buildPlan(name, subjects, days) {
  const term = "Autumn2026",
    next = "Spring2027",
    appliedVersion = "AU2026",
    documentId = "demo",
    programId = "demo-program";
  const rows = subjects.map((c, index) => ({
    id: "course-" + index,
    documentId,
    subject: c.subject,
    number: c.catalogNumber,
    title: c.title,
    kind: "course",
    credits: c.creditsMin,
    status: index === 0 ? "in-progress" : "planned",
    page: null,
  }));
  // First sections meet at the same time. Use a second section so the
  // default simulation is valid and switching back demonstrates a conflict.
  const choices = subjects.map((c, index) => ({
    key: label(c),
    sections: [c.sections[index === 1 ? 1 : 0]],
  }));
  const plan = planSchema.parse({
    ...emptyPlan(),
    reviewed: true,
    appliedVersion,
    catalogTerm: term,
    documents: [
      {
        id: documentId,
        source: "manual",
        pdfOrigin: "export",
        auditMode: "planned",
        catalogTerm: term,
      },
    ],
    programs: [
      {
        id: programId,
        documentId,
        code: "CSE",
        title: "Computer Science and Engineering",
        declaration: "declared",
        catalogTerm: term,
        appliedVersion,
        remainingCredits: 26,
      },
    ],
    requirements: rows.map((r, i) => ({
      id: "req-" + i,
      documentId,
      programId,
      parentId: null,
      title: r.title,
      kind: "courses",
      minimumCredits: r.credits,
      minimumCourses: 1,
      alternatives: [{ subject: r.subject, number: r.number }],
      page: null,
    })),
    allocations: rows.slice(0, 2).map((r, i) => ({
      courseId: r.id,
      requirementId: "req-" + i,
      confirmed: i === 0,
    })),
    semesters: [
      {
        term: "Spring2026",
        campus: "COL",
        reportedCredits: 3,
        courses: [
          {
            kind: "course",
            subject: "ENGLISH",
            number: "1110.01",
            title: "First-Year English Composition",
            credits: 3,
            status: "completed",
            page: null,
            id: "writing",
          },
        ],
      },
      { term, campus: "COL", reportedCredits: null, courses: rows.slice(0, 2) },
      {
        term: next,
        campus: "COL",
        reportedCredits: null,
        courses: [
          rows[2],
          {
            id: "elective",
            kind: "placeholder",
            title: "Arts and Humanities elective",
            subject: null,
            number: null,
            credits: 3,
            status: "planned",
            page: null,
          },
        ],
      },
    ],
    schedule: {
      terms: ["Spring2026", term, next],
      placements: [],
      campuses: { [term]: "COL", [next]: "COL" },
      sectionChoices: {
        [term]: Object.fromEntries(
          choices.slice(0, 2).map((c) => [c.key, [c.sections[0].classNumber]]),
        ),
      },
      simulationPreferences: {
        [term]: {
          compact: true,
          buffer: 10,
          blocked: [{ days: [4], start: 720, end: 840 }],
        },
      },
    },
  });
  const simulation = calendarFromSimulation(
    plan,
    term,
    choices.slice(0, 2),
    days,
    "autumn",
  );
  const combined = {
    id: "combined",
    kind: "combined",
    title: "Classes and deadlines",
    sourceIds: ["autumn", "study"],
    color: "mint",
    active: false,
    events: [],
    updatedAt: new Date().toISOString(),
  };
  plan.schedule.calendars = [simulation, personalCalendar(name), combined];
  const alternative = structuredClone(plan);
  alternative.schedule.placements = [{ courseId: rows[1].id, term: next }];
  delete alternative.schedule.sectionChoices[term][choices[1].key];
  return createScenario(plan, "Lighter autumn", "lighter", alternative);
}
