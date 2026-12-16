import { z } from "zod";

// Display only. No scores, model inputs or links to individual student plans.
export const simulationTerms = [
  "1268",
  "1272",
  "1278",
  "1282",
  "1288",
  "1292",
  "1298",
  "1302",
] as const;
const caption = z
  .string()
  .trim()
  .min(1)
  .max(3200)
  .refine((s) => !/[\w.%-]+@[\w.-]+|https?:\/\/|[<>]/i.test(s));
const course = z
  .string()
  .regex(/^[A-Z][A-Z& ]{1,11} \d{4}(?:\.\d{1,2})?[A-Z]?$/);
const units = z.number().min(0).max(99);
const source = z
  .string()
  .max(1024)
  .refine((s) => {
    if (!URL.canParse(s)) return false;
    const url = new URL(s);
    if (
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      !/(^|\.)osu\.edu$/i.test(url.hostname)
    )
      return false;
    for (const [key, value] of url.searchParams) {
      if (
        url.hostname === "degreeplanner.osu.edu" &&
        key === "id" &&
        /^\d+$/.test(value)
      )
        continue;
      if (
        url.hostname === "hrs.osu.edu" &&
        ((key === "sc_lang" && value === "en") ||
          (key === "hash" && /^[a-f0-9]{32}$/i.test(value)))
      )
        continue;
      return false;
    }
    return true;
  });
const item = z.union([
  z.tuple([course, units]),
  z.tuple([course, units, z.literal("reserved")]),
]);
const program = z.strictObject({
  id: z.number().int().positive(),
  code: z.string().regex(/^[A-Z0-9-]+$/),
  title: caption,
  college: caption,
  version: z.number().int().positive(),
  versionLabel: caption,
  track: caption,
  trackZh: caption,
  assumptions: caption,
  assumptionsZh: caption,
  sources: z.array(source).min(1).max(20),
  terms: z.array(z.array(item).min(1).max(30)).length(simulationTerms.length),
});
export const simulationSchema = z.strictObject({
  edition: z.string().regex(/^\d{8}-r\d+$/),
  publishedAt: z.iso.datetime(),
  programs: z
    .array(program)
    .min(1)
    .refine((rows) => new Set(rows.map((p) => p.id)).size === rows.length),
});
export type SimulationLibrary = z.infer<typeof simulationSchema>;
export type Simulation = z.infer<typeof program>;
