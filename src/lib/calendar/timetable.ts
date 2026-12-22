import type { CatalogCourse, CatalogSection } from "../catalog/types.ts";
import type { Plan } from "../planning/model.ts";
import { resultPlan } from "../planning/course-results.ts";
import { academicCampus, termOrder } from "../planning/schedule.ts";
import {
  meetingSlots,
  semesterCatalogCode,
  simulationMeetings,
} from "../planning/simulation.ts";
import {
  academicDaySchema,
  isNoClassDate,
  type AcademicDay,
} from "./academic.ts";
import { newYorkTime } from "./dates.ts";
import type { CalendarEvent } from "./model.ts";

export type TimetableSection = {
  code: string;
  campus: string;
  classNumber: string;
  section: string;
  component: string;
  mode: string;
  online: boolean;
  location: string;
  instructors: string[];
  session: string;
};
export type TimetableCourse = {
  code: string;
  title: string;
  campus: string;
  credits: number | null;
  sections: TimetableSection[];
  unresolved: boolean;
};
export type TimetableMeeting = TimetableSection & {
  date: string;
  start: number;
  end: number;
};
export type Timetable = {
  term: string;
  start: string;
  end: string;
  courses: TimetableCourse[];
  meetings: TimetableMeeting[];
  unscheduled: TimetableSection[];
  holidays: AcademicDay[];
  academicAvailable: boolean;
};
export const semesterPattern = /^(Autumn|Spring|Summer)20\d{2}$/;
type Registration = {
  term: string;
  code: string;
  campus: string;
  subject: string;
  catalog: string;
  credits: number | null;
  sections: string[];
  choices: string[];
};

// A board can merge status across repeated courses. Use each actual attempt's
// identity, status and term together. Never inspect alternate scenario drafts.
function registrations(plan: Plan) {
  const root = resultPlan(plan);
  const placements = new Map(
    root.schedule.placements.map((p) => [p.courseId, p.term]),
  );
  const groups = new Map(
    (root.schedule.groups ?? [])
      .filter((g) => g.kind === "alternatives")
      .flatMap((g) => g.courseIds.map((id) => [id, g] as const)),
  );
  const seats = new Map<string, Registration>();
  for (const semester of root.semesters) {
    if (
      semester.creditOrigin === "transfer" ||
      semester.creditOrigin === "exam"
    )
      continue;
    for (const c of semester.courses) {
      if (
        c.kind !== "course" ||
        !c.subject ||
        !c.number ||
        c.evidenceRole === "option" ||
        c.evidenceRole === "unknown" ||
        (c.userStatus && c.userStatus !== "registered") ||
        !(
          c.status === "in-progress" ||
          (c.status === "planned" && c.userStatus === "registered")
        )
      )
        continue;
      const id = c.status === "planned" ? c.id : undefined;
      const group = id ? groups.get(id) : undefined;
      if (group && group.selectedCourseId !== id) continue;
      const original = semester.term ?? c.term;
      const term = (
        group
          ? group.term
          : id && placements.has(id)
            ? placements.get(id)
            : original
      )?.replaceAll(" ", "");
      if (!term || !semesterPattern.test(term)) continue;
      const code = c.subject + " " + c.number,
        campus = academicCampus(root, c, term, semester);
      const key = [term, campus, code].join("|");
      const item = seats.get(key) ?? {
        term,
        campus,
        code,
        subject: c.subject,
        catalog: c.number,
        credits: c.credits,
        sections: [] as string[],
        choices: root.schedule.sectionChoices?.[term]?.[code] ?? [],
      };
      if (
        c.section &&
        (!original || original.replaceAll(" ", "") === term) &&
        !item.sections.includes(c.section)
      )
        item.sections.push(c.section);
      seats.set(key, item);
    }
  }
  return [...seats.values()].sort(
    (a, b) => a.code.localeCompare(b.code) || a.campus.localeCompare(b.campus),
  );
}
export function registeredTerms(plan: Plan) {
  return [...new Set(registrations(plan).map((r) => r.term))].sort(termOrder);
}
export function registeredCourses(plan: Plan | null, term: string) {
  return plan ? registrations(plan).filter((r) => r.term === term) : [];
}
export function timetableSelection(
  plan: Plan | null | undefined,
  term: string,
) {
  return JSON.stringify(
    registeredCourses(plan ?? null, term).map((r) => [
      r.code,
      r.campus,
      [...r.sections].sort(),
      [...r.choices].sort(),
    ]),
  );
}

