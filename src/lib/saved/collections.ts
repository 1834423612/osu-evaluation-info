"use client";
import { browserStorage } from "../preferences/browser-storage.ts";
import { PREFERENCES_EVENT } from "../preferences/locale.ts";
import { readSavedWorkspace, SAVED_WORKSPACE_KEY } from "./workspace.ts";
import {
  collectionSchema,
  collectionsSchema,
  type SavedCollection,
} from "./collection-schema.ts";
/** The caller allocates fresh local ids for each open share. Further partial
 * imports from that view extend the local folder, preserving edits and order. */
export function mergeImportedFolders(
  live: SavedCollection[],
  incoming: SavedCollection[],
) {
  const updates = new Map(incoming.map((folder) => [folder.id, folder]));
  const result = live.map((folder) => {
    const imported = updates.get(folder.id);
    if (!imported) return folder;
    updates.delete(folder.id);
    return {
      ...folder,
      members: [...new Set([...folder.members, ...imported.members])],
    };
  });
  return [...result, ...updates.values()];
}

export function readCollections(): SavedCollection[] {
  return readSavedWorkspace(browserStorage()).collections ?? [];
}
/** Call inside withSavedMutation; all organization and favorite writes share its lock. */
export function editCollections(
  edit: (current: SavedCollection[]) => SavedCollection[],
) {
  const store = browserStorage(),
    current = readSavedWorkspace(store);
  const next = collectionsSchema.parse(edit(current.collections ?? []));
  store.setItem(
    SAVED_WORKSPACE_KEY,
    JSON.stringify({ ...current, version: 2, collections: next }),
  );
  window.dispatchEvent(new Event(PREFERENCES_EVENT));
}
export function saveCollection(
  value: SavedCollection,
  expected?: SavedCollection | null,
) {
  const next = collectionSchema.parse(value);
  editCollections((current) => {
    const live = current.find((x) => x.id === next.id);
    if (
      expected !== undefined &&
      JSON.stringify(live ?? null) !== JSON.stringify(expected)
    )
      throw new Error("collection_changed");
    return current.some((x) => x.id === next.id)
      ? current.map((x) => (x.id === next.id ? next : x))
      : [...current, next];
  });
}
export function assignCollection(
  keys: Set<string>,
  target: string,
  source?: string,
) {
  editCollections((current) => {
    if (!current.some((x) => x.id === target))
      throw new Error("collection_removed");
    return current.map((x) =>
      x.id === target
        ? { ...x, members: [...new Set([...x.members, ...keys])] }
        : x.id === source
          ? { ...x, members: x.members.filter((key) => !keys.has(key)) }
          : x,
    );
  });
}
