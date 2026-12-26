import { studyAddress } from "./study-view-keys.ts";
import { parseCourseView } from "../preferences/course-views.ts";
import { explorationStartSchema, type Plan } from "./model.ts";
import type { RefTree } from "./reference-model.ts";
import type { StudyPlan } from "./reference-solver.ts";
import type { StudyForm } from "./study-settings.ts";
import { z } from "zod";
import { domains } from "./study-preferences.ts";
import { refCodeParts, referenceCampuses } from "./reference-model.ts";

// Durable settings keep only choices. The short-lived result is isolated in
// session storage and never supplies an approval or a registration check.
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const campus = z.enum(referenceCampuses);
const period = z.string().regex(/^1\d{2}[248]$/);
const lockedCode = z
  .string()
  .max(64)
  .refine((code) => !!refCodeParts(code));
const optionId = z
  .string()
  .regex(/^-?\d+--?\d+-\d+$/)
  .max(48);
const formFields: z.ZodType<StudyForm> = z
  .object({
    entry: period,
    start: period,
    graduation: period,
    summer: z.boolean(),
    campus,
    move: z.union([period, z.literal("")]),
    regional: z.array(campus),
    campusChoices: z.record(period, campus).optional(),
    regionalFrom: z.union([period, z.literal("")]),
    campusApproved: z.boolean(),
    admission: period.or(z.enum(["pending", "admitted"])),
    exploration: explorationStartSchema.optional(),
    entryPath: z
      .enum(["current_osu", "external_transfer", "unknown"])
      .optional(),
    specialization: period.or(z.enum(["pending", "admitted"])).optional(),
    visitMode: z.enum(["strict", "compare", "no_col", "no_travel"]).optional(),
    education: z.enum(["auto", "new", "legacy"]),
    tracks: z.record(z.string(), z.string()),
    language: z.string(),
    theme: z.string(),
    connection: z.boolean(),
    entryReady: z.boolean(),
    recentEarthScience: z.boolean(),
    civicExempt: z.boolean(),
    complete: z.boolean(),
    forecast: z.boolean(),
    offeringHistory: z.boolean().optional(),
    honors: z.boolean(),
    earned: z.string(),
    target: z.string(),
    limit: z.string(),
    preferredLimit: z.string().optional(),
    incompleteCredits: z
      .array(z.enum(["earned", "target", "limit", "preferredLimit"]))
      .optional(),
  })
  .refine(
    (goal) =>
      !goal.exploration ||
      (goal.exploration.start >= goal.entry &&
        goal.exploration.start <= goal.graduation),
  );
const inputs = z.object({
  optionId: optionId.optional(),
  adjustments: z
    .array(
      z.discriminatedUnion("kind", [
        z.strictObject({
          kind: z.literal("pool"),
          path: z.string().max(300),
          codes: z.array(z.string().max(64)).min(1).max(100),
        }),
        z.strictObject({
          kind: z.literal("place"),
          code: z.string().max(64),
          term: period,
          campus,
          from: period,
        }),
        z.strictObject({
          kind: z.literal("draft"),
          code: z.string().max(64),
          term: period,
        }),
        z.strictObject({
          kind: z.literal("campus"),
          code: lockedCode,
          campus,
        }),
        z.strictObject({
          kind: z.literal("term"),
          code: lockedCode,
          term: period,
        }),
      ]),
    )
    .max(200)
    .optional(),
  form: formFields,
  pace: z.object({
    pace: z.partialRecord(
      z.enum(domains),
      z.enum(["gentle", "normal", "confident"]),
    ),
    challenge: z.string(),
    interests: z.string(),
    maxHeavy: z.number().int(),
  }),
  useSequence: z.boolean().default(false),
  // An older client could expose the failed initial attempt as a result.
  mode: z
    .enum(["auto", "later", "original"])
    .transform((v) => (v === "original" ? ("auto" as const) : v))
    .nullable()
    .default(null),
});
export type StudyDraft = z.infer<typeof inputs>;
export type StudyCopySettings = Pick<
  StudyDraft,
  "form" | "pace" | "useSequence"
> & {
  tree: RefTree;
};
export type SaveStudyPlan = (
  plan: Plan,
  copy: boolean,
  title: string,
  settings: StudyCopySettings,
) => void;
const saved = inputs.extend({
  revision: z.int().positive().optional(),
  id: z.number().int().positive(),
  version: z.number().int().positive(),
  code: z.string(),
  tree: z.string(),
  source: z.string(),
});
type Saved = z.infer<typeof saved>;
const prefix = "course-atlas:study-preview:v1:";
const maxLength = 1_200_000;