// Keep official imports intact. The picker stores explicit class numbers
// alongside the main plan's existing semester simulation choices.
export function saveTimetableSections(
  plan: Plan,
  term: string,
  selection: string,
  code: string,
  campus: string,
  numbers: string[],
) {
  if (timetableSelection(plan, term) !== selection)
    throw Error("Registration changed");
  const seat = registeredCourses(plan, term).find(
    (r) => r.code === code && r.campus === campus,
  );
  if (
    !seat ||
    numbers.length > 12 ||
    numbers.some((n) => !/^[a-zA-Z0-9-]{1,80}$/.test(n))
  )
    throw Error("Invalid registration");
  const byTerm = plan.schedule.sectionChoices ?? {};
  const choices = { ...byTerm[term] };
  if (numbers.length) choices[code] = [...new Set(numbers)];
  else delete choices[code];
  return {
    ...plan,
    schedule: {
      ...plan.schedule,
      sectionChoices: { ...byTerm, [term]: choices },
    },
  };
}
function selectedSections(item: Registration, course?: CatalogCourse) {
  const selected = new Set<CatalogSection>();
  if (!course)
    return {
      selected,
      unresolved: true,
      locked: new Set<CatalogSection>(),
      available: [] as CatalogSection[],
    };
  const available = course.sections.filter(
    (s) =>
      (!s.termCode || s.termCode === course.termCode) &&
      (!s.campusCode || s.campusCode.toUpperCase() === item.campus),
  );
  let unresolved = false;
  let unmatched = false;
  // Match a recorded section exactly. Saved explicit class numbers can add a
  // lab or recitation, never silently replace a recorded seat in that component.
  for (const value of item.sections) {
    let matches = available.filter(
      (s) => s.classNumber === value || s.section === value,
    );
    // "0100" in a report and "100" in the roster can be the same
    // section. Never normalize class numbers or choose between duplicates.
    if (!matches.length && /^\d+$/.test(value))
      matches = available.filter(
        (s) => /^\d+$/.test(s.section) && Number(s.section) === Number(value),
      );
    if (matches.length === 1) selected.add(matches[0]);
    else unmatched = true;
  }
  const locked = new Set(selected);
  const components = new Set([...selected].map((s) => s.component));
  const chosen = new Map<string, CatalogSection[]>();
  for (const number of item.choices) {
    const matches = available.filter((s) => s.classNumber === number);
    if (matches.length !== 1) {
      unresolved = true;
      continue;
    }
    const s = matches[0];
    if (!components.has(s.component)) {
      const group = chosen.get(s.component) ?? [];
      if (!group.includes(s)) group.push(s);
      chosen.set(s.component, group);
    }
  }
  for (const group of chosen.values()) {
    if (group.length === 1) selected.add(group[0]);
    else unresolved = true;
  }
  // Only a complete, unambiguous single-section roster is safe without a
  // section number. A list of alternatives is never a registration.
  if (
    !item.choices.length &&
    !item.sections.length &&
    available.length === 1 &&
    !course.sectionsPartial
  )
    selected.add(available[0]);
  // Distinguish a missing discussion/lab from an untimed selected class.
  const assigned = new Set([...selected].map((s) => s.component));
  const hasGaps = available.some((s) => !assigned.has(s.component));
  return {
    selected,
    locked,
    available,
    unresolved:
      unresolved ||
      !selected.size ||
      hasGaps ||
      (unmatched && !item.choices.length),
  };
}
export function timetableOptions(
  plan: Plan,
  term: string,
  course: CatalogCourse,
) {
  const seat = registeredCourses(plan, term).find(
    (r) =>
      r.subject === course.subject &&
      r.catalog === course.catalogNumber &&
      r.campus === course.campusCode.toUpperCase() &&
      course.termCode === semesterCatalogCode(term),
  );
  if (!seat) return null;
  const { available, locked, selected } = selectedSections(seat, course);
  return {
    code: seat.code,
    campus: seat.campus,
    available,
    locked,
    selected,
    choices: seat.choices,
    partial: !!course.sectionsPartial,
  };
}
function datePart(value: string | null) {
  const date = value?.slice(0, 10);
  if (!date || !/^20\d\d-\d\d-\d\d$/.test(date)) return;
  const time = Date.parse(date);
  if (Number.isFinite(time) && new Date(time).toISOString().startsWith(date))
    return date;
}
export function projectTimetable(
  plan: Plan | null,
  term: string,
  catalog: CatalogCourse[],
  days: AcademicDay[],
): Timetable {
  const termCode = semesterCatalogCode(term);
  const courses: TimetableCourse[] = [],
    meetings: TimetableMeeting[] = [],
    unscheduled: TimetableSection[] = [],
    dates: string[] = [];
  const year = term.slice(-4);
  const closures = days.filter((d) => isNoClassDate(d.date, [d]));
  for (const r of registeredCourses(plan, term)) {
    const roster = catalog.find(
      (c) =>
        c.subject === r.subject &&
        c.catalogNumber === r.catalog &&
        c.termCode === termCode &&
        c.campusCode.toUpperCase() === r.campus,
    );
    const { selected, unresolved } = selectedSections(r, roster);
    const course: TimetableCourse = {
      code: r.code,
      title: roster?.title || r.code,
      campus: r.campus,
      credits: r.credits,
      sections: [],
      unresolved,
    };
    courses.push(course);
    for (const s of selected) {
      const section: TimetableSection = {
        code: r.code,
        campus: r.campus,
        classNumber: s.classNumber,
        section: s.section,
        component: s.component,
        mode: s.instructionMode,
        online: /distance learning|online|^DL$/i.test(s.instructionMode),
        location: [
          ...new Set(s.meetings.map((m) => m.location).filter(Boolean)),
        ].join(" · "),
        instructors: [
          ...new Set(s.instructors.map((i) => i.name).filter(Boolean)),
        ],
        session: s.session,
      };
      course.sections.push(section);
      let timed = false;
      for (const meeting of simulationMeetings(s.meetings)) {
        const from = datePart(meeting.startDate),
          to = datePart(meeting.endDate);
        if (
          !from ||
          !to ||
          to < from ||
          !from.startsWith(year) ||
          !to.startsWith(year)
        )
          continue;
        dates.push(from, to);
        const slots = meetingSlots([meeting]);
        if (!slots.length) continue;
        timed = true;
        for (
          let cursor = Date.parse(from);
          cursor <= Date.parse(to);
          cursor += 86400000
        ) {
          const day = new Date(cursor),
            weekday = (day.getUTCDay() + 6) % 7;
          const slot = slots.find((x) => x.day === weekday);
          if (!slot) continue;
          const date = day.toISOString().slice(0, 10);
          if (!isNoClassDate(date, closures))
            meetings.push({
              ...section,
              date,
              start: slot.start,
              end: slot.end,
              location: meeting.location ?? "",
            });
        }
      }
      if (!timed) unscheduled.push(section);
    }
  }
  meetings.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.start - b.start ||
      a.code.localeCompare(b.code),
  );
  // Use only real meeting bounds for expansion. An all-TBA schedule gets a
  // navigation window, never invented classes or meeting times.
  dates.sort();
  const bounds = term.startsWith("Autumn")
    ? ["08-01", "12-31"]
    : term.startsWith("Summer")
      ? ["05-01", "08-31"]
      : ["01-01", "05-31"];
  const start = dates[0] ?? year + "-" + bounds[0],
    end = dates.at(-1) ?? year + "-" + bounds[1];
  return {
    term,
    start,
    end,
    courses,
    meetings,
    unscheduled,
    holidays: closures.filter((d) => d.date <= end && d.end >= start),
    academicAvailable: days.some(
      (d) => d.date <= end && d.end >= start && !d.ssle,
    ),
  };
}

