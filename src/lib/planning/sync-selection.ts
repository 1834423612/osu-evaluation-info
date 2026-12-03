import { emptyPlan, type Plan } from "./model.ts";
import type { SyncDifference } from "../sync/differences.ts";
import type { SyncFeatures } from "../sync/features.ts";
/** Select enabled domains from local, preserving paused domains from the other side. */
export function projectSyncPlan(
  local: Plan | null,
  other: Plan | null,
  features: SyncFeatures,
): Plan | null {
  if (features.planning && features.calendars) return local;
  if (!features.planning && !features.calendars) return other;
  const source = features.planning ? local : other;
  const schedule = (features.calendars ? local : other)?.schedule;
  const calendars = schedule?.calendars;
  const presentation = schedule?.officialCalendarPresentation;
  if (!source && !calendars?.length && !presentation) return null;
  const result = structuredClone(source ?? emptyPlan());
  if (calendars === undefined) delete result.schedule.calendars;
  else result.schedule.calendars = structuredClone(calendars);
  if (presentation)
    result.schedule.officialCalendarPresentation = { ...presentation };
  else delete result.schedule.officialCalendarPresentation;
  return result;
}
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
export type PlanConflictDifference = SyncDifference & { fieldPath: string };
function planRowLabel(value: unknown, key: string) {
  if (!value || typeof value !== "object") return key;
  const row = value as Record<string, unknown>;
  const code = [row.subject, row.number].filter(Boolean).join(" ");
  const label = [code, row.title ?? row.name ?? row.term]
    .filter(Boolean)
    .join(" · ");
  return label || key;
}
/** Compare competing values using the same row identities as plan reconciliation. */
export function planConflictDifferences(
  base: unknown,
  local: unknown,
  remote: unknown,
  path = "plan",
  location: string[] = ["plan"],
  recordKeys: string[] = [],
): PlanConflictDifference[] {
  if (same(local, base) || same(remote, base) || same(local, remote)) return [];
  if (Array.isArray(local) && Array.isArray(remote)) {
    const keyed = (values: unknown[]) => {
      const result = new Map<string, unknown>();
      for (const v of values) {
        if (!v || typeof v !== "object") {
          result.set(JSON.stringify(v), v);
          continue;
        }
        const row = v as Record<string, unknown>;
        const key = path.endsWith("semesters")
          ? JSON.stringify([row.documentId, row.term, row.creditOrigin])
          : path.endsWith("allocations")
            ? `${row.courseId}|${row.requirementId}`
            : String(row.id ?? row.courseId ?? JSON.stringify(v));
        const previous = result.get(key) as Record<string, unknown> | undefined;
        result.set(
          key,
          path.endsWith("semesters") && previous
            ? {
                ...row,
                courses: [
                  ...(previous.courses as unknown[]),
                  ...(row.courses as unknown[]),
                ],
              }
            : v,
        );
      }
      return result;
    };
    const left = keyed(local),
      right = keyed(remote),
      before = keyed(Array.isArray(base) ? base : []);
    return [...new Set([...left.keys(), ...right.keys()])].flatMap((key) =>
      planConflictDifferences(
        before.get(key),
        left.get(key),
        right.get(key),
        path + "[]",
        [...location, planRowLabel(left.get(key) ?? right.get(key), key)],
        [...recordKeys, key],
      ),
    );
  }
  if (
    local &&
    remote &&
    typeof local === "object" &&
    typeof remote === "object"
  ) {
    const left = local as Record<string, unknown>,
      right = remote as Record<string, unknown>,
      before = (base ?? {}) as Record<string, unknown>;
    return [...new Set([...Object.keys(left), ...Object.keys(right)])].flatMap(
      (key) =>
        key === "updatedAt" ||
        (key === "refreshedAt" && path.endsWith("calendars[]"))
          ? []
          : planConflictDifferences(
              before[key],
              left[key],
              right[key],
              path + "." + key,
              [...location, key],
              recordKeys,
            ),
    );
  }
  return [
    { fieldPath: path, path: location, recordKeys, local, cloud: remote },
  ];
}

export function planConflicts(
  base: unknown,
  local: unknown,
  remote: unknown,
): string[] {
  return planConflictDifferences(base, local, remote).map(
    (difference) => difference.fieldPath,
  );
}

export function planDomainFeatures(
  feature: "planning" | "calendars",
): SyncFeatures {
  return {
    favorites: false,
    planning: feature === "planning",
    calendars: feature === "calendars",
  };
}

export function domainConflictDifferences(
  base: Plan | null,
  local: Plan | null,
  remote: Plan | null,
  feature: "planning" | "calendars",
) {
  if (!base) return [];
  const mask = planDomainFeatures(feature);
  return planConflictDifferences(
    base,
    projectSyncPlan(local, base, mask),
    projectSyncPlan(remote, base, mask),
  );
}