export function studyScope(account: string | null, scenario: string | null) {
  return prefix + studyStamp([account, scenario]);
}
// A change detector, not a credential. Saving a proposal still requires a
// fresh public catalog and the normal full placement and link validation.
export function studyStamp(value: unknown) {
  const data = JSON.stringify(value);
  let a = 2166136261,
    b = 0;
  for (let i = 0; i < data.length; i++) {
    const n = data.charCodeAt(i);
    a = Math.imul(a ^ n, 16777619);
    b = (Math.imul(b, 31) + n) | 0;
  }
  return [a, b, data.length].join("-");
}
// Persisted forms and adjustments are reconstructed by their schemas. Only
// object key order can change without changing a choice. Keep array order.
export function studyChoicesStamp(value: unknown) {
  return studyStamp(
    JSON.stringify(value, (_, item) =>
      item && typeof item === "object" && !Array.isArray(item)
        ? Object.fromEntries(
            Object.keys(item)
              .sort()
              .map((key) => [key, item[key]]),
          )
        : item,
    ),
  );
}
/** Course assignment only: presentation order and label changes do not
 * distinguish scenarios. Recompute from the preview on each comparison. */
export function scenarioId(preview: StudyPlan) {
  return studyStamp(
    preview.picks
      .map((p) => [
        p.code,
        p.term,
        p.campus ?? null,
        p.credits,
        p.estimatedHours ?? null,
      ])
      .sort(),
  );
}
// The primary plan also owns sibling scenarios and personal calendars. They
// must not invalidate or be copied into a preview for the selected degree.
export function studyPlanStamp(plan: Plan) {
  return studyStamp({
    ...plan,
    scenarios: undefined,
    schedule: {
      ...plan.schedule,
      calendars: undefined,
      officialCalendarPresentation: undefined,
    },
  });
}

const resultPrefix = "course-atlas:study-result:v1:";
export function resultSlot(scope: string, board: string, tree: RefTree) {
  return (
    resultPrefix +
    studyStamp(scope) +
    ":" +
    board +
    ":" +
    studyStamp([tree.program.id, tree.version.id, tree.version.treeId])
  );
}
// A semester can change while the degree builder isn't mounted. Inspect only
// slot names. Do not deserialize results or hash boards with no saved result.
export function pruneStudyResults(
  workspace: Plan,
  account: string | null,
  storage?: Pick<Storage, "length" | "key" | "removeItem">,
) {
  try {
    const store = storage ?? sessionStorage;
    const scopes = new Map<string, Plan>();
    scopes.set(studyStamp(studyScope(account, null)), workspace);
    for (const item of workspace.scenarios ?? [])
      scopes.set(studyStamp(studyScope(account, item.id)), item.plan);
    const stamps = new Map<string, string>();
    for (let i = store.length - 1; i >= 0; i--) {
      const key = store.key(i);
      if (!key?.startsWith(resultPrefix)) continue;
      const [scope, board] = key.slice(resultPrefix.length).split(":");
      const plan = scopes.get(scope);
      if (plan && !stamps.has(scope)) stamps.set(scope, studyPlanStamp(plan));
      if (!plan || stamps.get(scope) !== board) store.removeItem(key);
    }
  } catch {
    /* A disabled store falls back to a fresh solve. */
  }
}

function studySource(plan: Plan) {
  return studyStamp(
    plan.documents
      .filter((d) => d.source !== "manual")
      .map((d) => d.id)
      .sort(),
  );
}
function treeKey(t: RefTree) {
  return JSON.stringify([t.program.id, t.version.id, t.version.treeId]);
}
// Keep the stable settings slot. The envelope version controls migration.
const storageKey = (scope: string) =>
  scope.replace(prefix, "course-atlas:study-settings:v2:");
