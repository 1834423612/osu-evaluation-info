import { z } from "zod";

export const searchReportSchema = z.strictObject({
  scope: z.enum(["section", "term", "route", "degree"]),
  result: z.enum([
    "feasible",
    "infeasible",
    "unknown",
    "invalid_input",
    "cancelled",
  ]),
  proof: z.enum(["witness", "exhaustive", "bound", "none"]),
  optimal: z.boolean(),
  limitedBy: z.array(
    z.enum([
      "candidate",
      "component",
      "beam",
      "route",
      "nodes",
      "memory",
      "time",
      "catalog_partial",
      "missing_evidence",
    ]),
  ),
  outputTruncated: z.boolean(),
  evidence: z.strictObject({
    eligibility: z.enum(["confirmed", "conditional", "blocked", "unknown"]),
    meeting: z.enum(["known", "partial", "unknown"]),
    linkage: z.enum(["verified", "not_needed", "unknown", "invalid"]),
    seat: z.enum(["open", "full", "waitlist", "unknown"]),
  }),
  counters: z.strictObject({
    expanded: z.int().nonnegative(),
    pruned: z.int().nonnegative(),
    rejected: z.int().nonnegative(),
    peakFrontier: z.int().nonnegative(),
  }),
  reasons: z.array(
    z.strictObject({
      code: z.string(),
      scope: z.string(),
      evidenceRefs: z.array(z.string()),
    }),
  ),
});
export type SearchReport = z.infer<typeof searchReportSchema>;
export type SearchLimit = SearchReport["limitedBy"][number];
