import { newYorkTime } from "./dates.ts";
export { newYorkTime } from "./dates.ts";
import type { Plan } from "../planning/model.ts";
import { boardCourses, semesterCampus } from "../planning/workspace.ts";
import { academicCampus, courseCampus } from "../planning/schedule.ts";
import {
  meetingSlots,
  simulationMeetings,
  type SimulationChoice,
} from "../planning/simulation.ts";
import { isNoClassDate, type AcademicDay } from "./academic.ts";
import {
  calendarSchema,
  type UserCalendar,
  type CalendarEvent,
} from "./model.ts";

export function semesterFingerprint(plan: Plan, term: string) {
  const home = semesterCampus(plan, term);
  return JSON.stringify([
    home,
    boardCourses(plan)
      .filter((r) => r.term === term)
      .map(({ course, semester }) => {
        const campus =
          course.status === "in-progress"
            ? academicCampus(plan, course, term, semester)
            : courseCampus(plan, course, term);
        // Preserve saved fingerprints for plans that only use their home campus.
        return [
          course.id,
          course.subject,
          course.number,
          course.status,
          course.section,
          ...(campus !== home ? [campus] : []),
        ];
      })
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  ]);
}
export function calendarFromSimulation(
  plan: Plan,
  term: string,
  choices: SimulationChoice[],
  days: AcademicDay[],
  id: string,
): UserCalendar {
  const events: CalendarEvent[] = [];
  const flexible: string[] = [];
  const home = semesterCampus(plan, term);
  const campuses = new Map(
    boardCourses(plan)
      .filter(
        (r) =>
          r.term === term &&
          !["withdrawn", "dropped", "failed"].includes(r.course.status),
      )
      .map(({ course, semester }) => [
        `${course.subject} ${course.number}`,
        course.status === "in-progress"
          ? academicCampus(plan, course, term, semester)
          : courseCampus(plan, course, term),
      ]),
  );
  const dates = choices
    .flatMap((choice) =>
      choice.sections.flatMap((section) =>
        section.meetings.flatMap((meeting) =>
          [
            meeting.startDate?.slice(0, 10),
            meeting.endDate?.slice(0, 10),
          ].filter((value): value is string => !!value),
        ),
      ),
    )
    .sort();
  for (const choice of choices)
    for (const section of choice.sections) {
      const campus = campuses.get(choice.key);
      if (
        campus &&
        section.campusCode &&
        section.campusCode.toUpperCase() !== campus
      )
        throw Error("placement_changed");
      const suffix = campus && campus !== home ? " · " + campus : "";
      if (
        !section.meetings.some((meeting) => meetingSlots([meeting]).length) &&
        /distance learning|^DL$/i.test(section.instructionMode)
      )
        flexible.push(choice.key + suffix);
      for (const [index, meeting] of simulationMeetings(
        section.meetings,
      ).entries()) {
        const slots = meetingSlots([meeting]);
        const start = meeting.startDate?.slice(0, 10),
          end = meeting.endDate?.slice(0, 10);
        if (!start || !end) continue;
        let cursor = new Date(start + "T12:00:00Z");
        for (
          let count = 0;
          count < 370 && cursor.toISOString().slice(0, 10) <= end;
          count++, cursor = new Date(+cursor + 86400000)
        ) {
          const date = cursor.toISOString().slice(0, 10),
            day = (cursor.getUTCDay() + 6) % 7;
          if (isNoClassDate(date, days)) continue;
          for (const slot of slots.filter((s) => s.day === day))
            events.push({
              id: `${section.classNumber}-${index}-${date}`,
              title: choice.key,
              start: newYorkTime(date, slot.start),
              end: newYorkTime(date, slot.end),
              allDay: false,
              category: "class",
              description: `${section.component} ${section.section} · ${section.instructionMode}${suffix}`,
              location: meeting.location ?? "",
              session: section.session,
            });
        }
      }
    }
  return calendarSchema.parse({
    id,
    title: `${term} · ${choices.length} courses`,
    description: flexible.length
      ? `Self-paced online · ${[...new Set(flexible)].join(" · ")}`
      : "",
    kind: "simulation",
    term,
    campus: home,
    fingerprint: semesterFingerprint(plan, term),
    events,
    ...(dates.length ? { range: { start: dates[0], end: dates.at(-1)! } } : {}),
    updatedAt: new Date().toISOString(),
  });
}
