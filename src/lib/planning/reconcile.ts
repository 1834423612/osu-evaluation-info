import { emptyPlan, planSchema, type Plan } from "./model.ts";
import { mergeSnapshots } from "./snapshots.ts";
import { createScenario } from "./scenarios.ts";
import {
  indivisible,
  sameValue as same,
  sharedReferences,
  syncRows,
} from "./sync-rows.ts";
function merge(
  base: unknown,
  local: unknown,
  remote: unknown,
  field = "",
): unknown {
  if (same(local, base)) return remote;
  if (same(remote, base) || same(local, remote)) return local;
  if (indivisible(field)) return local;
  if (Array.isArray(local) && Array.isArray(remote)) {
    const { before, left, right, keys } = syncRows(field, base, local, remote);
    return keys.flatMap((key) => {
      const value = merge(
        before.get(key),
        left.get(key),
        right.get(key),
        field,
      );
      return value === undefined ? [] : [value];
    });
  }
  if (
    local &&
    remote &&
    typeof local === "object" &&
    typeof remote === "object"
  ) {
    const before = (base ?? {}) as Record<string, unknown>,
      left = local as Record<string, unknown>,
      right = remote as Record<string, unknown>;
    return Object.fromEntries(
      [...new Set([...Object.keys(left), ...Object.keys(right)])].flatMap(
        (key) => {
          const value = merge(before[key], left[key], right[key], key);
          return value === undefined ? [] : [[key, value]];
        },
      ),
    );
  }
  if (
    field === "refreshedAt" &&
    typeof local === "string" &&
    typeof remote === "string" &&
    Number.isFinite(Date.parse(local)) &&
    Number.isFinite(Date.parse(remote))
  )
    return Date.parse(local) >= Date.parse(remote) ? local : remote;
  // The local edit being submitted wins a concurrent edit to the same scalar.
  return local;
}
// Independent devices can generate the same reference ids. A second copy
// in the same board would make links and the editable degree goal ambiguous.
// Keep the selected plan active and the other as an independently editable
// scenario. Personal calendars belong to the account, not to a scenario.
function firstWorkspace(local: Plan, remote: Plan) {
  const scenarios = [...(local.scenarios ?? [])];
  const used = new Map(scenarios.map((s) => [s.id, s]));
  let count = 1;
  function spare() {
    while (used.has("sync-" + count)) count++;
    return "sync-" + count++;
  }
  for (const scenario of remote.scenarios ?? []) {
    const other = used.get(scenario.id);
    if (other && same(scenario, other)) continue;
    const row = other ? { ...scenario, id: spare() } : scenario;
    used.set(row.id, row);
    scenarios.push(row);
  }
  const common = sharedReferences(local, remote);
  if (!common.length)
    return planSchema.parse({ ...mergeSnapshots(local, remote), scenarios });
  const independent = (p: Plan) => {
    const plan = { ...p, schedule: { ...p.schedule } };
    delete plan.scenarios;
    delete plan.schedule.calendars;
    delete plan.schedule.officialCalendarPresentation;
    return plan;
  };
  const active = {
    ...local,
    scenarios,
    schedule: {
      ...local.schedule,
      calendars: [
        ...new Map(
          [
            ...(remote.schedule.calendars ?? []),
            ...(local.schedule.calendars ?? []),
          ].map((c) => [c.id, c]),
        ).values(),
      ],
      officialCalendarPresentation:
        local.schedule.officialCalendarPresentation ??
        remote.schedule.officialCalendarPresentation,
    },
  };
  if (same(independent(local), independent(remote)))
    return planSchema.parse(active);
  const { cloud } = common[0];
  const title = [
    cloud.code ?? cloud.title,
    cloud.reference?.label,
    cloud.studyGoal?.campus,
    "Ⅱ",
  ]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 60);
  return createScenario(active, title, spare(), remote);
}
export function reconcilePlans(
  base: Plan | null,
  local: Plan | null,
  remote: Plan | null,
): Plan | null {
  // Before the first shared version, imported IDs belong to separate devices.
  // Preserve both reports by remapping identities instead of combining their fields.
  if (
    !base &&
    local?.documents.length &&
    remote?.documents.length &&
    !same(local, remote)
  )
    return firstWorkspace(local, remote);
  const value = merge(base, local, remote) as Plan | null;
  if (!value) return null;
  const result = { ...emptyPlan(), ...value };
  result.scenarios = result.scenarios?.map((scenario) => ({
    ...scenario,
    plan:
      reconcilePlans(
        base?.scenarios?.find((s) => s.id === scenario.id)?.plan ?? null,
        local?.scenarios?.find((s) => s.id === scenario.id)?.plan ?? null,
        remote?.scenarios?.find((s) => s.id === scenario.id)?.plan ?? null,
      ) ?? emptyPlan(),
  }));
  const documents = new Set(result.documents.map((d) => d.id));
  result.programs = result.programs.filter((p) => documents.has(p.documentId));
  const programs = new Set(result.programs.map((p) => p.id));
  result.semesters = result.semesters
    .filter((s) => !s.documentId || documents.has(s.documentId))
    .flatMap((semester) => {
      // Reconciliation combines matching containers, then respects the schema's row budget.
      if (semester.courses.length <= 100) return [semester];
      const chunks = [];
      for (let offset = 0; offset < semester.courses.length; offset += 100)
        chunks.push({
          ...semester,
          courses: semester.courses.slice(offset, offset + 100),
        });
      return chunks;
    });
  result.requirements = result.requirements.filter((r) =>
    programs.has(r.programId),
  );
  let ids = new Set(result.requirements.map((r) => r.id));
  while (result.requirements.some((r) => r.parentId && !ids.has(r.parentId))) {
    result.requirements = result.requirements.filter(
      (r) => !r.parentId || ids.has(r.parentId),
    );
    ids = new Set(result.requirements.map((r) => r.id));
  }
  const courses = new Set(
    result.semesters.flatMap((s) => s.courses.map((c) => c.id)),
  );
  result.allocations = result.allocations.filter(
    (a) => courses.has(a.courseId) && ids.has(a.requirementId),
  );
  result.schedule = {
    ...result.schedule,
    placements: result.schedule.placements.filter((p) =>
      courses.has(p.courseId),
    ),
    groups: result.schedule.groups
      ?.filter((g) => !g.requirementId || ids.has(g.requirementId))
      .map((g) => ({
        ...g,
        courseIds: g.courseIds.filter((id) => courses.has(id)),
        selectedCourseId:
          g.selectedCourseId && courses.has(g.selectedCourseId)
            ? g.selectedCourseId
            : null,
      })),
  };
  result.schedule.terms = [
    ...new Set([
      ...result.schedule.terms,
      ...result.schedule.placements.flatMap((p) =>
        p.term ? [p.term.replace(/ /g, "")] : [],
      ),
    ]),
  ];
  return planSchema.parse(result);
}
