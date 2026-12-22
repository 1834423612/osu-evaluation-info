import { z } from "zod";
import { courseCode, majorCode } from "./pathway-payload.ts";

export const optionCampus = z.enum(["COL", "LMA", "MNS", "MRN", "NWK", "WST"]);
const term = z.string().regex(/^\d{3}[248]$/);
const tag = z.string().regex(/^(?:CIV|F[1-7]|T[1-8])$/);
const pair = z.tuple([courseCode, courseCode]);
const text = z.string().min(1);

export const substitutionQuery = z
  .strictObject({
    major: majorCode,
    variant: z
      .string()
      .regex(/^[a-z0-9-]{1,48}$/)
      .default("standard"),
    course: courseCode.optional(),
    term: term.optional(),
    campus: optionCampus.default("COL"),
    entry: z.coerce.number().int().min(2020).max(2034).default(2026),
  })
  .refine((q) => !q.term || q.course);
export type SubstitutionQuery = z.infer<typeof substitutionQuery>;

const offer = z
  .strictObject({
    title: text,
    credits: z.number().positive(),
    campus: optionCampus,
    observed: term,
    rules: z.array(text),
    tags: z.array(text),
    eq: text.optional(),
    department: text.optional(),
    classes: z.int().positive().optional(),
    distance: z.int().nonnegative().optional(),
  })
  .refine((o) => (o.distance ?? 0) <= (o.classes ?? 0));
export const substitutionSchema = z.strictObject({
  format: z.literal(1),
  publication: z.uuid(),
  edition: text,
  programs: z.record(
    majorCode,
    z.strictObject({
      tree: text,
      groups: z.array(
        z.strictObject({
          title: text,
          codes: z.array(courseCode).min(2),
          official: z.boolean(),
          cumulative: z.boolean(),
          grade: text.optional(),
        }),
      ),
    }),
  ),
  surveys: z.array(courseCode).nonempty(),
  surveyPairs: z.array(pair),
  pairs: z.record(tag, z.array(pair)),
  geCourses: z.record(
    tag,
    z.record(
      courseCode,
      z.enum(["standard", "standalone_list", "one_course", "two_courses"]),
    ),
  ),
  catalog: z.record(courseCode, z.array(offer).nonempty()),
});
export type SubstitutionData = z.infer<typeof substitutionSchema>;
export type Observation = z.infer<typeof offer>;
