import { planSchema, REPORT_ROWS, type Plan } from "./model.ts";

const MB = 1024 * 1024;
export const importLimits = {
  files: 12,
  bytes: 60 * MB,
  size: 20 * MB,
  json: 4 * MB,
  pages: 200,
  seconds: 60,
  content: 60000,
  courses: REPORT_ROWS,
};
const fields = [
  "documents",
  "programs",
  "requirements",
  "allocations",
  "semesters",
  "courses",
  "alternatives",
  "scenarios",
  "terms",
  "groups",
  "placements",
  "calendars",
  "hiddenPrograms",
  "hiddenUnassignedIds",
  "credits",
  "courseIds",
  "page",
  "title",
] as const;
type Field = (typeof fields)[number];
export type ImportLimit = {
  key: keyof typeof importLimits | Field | "items" | "text" | "value";
  actual: number;
  maximum: number;
  position?: number;
};
export type ImportIssue = {
  file: number;
  kind:
    | "capacity"
    | "limit"
    | "empty"
    | "format"
    | "layout"
    | "invalid"
    | "timeout";
  limits: ImportLimit[];
};

class PlanningCapacityError extends Error {
  readonly limits: ImportLimit[];
  constructor(limits: ImportLimit[]) {
    super("planning-limit");
    this.limits = limits;
  }
}

// Zod omits the received value from its public issues. Read counts at the
// validated paths here and carry no path text, raw input or filenames to UI.
export function parseImportPlan(input: unknown): Plan {
  const result = planSchema.safeParse(input);
  if (result.success) return result.data;
  const limits: ImportLimit[] = [];
  for (const issue of result.error.issues) {
    if (issue.code !== "too_big") continue;
    let value = input;
    for (const part of issue.path) {
      if (
        value === null ||
        typeof value !== "object" ||
        !Object.hasOwn(value, part)
      ) {
        value = undefined;
        break;
      }
      value = (value as Record<PropertyKey, unknown>)[part];
    }
    const actual =
      Array.isArray(value) || typeof value === "string" ? value.length : value;
    if (typeof actual !== "number" || !Number.isFinite(actual)) continue;
    const key =
      fields.find((name) => name === issue.path.at(-1)) ??
      (issue.origin === "array"
        ? "items"
        : issue.origin === "string"
          ? "text"
          : "value");
    const index = issue.path.at(-2);
    limits.push({
      key,
      actual,
      maximum: Number(issue.maximum),
      ...(typeof index === "number" && { position: index + 1 }),
    });
  }
  if (limits.length) throw new PlanningCapacityError(limits);
  throw result.error;
}

export function importIssue(
  error: unknown,
  file: number,
  merging: boolean,
): ImportIssue {
  if (error instanceof PlanningCapacityError)
    return { file, kind: merging ? "capacity" : "limit", limits: error.limits };
  const message = error instanceof Error ? error.message : "";
  const match = /^(size|json|pages|content|courses):(\d+)$/.exec(message);
  if (match) {
    const key = match[1] as keyof typeof importLimits;
    const actual = Number(match[2]);
    if (Number.isSafeInteger(actual))
      return {
        file,
        kind: "limit",
        limits: [{ key, actual, maximum: importLimits[key] }],
      };
  }
  return {
    file,
    kind:
      message === "layout" || message === "format" || message === "timeout"
        ? message
        : "invalid",
    limits: [],
  };
}

export function batchLimits(files: readonly Pick<File, "size">[]) {
  const limits: ImportLimit[] = [];
  const bytes = files.reduce((total, f) => total + f.size, 0);
  if (files.length > importLimits.files)
    limits.push({
      key: "files",
      actual: files.length,
      maximum: importLimits.files,
    });
  // A single oversized file needs a smaller export, not a split-batch prompt.
  if (files.length > 1 && bytes > importLimits.bytes)
    limits.push({ key: "bytes", actual: bytes, maximum: importLimits.bytes });
  return limits;
}

export function planningBatches<T extends Pick<File, "size">>(
  files: readonly T[],
) {
  const batches: T[][] = [];
  let batch: T[] = [],
    bytes = 0;
  for (const file of files) {
    if (
      batch.length &&
      (batch.length >= importLimits.files ||
        bytes + file.size > importLimits.bytes)
    ) {
      batches.push(batch);
      batch = [];
      bytes = 0;
    }
    batch.push(file);
    bytes += file.size;
  }
  if (batch.length) batches.push(batch);
  return batches;
}

/** Use exactly the same schema and byte budget as the restore dialog. */
export function standaloneBackup(plan: Plan): Blob | null {
  const blob = new Blob([JSON.stringify(planSchema.parse(plan))], {
    type: "application/json",
  });
  return blob.size <= importLimits.json ? blob : null;
}
