import type { Plan } from "./model.ts";
import type { RefTree } from "./reference-model.ts";
import type { StudyForm } from "./study-settings.ts";
import { z } from "zod";
import { domains } from "./study-preferences.ts";
import { referenceCampuses } from "./reference-model.ts";

// Keep settings and explicit choices only. No computed schedule, imported
// records, credit estimates, or approval to save may cross a reload.
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const campus = z.enum(referenceCampuses);
const period = z.string().regex(/^1\d{2}[248]$/);
const formFields: z.ZodType<StudyForm> = z.object({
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
  admission: z.string(),
  entryPath: z.enum(["current_osu", "external_transfer", "unknown"]).optional(),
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
  honors: z.boolean(),
  earned: z.string(),
  target: z.string(),
  limit: z.string(),
  preferredLimit: z.string().optional(),
  incompleteCredits: z
    .array(z.enum(["earned", "target", "limit", "preferredLimit"]))
    .optional(),
});
const inputs = z.object({
  adjustments: z
    .array(
      z.discriminatedUnion("kind", [
        z.object({
          kind: z.literal("pool"),
          path: z.string().max(300),
          codes: z.array(z.string().max(64)).min(1).max(100),
        }),
        z.object({
          kind: z.literal("place"),
          code: z.string().max(64),
          term: period,
          campus,
          from: period,
        }),
        z.object({
          kind: z.literal("draft"),
          code: z.string().max(64),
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
const saved = inputs.extend({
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
// Preserve v1 settings across the upgrade, but never replay v1 course
// choices, totals, permissions, or draft movements.
function entries(scope: string, store?: Store): Saved[] {
  const key = scope.replace(prefix, "course-atlas:study-settings:v2:");
  const current = (store ?? localStorage).getItem(key);
  const raw = current ?? (store ?? sessionStorage).getItem(scope);
  if (!raw || raw.length > maxLength) return [];
  try {
    const data = JSON.parse(raw);
    if (!Array.isArray(data.items) || data.check !== studyStamp(data.items))
      return [];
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
        const item = saved.safeParse(row);
        return item.success ? [item.data] : [];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}
function storeItems(scope: string, items: Saved[], store?: Store) {
  const cache = store ?? localStorage;
  const key = scope.replace(prefix, "course-atlas:study-settings:v2:");
  const raw = JSON.stringify({ items, check: studyStamp(items) });
  if (raw.length > maxLength) return false;
  if (items.length) cache.setItem(key, raw);
  else cache.removeItem(key);
  (store ?? sessionStorage).removeItem(scope);
  return true;
}
export function rememberStudy(
  scope: string,
  plan: Plan,
  tree: RefTree,
  draft: StudyDraft,
  store?: Store,
) {
  try {
    const item = saved.parse({
      ...draft,
      id: tree.program.id,
      version: tree.version.id,
      tree: treeKey(tree),
      source: studySource(plan),
      code: tree.program.code,
    });
    return storeItems(
      scope,
      [item, ...entries(scope, store).filter((x) => x.tree !== item.tree)],
      store,
    );
  } catch {
    return false;
  }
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
    const item = entries(scope, store).find((x) => x.tree === treeKey(tree));
    if (!item) return null;
    if (
      item.source === studySource(plan) ||
      (item.source.startsWith("v1:") &&
        item.source === "v1:" + studyPlanStamp(plan))
    )
      return item;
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
    delete form.specialization;
    if (form.visitMode === "compare") delete form.visitMode;
    if (form.incompleteCredits)
      form.incompleteCredits = form.incompleteCredits.filter(
        (field) => field !== "earned",
      );
    return { ...item, form, adjustments: undefined };
  } catch {
    return null;
  }
}
export function forgetStudy(
  scope: string,
  tree: RefTree | null,
  store?: Store,
) {
  try {
    return storeItems(
      scope,
      tree ? entries(scope, store).filter((x) => x.tree !== treeKey(tree)) : [],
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
      studyStamp([location.search, tree.program.id, tree.version.id]),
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
export function activeStudy(
  scope: string,
  program?: { id: number; version: number },
) {
  try {
    const value = sessionStorage.getItem(scope + ":active");
    return program
      ? value === studyStamp([location.search, program.id, program.version])
      : !!value;
  } catch {
    return false;
  }
}
