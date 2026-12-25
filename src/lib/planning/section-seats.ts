import type { CatalogSection } from "../catalog/types.ts";
import { missingTime, meetingSlots } from "./meeting-calendar.ts";
import type { CatalogCourse } from "../catalog/types.ts";
import type { simulateSchedule, SimulationChoice } from "./simulation.ts";
import type { SearchReport } from "./solver-status.ts";
import { simulationAvailability } from "./simulation-availability.ts";
export const freshnessMs = 5 * 60_000;
// The shared availability queue starts one request every 500 ms. Keep
// time for catalog reads and worker runs within the 45 s preview deadline.
export const seatReadLimit = 48;

export function pendingSeats(
  courses: CatalogCourse[],
  schedule: ReturnType<typeof simulateSchedule>,
  remaining: number,
) {
  const wanted = new Map<string, Set<string>>();
  let count = 0;
  let limited = false;
  // Walk whole schedules in rank order, so the first one gets priority
  // even when one course has hundreds of competing sections.
  schedules: for (const option of schedule.alternatives) {
    if (option.evidence.meeting !== "known") continue;
    for (const { key, sections } of option.choices) {
      const ids = wanted.get(key) ?? new Set<string>();
      wanted.set(key, ids);
      for (const section of sections) {
        if (
          section.availabilityState !== "idle" ||
          ids.has(section.classNumber)
        )
          continue;
        if (count === remaining) {
          limited = true;
          break schedules;
        }
        ids.add(section.classNumber);
        count++;
      }
    }
  }
  const requests = courses.flatMap((course) => {
    const ids = wanted.get(course.subject + " " + course.catalogNumber);
    if (!ids?.size) return [];
    return [
      {
        ...course,
        sections: course.sections.filter((s) => ids.has(s.classNumber)),
      },
    ];
  });
  return { requests, limited };
}

export function seatEvidence(choices: SimulationChoice[], at: number) {
  const sections = choices.flatMap((choice) => choice.sections);
  const timestamps = sections.map((section) =>
    Date.parse(section.availability?.fetchedAt ?? ""),
  );
  const states = sections.map(simulationAvailability);
  const seat: SearchReport["evidence"]["seat"] | "stale" =
    !sections.length || states.includes("unknown")
      ? "unknown"
      : timestamps.some(
            (value) =>
              !Number.isFinite(value) ||
              value < at - freshnessMs ||
              value > at + 60_000,
          )
        ? "stale"
        : states.includes("full")
          ? "full"
          : states.includes("waitlist")
            ? "waitlist"
            : "open";
  return { timestamps, seat };
}

export function sectionIdentity(s: CatalogSection) {
  return [
    s.courseId,
    s.courseOfferingNumber,
    s.termCode,
    s.campusCode,
    s.sessionCode,
    s.classNumber,
    s.section,
    s.component,
    s.instructionMode,
    s.meetings,
  ];
}
export function dated(c: CatalogCourse) {
  return c.sections.every(
    (s) =>
      !missingTime(s) && meetingSlots(s.meetings).every((x) => x.from && x.to),
  );
}
