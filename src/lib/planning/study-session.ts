import type { Plan } from "./model.ts";
import type { RefTree } from "./reference-model.ts";
import type { StudyForm } from "./study-settings.ts";
import type { StudyPlan } from "./reference-solver.ts";
import type { DraftMove } from "./study-draft-move.ts";
import type { Pace } from "./study-preferences.ts";

// Tab-local and disposable. Never write a transcript, catalog, account identifier,
// raw PDF or a confirmation to the preview cache or to a public URL.
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type StudyDraft = {
  move?: DraftMove;
  form: StudyForm;
  pace: { pace: Pace; challenge: string; interests: string; maxHeavy: number };
  preview: StudyPlan;
  links: string[];
  drafts: boolean;
  copy: boolean;
};
type Saved = StudyDraft & {
  id: number;
  version: number;
  tree: string;
  code: string;
  board: string;
};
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

function treeKey(t: RefTree) {
  return JSON.stringify([
    t.edition,
    t.program.id,
    t.version.id,
    t.version.treeId,
  ]);
}
function entries(scope: string, store?: Store): Saved[] {
  const raw = (store ?? sessionStorage).getItem(scope);
  if (!raw || raw.length > maxLength) return [];
  const data = JSON.parse(raw);
  if (!Array.isArray(data.items) || data.check !== studyStamp(data.items))
    return [];
  return data.items.filter(
    (x: Saved) =>
      x?.form &&
      x.pace &&
      x.preview?.key &&
      typeof x.tree === "string" &&
      typeof x.code === "string" &&
      Number.isSafeInteger(x.id) &&
      Number.isSafeInteger(x.version) &&
      [
        x.links,
        x.preview.terms,
        x.preview.picks,
        x.preview.matches,
        x.preview.checks,
        x.preview.gaps,
        x.preview.matched,
        x.form.regional,
      ].every(Array.isArray),
  );
}
function storeItems(scope: string, items: Saved[], store?: Store) {
  const cache = store ?? sessionStorage;
  if (!items.length) {
    cache.removeItem(scope);
    return true;
  }
  while (items.length) {
    const raw = JSON.stringify({ items, check: studyStamp(items) });
    if (raw.length <= maxLength) {
      try {
        cache.setItem(scope, raw);
        return true;
      } catch {
        /* try without older previews */
      }
    }
    items.pop();
  }
  return false;
}
export function rememberStudy(
  scope: string,
  plan: Plan,
  tree: RefTree,
  draft: StudyDraft,
  store?: Store,
) {
  try {
    const { form, pace, preview, links, drafts, copy } = draft;
    const item: Saved = {
      ...(draft.move && { move: draft.move }),
      form,
      pace,
      preview,
      links,
      drafts,
      copy,
      id: tree.program.id,
      version: tree.version.id,
      tree: treeKey(tree),
      code: tree.program.code,
      board: studyPlanStamp(plan),
    };
    return storeItems(
      scope,
      [
        item,
        ...entries(scope, store)
          .filter((x) => x.tree !== item.tree)
          .slice(0, 3),
      ],
      store,
    );
  } catch {
    return false;
  }
}
export function recentStudy(scope: string, plan: Plan, store?: Store) {
  try {
    const items = entries(scope, store);
    if (!items.length) return null;
    const board = studyPlanStamp(plan);
    const item = items.find((x) => x.board === board);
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
    return item && item.board === studyPlanStamp(plan) ? item : null;
  } catch {
    return null;
  }
}
export function forgetStudy(scope: string, tree: RefTree, store?: Store) {
  try {
    return storeItems(
      scope,
      entries(scope, store).filter((x) => x.tree !== treeKey(tree)),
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