const schema = 3;
// Preserve v1 settings across the upgrade, but never replay v1 course
// choices, totals, permissions, or draft movements.
function entries(scope: string, store?: Store): Saved[] {
  const key = storageKey(scope);
  const current = (store ?? localStorage).getItem(key);
  const raw = current ?? (store ?? sessionStorage).getItem(scope);
  if (raw == null) return [];
  if (!raw || raw.length > maxLength) throw Error("invalid_settings");
  const data = JSON.parse(raw);
  if (
    (data.schema !== undefined && data.schema !== schema) ||
    !Array.isArray(data.items) ||
    data.check !== studyStamp(data.items)
  )
    throw Error("invalid_settings");
  return data.items.flatMap((row: Record<string, unknown>) => {
    try {
      if (!current) {
        const [, program, version, tree] = JSON.parse(String(row.tree));
        row = {
          ...row,
          tree: JSON.stringify([program, version, tree]),
          mode: "auto",
          adjustments: undefined,
          source: "v1:" + String(row.board),
          useSequence: !!(row.preview as { sequence?: unknown })?.sequence,
        };
      }
      if (!current || data.schema !== schema) {
        // These fields did not exist in v1 or v2. Never synthesize a
        // scenario selection or a single-axis lock from a legacy record.
        delete row.optionId;
        delete row.revision;
        if (
          Array.isArray(row.adjustments) &&
          row.adjustments.some((e) => e.kind === "campus" || e.kind === "term")
        )
          delete row.adjustments;
      }
      return [saved.parse(row)];
    } catch {
      if (data.schema === schema) throw Error("invalid_settings");
      return [];
    }
  });
}
function storeItems(scope: string, items: Saved[], store?: Store) {
  const cache = store ?? localStorage;
  const key = storageKey(scope);
  const raw = JSON.stringify({ schema, items, check: studyStamp(items) });
  if (raw.length > maxLength) return false;
  if (items.length) cache.setItem(key, raw);
  else cache.removeItem(key);
  (store ?? sessionStorage).removeItem(scope);
  return true;
}
function sameVersion(row: Saved, tree: RefTree) {
  return (
    row.id === tree.program.id &&
    row.version === tree.version.id &&
    row.code === tree.program.code
  );
}
function withDraft(
  items: Saved[],
  plan: Plan,
  tree: RefTree,
  draft: StudyDraft,
) {
  const key = treeKey(tree);
  const old = items.find((row) => row.tree === key);
  const item = saved.parse({
    ...draft,
    id: tree.program.id,
    version: tree.version.id,
    tree: key,
    source: studySource(plan),
    code: tree.program.code,
    revision: old?.revision ?? 1,
  });
  if (old && studyStamp(old) !== studyStamp(item))
    item.revision = (old.revision ?? 0) + 1;
  return [
    item,
    ...items.filter((row) => row.tree !== key && !sameVersion(row, tree)),
  ];
}
export function rememberStudy(
  scope: string,
  plan: Plan,
  tree: RefTree,
  draft: StudyDraft,
  store?: Store,
) {
  try {
    return storeItems(
      scope,
      withDraft(entries(scope, store), plan, tree, draft),
      store,
    );
  } catch {
    return false;
  }
}
// Applied placements already belong to the new board. Its settings live in
// a separate, device-local scope. Recompute from fresh evidence when reopened,
// without replaying a portfolio choice, a draft move or approval to save.
export function rememberStudyCopy(
  scope: string,
  plan: Plan,
  { tree, form, pace, useSequence }: StudyCopySettings,
  store?: Store,
) {
  return rememberStudy(
    scope,
    plan,
    tree,
    { form, pace, useSequence, mode: "auto" },
    store,
  );
}
export function recentStudy(scope: string, _plan: Plan, store?: Store) {
  try {
    const item = entries(scope, store)[0];
    return item
      ? { id: item.id, version: item.version, code: item.code }
      : null;
  } catch {
    return null;
  }
}
export function recalledStudy(
  scope: string,
  plan: Plan,
  tree: RefTree,
  store?: Store,
): StudyDraft | null {
  try {
    const item = entries(scope, store).find(
      (x) => x.tree === treeKey(tree) && sameVersion(x, tree),
    );
    return restore(item, plan);
  } catch {
    return null;
  }
}
function restore(item: Saved | undefined, plan: Plan): StudyDraft | null {
  if (!item) return null;
  if (
    item.source === studySource(plan) ||
    (item.source.startsWith("v1:") &&
      item.source === "v1:" + studyPlanStamp(plan))
  )
    return inputs.parse(item);
  // A replacement report may share the same workspace and program.
  // Carry preferences forward, never the previous student's credit or eligibility.
  const form = {
    ...item.form,
    earned: "",
    campusApproved: false,
    admission: "pending",
    entryReady: false,
    civicExempt: false,
    recentEarthScience: false,
    connection: false,
    honors: false,
  };
  delete form.campusChoices;
  delete form.entryPath;
  delete form.exploration;
  delete form.specialization;
  if (form.visitMode === "compare") delete form.visitMode;
  if (form.incompleteCredits)
    form.incompleteCredits = form.incompleteCredits.filter(
      (field) => field !== "earned",
    );
  return inputs.parse({
    ...item,
    form,
    adjustments: undefined,
    optionId: undefined,
  });
}

type WriteResult = "saved" | "unavailable" | "conflict";
/** One session per open builder. Compare only the selected program, merge
 * siblings from storage, and adopt an external revision only on reload. */
