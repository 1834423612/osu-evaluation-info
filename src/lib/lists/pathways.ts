import bundle from "../../../data/planning/pathway-details.json" with { type: "json" };
import { pathwayIndex } from "./pathway-index.ts";
import type { Pathway, CourseEvidence } from "./pathway-schedule.ts";
export { materialize, toPlanShare } from "./pathway-schedule.ts";

// Only the server reads the full collection. Send one major and its observed offerings.
export function readPathway(code: string): Pathway {
  const summary = pathwayIndex.find((p) => p.code === code);
  if (!summary) throw Error("Unknown major");
  const programs = bundle.programs as unknown as Record<
    string,
    Omit<Pathway, "meta" | "catalog">
  >;
  const courses: Record<string, CourseEvidence> = bundle.catalog;
  return {
    ...programs[code],
    meta: bundle.meta,
    catalog: Object.fromEntries(summary.courses.map((k) => [k, courses[k]])),
  };
}