// Explicit public allowlist. Nothing from a private calendar, plan title,
// document, grade, instructor, private annotation or enrollment record passes.
export function publicTimetable(
  data: Timetable,
  locations: boolean,
): Timetable {
  const section = (s: TimetableSection): TimetableSection => ({
    code: s.code,
    campus: s.campus,
    classNumber: "",
    section: "",
    component: s.component,
    mode: s.mode,
    online: s.online,
    location: locations ? s.location : "",
    instructors: [],
    session: s.session,
  });
  return {
    term: data.term,
    start: data.start,
    end: data.end,
    courses: data.courses.map((c) => ({
      code: c.code,
      title: c.title,
      campus: c.campus,
      credits: null,
      unresolved: c.unresolved,
      sections: c.sections.map(section),
    })),
    meetings: data.meetings.map((m) => ({
      ...section(m),
      date: m.date,
      start: m.start,
      end: m.end,
    })),
    unscheduled: data.unscheduled.map(section),
    holidays: data.holidays.map(
      ({ date, end, title, kind, noClasses, id }) => ({
        date,
        end,
        title,
        kind,
        noClasses,
        id,
        categories: [],
      }),
    ),
    academicAvailable: data.academicAvailable,
  };
}
export function timetableCalendar(data: Timetable) {
  const seen = new Map<string, number>();
  const events: CalendarEvent[] = data.meetings.map((m) => {
    const key = [
      m.date,
      m.code.replaceAll(" ", "-"),
      m.campus,
      m.component,
    ].join("-");
    const index = seen.get(key) ?? 0;
    seen.set(key, index + 1);
    return {
      id: key + "-" + index,
      title: m.code,
      start: newYorkTime(m.date, m.start),
      end: newYorkTime(m.date, m.end),
      allDay: false,
      category: "class",
      location: m.location,
      description: [m.component, m.mode, m.session].filter(Boolean).join(" · "),
    };
  });
  return {
    id: "timetable-" + data.term,
    title: "WahO! · " + data.term,
    description: "",
    icon: "book" as const,
    color: "blue" as const,
    includeAcademic: false,
    events,
  };
}

