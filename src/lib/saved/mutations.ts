import { readLocalItems } from "./local.ts";
import { itemKey, itemTitle } from "./exchange.ts";
import { userDatabase } from "../user-data/browser-db.ts";
import { savedScope } from "./scope.ts";
import { withinSavedTransaction } from "./mutation-context.ts";
import { notifySaveFailure } from "./capacity.ts";
/** The sync store is the common mutex for sync reconciliation and local edits.
 * Read and commit inside this synchronous callback; never await network or UI work here. */
export async function withSavedMutation<T>(action: () => T): Promise<T> {
  const scope = savedScope(),
    db = await userDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("sync", "readwrite"),
      req = tx.objectStore("sync").get("__saved_workspace_mutex__");
    let result: T;
    req.onsuccess = () => {
      try {
        if (savedScope() !== scope) throw new Error("account_changed");
        result = withinSavedTransaction(action);
        if (result && typeof (result as { then?: unknown }).then === "function")
          throw new Error("saved_mutation_must_be_synchronous");
      } catch (error) {
        tx.abort();
        reject(error);
      }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () =>
      reject(tx.error ?? new Error("saved_mutation_cancelled"));
    tx.onerror = () => reject(tx.error);
  });
}
type SavedAction = () => boolean | (() => void);
const pending = new Map<string, Promise<boolean>>();

// Two activations before IndexedDB completes refer to the same rendered state.
// Share that write across all buttons for the same item in this tab.
export function runFavoriteToggle(key: unknown[], action: SavedAction) {
  const id = JSON.stringify([savedScope(), ...key]);
  const current = pending.get(id);
  if (current) return current;
  const saving = runSavedAction(action).finally(() => pending.delete(id));
  pending.set(id, saving);
  return saving;
}

export function runSavedAction(action: SavedAction) {
  const scope = savedScope();
  const opener =
    typeof document === "undefined" ? null : document.activeElement;
  return withSavedMutation(() => {
    let before = new Set<string>();
    try {
      before = new Set(readLocalItems().map(itemKey));
    } catch {}
    const result = action();
    let added: ReturnType<typeof readLocalItems> = [];
    if (result) {
      try {
        added = readLocalItems().filter((item) => !before.has(itemKey(item)));
      } catch {}
    }
    return { result, added };
  })
    .then(({ result, added }) => {
      if (savedScope() !== scope) return false;
      if (typeof result === "function") result();
      // An IndexedDB write may finish after the user has moved on to another
      // control. Keep the save feedback, but do not steal focus for folders.
      if (
        result &&
        added.length === 1 &&
        (!opener || document.activeElement === opener)
      )
        window.dispatchEvent(
          new CustomEvent("course-atlas:favorite-added", {
            detail: {
              key: itemKey(added[0]),
              title: itemTitle(added[0]),
              scope,
            },
          }),
        );
      return !!result;
    })
    .catch((error) => {
      notifySaveFailure(error);
      return false;
    });
}
