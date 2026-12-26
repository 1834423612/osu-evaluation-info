import { z } from "zod";
import { searchReportSchema } from "./solver-status.ts";
import type { CatalogCourse } from "../catalog/types";
import {
  simulationDiagnostics,
  simulationMeetings,
  type SimulationPreferences,
  type simulateSchedule,
} from "./simulation.ts";
import { meetingMetrics, occurrences } from "./meeting-calendar.ts";
import {
  allowedSeat,
  sectionSeat,
  type SectionContext,
} from "./section-search.ts";

const day = z.int().min(0).max(6);
const meeting = z.looseObject({
  days: z.array(day).max(7),
  startTime: z.string().nullish(),
  endTime: z.string().nullish(),
  startDate: z.string().nullish(),
  endDate: z.string().nullish(),
  location: z.string().nullish(),
});
const section = z.looseObject({
  classNumber: z.string().min(1),
  section: z.string(),
  component: z.string(),
  meetings: z.array(meeting).max(250),
  instructionMode: z.string(),
});
const course = z.looseObject({
  subject: z.string(),
  catalogNumber: z.string(),
  sections: z.array(section).max(10000),
});
const identity = z.object({
  generation: z.int().positive(),
  fingerprint: z.string().min(1),
  publication: z.string().optional(),
});
export const simulationInput = identity.extend({
  courses: z.array(course).max(200),
  fixed: z.record(z.string(), z.array(z.string())),
  preferences: z.object({
    compact: z.boolean(),
    buffer: z.int().min(0).max(120),
    blocked: z.array(
      z
        .object({
          days: z.array(day),
          start: z.int().min(0),
          end: z.int().max(1440),
        })
        .refine((b) => b.start < b.end),
    ),
  }),
  context: z.strictObject({
    closed: z.array(z.iso.date()).max(4000).optional(),
    priority: z
      .enum(["balanced", "campus", "gaps", "changes", "early", "late"])
      .optional(),
    previous: z.record(z.string(), z.array(z.string())).optional(),
    registered: z.record(z.string(), z.array(z.string())).optional(),
    seatPolicy: z.enum(["any", "open", "waitlist", "smart"]).optional(),
    engine: z.enum(["exact", "bounded"]).optional(),
  }),
});
export type RunSettings = Pick<
  SectionContext,
  "closed" | "priority" | "previous" | "seatPolicy" | "engine" | "registered"
>;
export type SimulationRequest = z.infer<typeof identity> & {
  courses: CatalogCourse[];
  fixed: Record<string, string[]>;
  preferences: SimulationPreferences;
  context: RunSettings;
};
const option = z.looseObject({
  choices: z.array(z.object({ key: z.string(), sections: z.array(section) })),
  conflicts: z.array(z.object({ day })),
  unknown: z.array(z.string()),
  restricted: z.array(z.string()),
});
const metrics = z.looseObject({
  daily: z.array(
    z.looseObject({
      day,
      date: z.string(),
      estimated: z.boolean(),
      uncertain: z.boolean(),
    }),
  ),
  weekly: z.array(
    z.looseObject({
      week: z.string(),
      minutes: z.number(),
      campusDays: z.number(),
    }),
  ),
  freeWeekdays: z.array(day),
  gaps: z.number(),
  longestGap: z.number(),
  campusDays: z.number(),
  peakMinutes: z.number(),
  peakDays: z.number(),
  travelConflict: z.boolean(),
  travelUnknown: z.boolean(),
});
const reply = identity.extend({
  result: option.extend({
    report: searchReportSchema,
    metrics,
    alternatives: z
      .array(
        option.extend({
          metrics,
          first: z.int().min(0).max(1440),
          last: z.int().min(0).max(1440),
          highlight: z.enum(["campus", "gaps", "early", "late"]).optional(),
          evidence: searchReportSchema.shape.evidence,
          repair: z.object({
            replaceable: z.int(),
            locked: z.int(),
            sample: z.int(),
            lowerBound: z.boolean(),
            minChanges: z.array(z.int()),
          }),
        }),
      )
      .max(24),
    linked: z.array(z.string()),
    blockedSeats: z.array(z.string()),
    unavailable: z.array(z.string()),
    incomplete: z.array(z.string()),
    capped: z.boolean(),
  }),
});
export function readSimulation(raw: unknown, request: SimulationRequest) {
  const valid = reply.safeParse(raw);
  if (!valid.success) return null;
  const { generation, publication, fingerprint } = valid.data;
  if (
    generation !== request.generation ||
    publication !== request.publication ||
    fingerprint !== request.fingerprint
  )
    return null;
  const { result } = raw as { result: ReturnType<typeof simulateSchedule> };
  return validateSimulation(result, request);
}

/** Replay the membership, lock, component, meeting and metrics checks at
 * every provider boundary, including in-process simulation adapters. */
export function validateSimulation(
  result: ReturnType<typeof simulateSchedule>,
  request: Pick<
    SimulationRequest,
    "courses" | "fixed" | "preferences" | "context"
  >,
) {
  if (
    result.report.scope !== "section" ||
    Object.entries(request.context.registered ?? {}).some(([key, classes]) =>
      classes.some((id) => !request.fixed[key]?.includes(id)),
    ) ||
    (result.report.result === "feasible") !== !!result.alternatives.length
  )
    return null;
  const closed = new Set(request.context.closed);
  const inputs = request.courses.map(
    (c) =>
      new Map(
        c.sections.map((s) => [
          s.classNumber,
          { ...s, meetings: simulationMeetings(s.meetings) },
        ]),
      ),
  );
  for (const candidate of result.alternatives) {
    if (
      candidate.conflicts.length ||
      candidate.unknown.length ||
      candidate.choices.length !== request.courses.length
    )
      return null;
    if (
      candidate.choices.some(({ key, sections }, i) => {
        const input = request.courses[i];
        return (
          key !== input.subject + " " + input.catalogNumber ||
          !sections.length ||
          sections.length !==
            new Set(input.sections.map((s) => s.component)).size ||
          new Set(sections.map((s) => s.classNumber)).size !==
            sections.length ||
          new Set(sections.map((s) => s.component)).size !==
            new Set(input.sections.map((s) => s.component)).size ||
          sections.some(
            (s) =>
              !allowedSeat(
                sectionSeat(s, key, request.context),
                request.context.seatPolicy,
              ) ||
              JSON.stringify(s) !==
                JSON.stringify(inputs[i].get(s.classNumber)),
          ) ||
          request.fixed[key]?.some(
            (id) => !sections.some((s) => s.classNumber === id),
          )
        );
      })
    )
      return null;
    const diagnostics = simulationDiagnostics(
      candidate.choices,
      request.preferences,
      closed,
    );
    if (diagnostics.conflicts.length || diagnostics.unknown.length) return null;
    const rows = candidate.choices.flatMap((c) => occurrences(c, closed));
    const calculated = meetingMetrics(rows);
    if (
      (request.context.seatPolicy === "smart" &&
        calculated.daily.some((d) => d.estimated)) ||
      candidate.first !==
        rows.reduce((n, row) => Math.min(n, row.visit.start), 1440) ||
      candidate.last !==
        rows.reduce((n, row) => Math.max(n, row.visit.end), 0) ||
      JSON.stringify(calculated) !== JSON.stringify(candidate.metrics)
    )
      return null;
  }
  if (
    result.alternatives.length &&
    (JSON.stringify(result.choices) !==
      JSON.stringify(result.alternatives[0].choices) ||
      JSON.stringify(result.metrics) !==
        JSON.stringify(result.alternatives[0].metrics))
  )
    return null;
  return result;
}
