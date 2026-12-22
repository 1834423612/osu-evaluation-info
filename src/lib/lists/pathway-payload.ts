import { z } from "zod";

const text = z.string().min(1);
const strings = z.array(text);
const count = z.int().nonnegative();
const hours = z.number().nonnegative();
const term = z.string().regex(/^\d{3}[248]$/);
export const majorCode = z.string().regex(/^[A-Z0-9]{1,20}-[A-Z0-9]{1,10}$/);
export const courseCode = z.string().regex(/^[A-Z0-9]{1,16} [A-Z0-9.]{1,16}$/);
const codes = z.array(courseCode);
const link = z.url({ protocol: /^https$/ }).refine((s) => {
  const url = new URL(s);
  return !url.username && !url.password && !url.port;
});
const official = link.refine((s) =>
  /(^|\.)osu\.edu$/.test(new URL(s).hostname),
);
const title = { title: text, titleZh: text };
const major = { ...title, college: text, code: majorCode };
const scenario = { ...title, theme: text, id: text };
const schedule = z.record(
  z.union([courseCode, z.string().regex(/^@[^|]+\|\d+$/)]),
  term,
);

export const releaseMetadata = z.strictObject({
  edition: text,
  publication: z.uuid(),
  publishedAt: z.iso.datetime(),
  asOf: z.iso.datetime(),
  campus: z.string().regex(/^[A-Z]{3}$/),
  campusName: text,
});
export const pathwaySummary = z.strictObject({
  ...major,
  courses: codes.nonempty(),
  variants: z
    .array(
      z.strictObject({
        ...scenario,
        courses: codes,
        options: z.record(courseCode, codes),
        hosts: z.array(z.strictObject({ school: text, online: z.boolean() })),
      }),
    )
    .nonempty(),
});
export const programEvidence = z.strictObject({
  ...major,
  id: count,
  version: count,
  versionLabel: text,
  minimum: hours,
  cip: text,
  awards: count,
  track: text,
  trackZh: text,
  assumptions: text,
  assumptionsZh: text,
  sources: z.array(official).nonempty(),
  sample: z.strictObject({ title: text, url: official }).optional(),
  treeId: text,
  state: text,
  omitted: count,
  nodes: count,
  edges: z.array(z.tuple([text, text])),
  base: schedule,
  options: z.record(text, codes),
  variants: z
    .array(
      z.strictObject({
        ...scenario,
        note: text,
        noteZh: text,
        changes: schedule,
        transfer: z
          .strictObject({
            target: courseCode,
            fallback: term,
            term,
            referenceTerm: term,
            status: z.literal("pending"),
            successors: codes,
          })
          .optional(),
        pendingHours: hours,
        counts: z.strictObject({
          review: count,
          manual: count,
          error: z.literal(0),
        }),
        review: strings,
        requirements: z.record(text, text),
        degree: z.array(
          z.strictObject({ key: text, tag: text, codes: strings, state: text }),
        ),
        gaps: strings,
        checks: strings,
        limited: z.boolean(),
        publishedHours: hours,
        estimatedHours: hours,
        reservedHours: hours,
      }),
    )
    .nonempty(),
});
export const courseEvidence = z.strictObject({
  seasons: z.record(
    z.string().regex(/^[248]$/),
    z.strictObject({
      title: text,
      credits: hours,
      observed: term,
      tags: strings,
      rules: strings,
      classes: count.optional(),
      distance: count.optional(),
      syllabi: count.optional(),
    }),
  ),
  metrics: z.array(
    z.strictObject({
      instrument: text,
      score: z.number(),
      responseCount: count,
      lastTerm: text,
      confidence: text,
    }),
  ),
  peer: z.strictObject({ difficulty: z.number(), reports: count }).optional(),
});
export const transferSources = z.strictObject({
  equivalencies: official,
  process: official,
  search: link,
  math: official,
  writing: official,
});
export const transferGuides = z.array(
  z.strictObject({
    school: text,
    course: text,
    target: courseCode,
    url: link,
  }),
);
export const transferSections = z.array(
  z.strictObject({
    school: text,
    course: text,
    name: text,
    hostHours: hours.optional(),
    url: link,
    policy: link,
    observed: term,
    section: z.string(),
    dates: z.string(),
    mode: z.enum(["online", "draft", "verify", "campus"]),
    note: text.optional(),
    noteZh: text.optional(),
  }),
);