export function openStudySession(
  scope: string,
  plan: Plan,
  tree: RefTree,
  store?: Store,
) {
  const key = storageKey(scope);
  const program = treeKey(tree);
  const selected = (items: Saved[]) =>
    items.find((row) => row.tree === program && sameVersion(row, tree)) ??
    items.find((row) => sameVersion(row, tree));
  const stamp = (items: Saved[]) => studyStamp(selected(items) ?? null);
  let baseline: string | undefined;
  let source = studySource(plan);
  let generation = 0;
  function reload(next: Plan) {
    generation++;
    try {
      const items = entries(scope, store);
      baseline = stamp(items);
      source = studySource(next);
      const previous = selected(items);
      const restored = restore(previous, next);
      if (!restored || previous?.tree === program) return restored;
      // A new tree fingerprint invalidates branch paths and schedule edits,
      // but keeps the student's settings for this degree and audit version.
      return {
        ...restored,
        form: { ...restored.form, tracks: {} },
        adjustments: undefined,
        optionId: undefined,
        mode: restored.mode ? ("auto" as const) : null,
      };
    } catch {
      baseline = undefined;
      return null;
    }
  }
  function changed() {
    try {
      return (
        baseline !== undefined && baseline !== stamp(entries(scope, store))
      );
    } catch {
      return baseline !== undefined;
    }
  }
  async function update(next?: {
    plan: Plan;
    draft: StudyDraft;
  }): Promise<WriteResult> {
    const started = generation;
    function commit(): WriteResult {
      if (started !== generation) return "conflict";
      if (baseline === undefined) return "unavailable";
      const items = entries(scope, store);
      if (
        baseline !== stamp(items) ||
        (next && source !== studySource(next.plan))
      )
        return "conflict";
      const latest = next
        ? withDraft(items, next.plan, tree, next.draft)
        : items.filter((row) => !sameVersion(row, tree));
      if (!storeItems(scope, latest, store)) return "unavailable";
      const expected = stamp(latest);
      if (stamp(entries(scope, store)) !== expected) return "conflict";
      baseline = expected;
      return "saved";
    }
    try {
      // Tabs share one envelope, so serialize the entire read/merge/write.
      // On browsers without Web Locks still verify before and after writing.
      const locks = globalThis.navigator?.locks;
      return locks ? await locks.request(key, commit) : commit();
    } catch {
      return "unavailable";
    }
  }
  return {
    draft: reload(plan),
    reload,
    changed,
    remember: (plan: Plan, draft: StudyDraft) => update({ plan, draft }),
    forget: () => update(),
    watch(onConflict: () => void) {
      function inspect(event?: StorageEvent) {
        if ((!event || event.key === key || event.key === null) && changed())
          onConflict();
      }
      window.addEventListener("storage", inspect);
      inspect();
      return () => window.removeEventListener("storage", inspect);
    },
  };
}
export function forgetStudy(
  scope: string,
  tree: RefTree | null,
  store?: Store,
) {
  try {
    return storeItems(
      scope,
      tree ? entries(scope, store).filter((x) => !sameVersion(x, tree)) : [],
      store,
    );
  } catch {
    return false;
  }
}

// An active marker survives reload. Normal navigation unmounts the builder
// and clears just the marker, so the user can resume from the board.
export function markActiveStudy(scope: string, tree: RefTree) {
  const key = scope + ":active";
  try {
    sessionStorage.setItem(
      key,
      studyStamp([
        studyAddress(location.search),
        tree.program.id,
        tree.version.id,
      ]),
    );
    return () => {
      try {
        sessionStorage.removeItem(key);
      } catch {
        /* private mode */
      }
    };
  } catch {
    return;
  }
}
// A compatible reload can adjust controls inside the planner. A direct link
// to another tab takes precedence over the active preview in this session.
export function requestedStudyView(params: URLSearchParams) {
  const single = (name: "planView" | "progressView") => {
    const values = params.getAll(name);
    return values.length === 1 ? values[0] : undefined;
  };
  const progress = parseCourseView("progressView", single("progressView"));
  const tab =
    parseCourseView("planView", single("planView")) ??
    (progress ? "map" : undefined);
  return { tab, progress };
}
export function activeStudy(
  scope: string,
  program?: { id: number; version: number },
) {
  try {
    const value = sessionStorage.getItem(scope + ":active");
    if (!value) return false;
    const { tab, progress } = requestedStudyView(
      new URLSearchParams(location.search),
    );
    if ((tab && tab !== "map") || (progress && progress !== "catalog"))
      return false;
    return (
      !program ||
      value ===
        studyStamp([studyAddress(location.search), program.id, program.version])
    );
  } catch {
    return false;
  }
}
