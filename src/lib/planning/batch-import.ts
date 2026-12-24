import { emptyPlan, planSchema, type Plan } from "./model.ts";
import {
  batchLimits,
  planningBatches,
  parseImportPlan,
  importLimits,
  importIssue,
  type ImportIssue,
} from "./import-limits.ts";
import { refreshImportedReports } from "./reimport.ts";
import { mergeSnapshots } from "./snapshots.ts";
type Input = Pick<File, "name" | "size" | "text">;
type Options = {
  existing: Plan;
  replace: boolean;
  signal: AbortSignal;
  extract: (file: Input) => Promise<Plan>;
  autoSplit?: boolean;
  progress?: (
    completed: number,
    total: number,
    batch: number,
    batches: number,
  ) => void;
  // Keep academic content separate from the count-only diagnostic payload.
  recover?: (file: number, plan: Plan) => void;
};
/** A board can have settings and independent plans before its first report.
 * Keep the report's academic metadata and IDs intact. */
function firstReport(existing: Plan, incoming: Plan) {
  const { schedule, hiddenPrograms } = mergeSnapshots(incoming, existing);
  return parseImportPlan({
    ...incoming,
    schedule,
    hiddenPrograms,
    scenarios: [...(existing.scenarios ?? []), ...(incoming.scenarios ?? [])],
  });
}
/** Stage locally, then commit once. Cancellation never leaves a half-imported workspace. */
export async function importPlanningFiles(
  files: readonly Input[],
  options: Options,
) {
  if (!files.length || (!options.autoSplit && batchLimits(files).length))
    throw Error("batch-size");
  let plan = options.replace ? emptyPlan() : planSchema.parse(options.existing);
  let imported = 0,
    updated = 0,
    unchanged = 0,
    stale = 0,
    failed = 0,
    empty = 0;
  const issues: ImportIssue[] = [];
  const batches = planningBatches(files);
  let position = 0;
  for (const [index, batch] of batches.entries()) {
    if (index) await new Promise<void>((resolve) => setTimeout(resolve, 0));
    for (const file of batch) {
      if (options.signal.aborted) throw Error("cancelled");
      position++;
      let incoming: Plan | undefined;
      try {
        const json = /\.json$/i.test(file.name);
        const key = json ? "json" : "size";
        if (file.size > importLimits[key]) throw Error(key + ":" + file.size);
        incoming = parseImportPlan(
          json ? JSON.parse(await file.text()) : await options.extract(file),
        );
        if (
          !incoming.semesters.some((s) => s.courses.length) &&
          !incoming.requirements.length
        ) {
          empty++;
          issues.push({ file: position, kind: "empty", limits: [] });
        } else {
          incoming.reviewed = false;
          if (!plan.documents.length && !plan.semesters.length) {
            plan = options.replace ? incoming : firstReport(plan, incoming);
            imported++;
          } else if (json) {
            plan = mergeSnapshots(plan, incoming);
            imported++;
          } else {
            const result = refreshImportedReports(plan, incoming);
            if (result.kind === "unchanged") unchanged++;
            else if (result.kind === "stale") stale++;
            else {
              plan = result.plan;
              updated += result.updated;
              imported++;
            }
          }
        }
      } catch (error) {
        const issue = importIssue(error, position, !!incoming);
        issues.push(issue);
        if (issue.kind === "capacity" && incoming && !options.signal.aborted)
          options.recover?.(position, incoming);
        failed++;
      }
      if (options.signal.aborted) throw Error("cancelled");
      options.progress?.(position, files.length, index + 1, batches.length);
    }
  }
  return {
    plan: imported ? { ...plan, reviewed: false } : options.existing,
    imported,
    updated,
    unchanged,
    stale,
    failed,
    empty,
    issues,
  };
}