export type TimetableLookup = (item: {
  subject: string;
  catalog: string;
  term: string;
  campus: string;
}) => Promise<CatalogCourse | null>;
export async function resolveTimetable(
  plan: Plan | null,
  term: string,
  days: AcademicDay[],
  lookup: TimetableLookup,
) {
  const seats = registeredCourses(plan, term);
  if (seats.length > 40) throw Error("Too many registrations in this term");
  const catalog: CatalogCourse[] = [];
  const code = semesterCatalogCode(term);
  let index = 0;
  async function next() {
    while (index < seats.length) {
      const { subject, catalog: number, campus } = seats[index++];
      const course = await lookup({
        subject,
        catalog: number,
        campus: campus.toLowerCase(),
        term: code,
      });
      if (course) catalog.push(course);
    }
  }
  await Promise.all([next(), next(), next()]);
  return projectTimetable(plan, term, catalog, days);
}
export async function loadTimetable(
  plan: Plan,
  term: string,
  signal?: AbortSignal,
): Promise<Timetable & { catalog: CatalogCourse[] }> {
  const catalog: CatalogCourse[] = [];
  const days = await fetch("/api/calendar/academic", { signal })
    .then(async (r) =>
      r.ok ? academicDaySchema.array().parse((await r.json()).days) : [],
    )
    .catch(() => []);
  signal?.throwIfAborted();
  const data = await resolveTimetable(plan, term, days, async (item) => {
    try {
      const query = new URLSearchParams({ ...item, mode: "snapshot" });
      const response = await fetch("/api/catalog/course?" + query, {
        signal,
        cache: "no-store",
      });
      const course: CatalogCourse | null = response.ok
        ? ((await response.json()).course ?? null)
        : null;
      if (course) catalog.push(course);
      return course;
    } catch {
      signal?.throwIfAborted();
      return null;
    }
  });
  signal?.throwIfAborted();
  return { ...data, catalog };
}
export async function readSharedTimetable(
  hash: string,
  signal: AbortSignal,
): Promise<Timetable> {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const id = params.get("id"),
    key = params.get("key");
  if (!id || !key) throw Error("Invalid link");
  const response = await fetch(
    "/api/calendar/public?" + new URLSearchParams({ id, key }),
    { signal, cache: "no-store", referrerPolicy: "no-referrer" },
  );
  const data = response.ok ? await response.json() : null;
  if (!data?.timetable) throw Error("Timetable unavailable");
  return data.timetable;
}
