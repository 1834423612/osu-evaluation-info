import { browserUuid } from "../uuid.ts";
import type { SyncFeatures } from "./features.ts";
import { syncItemKey as itemKey, type SyncItem } from "./items.ts";
import {
  sameSyncContent,
  type SyncRecord,
  type SyncResponse,
  type SyncOperation,
} from "./protocol.ts";
export type SyncConflict = {
  key: string;
  local: SyncItem | null;
  remote: SyncRecord;
};
export type SyncState = {
  version: 1;
  accountId: string;
  enabled: boolean;
  features?: Partial<SyncFeatures>;
  initialized: boolean;
  once: boolean;
  cursor: number;
  baseline: Record<string, SyncRecord>;
  seen: Record<string, SyncItem | null>;
  outbox: SyncOperation[];
  conflicts: SyncConflict[];
  needsReview: boolean;
  lastSyncAt: string | null;
  problem?: "offline" | "unavailable" | "unauthorized" | "quota";
  lease?: { id: string; until: number };
};
export function newSyncState(accountId: string): SyncState {
  return {
    version: 1,
    accountId,
    enabled: false,
    initialized: false,
    once: false,
    cursor: 0,
    baseline: {},
    seen: {},
    outbox: [],
    conflicts: [],
    needsReview: false,
    lastSyncAt: null,
  };
}
export function mergePreviewConflicts(
  state: SyncState,
  response: SyncResponse,
  items: SyncItem[],
) {
  const local = new Map(items.map((x) => [itemKey(x), x])),
    rows = new Map(response.records.map((x) => [x.key, x]));
  const conflicts: SyncConflict[] = [];
  for (const key of new Set([...rows.keys(), ...local.keys()])) {
    const own = local.get(key) ?? null,
      remote = rows.get(key)?.item ?? null;
    if (sameSyncContent(own, remote)) continue;
    if (
      (own && (rows.has(key) || state.initialized || response.floor > 0)) ||
      (state.initialized && !own && remote)
    )
      conflicts.push({
        key,
        local: own,
        remote: rows.get(key) ?? { key, version: 0, item: null },
      });
  }
  return conflicts;
}
export function mergeConflictCount(
  state: SyncState,
  response: SyncResponse,
  items: SyncItem[],
) {
  return mergePreviewConflicts(state, response, items).length;
}
/** Called only after the user confirms the merge preview. */
export function initializeMerge(
  state: SyncState,
  response: SyncResponse,
  items: SyncItem[],
  uuid: () => string,
) {
  if (response.accountId !== state.accountId)
    throw new Error("account_changed");
  const live = new Map(items.map((x) => [itemKey(x), x]));
  state.conflicts = mergePreviewConflicts(state, response, items);
  const conflicts = new Set(state.conflicts.map((conflict) => conflict.key));
  state.baseline = Object.fromEntries(
    response.records.map((row) => [row.key, row]),
  );
  state.seen = Object.fromEntries(
    response.records.map((row) => [row.key, row.item]),
  );
  state.outbox = [];
  for (const row of response.records)
    if (!conflicts.has(row.key) && row.item && !live.has(row.key))
      live.set(row.key, row.item);
  state.initialized = true;
  state.enabled = true;
  state.needsReview = false;
  state.cursor = response.cursor;
  const merged = [...live.values()];
  captureChanges(state, merged, uuid);
  return merged;
}
/** Retire old clock-only conflicts only if the current workspace still agrees with the cloud. */
export function reconcileSyllabusConflicts(
  state: SyncState,
  live: Map<string, SyncItem>,
) {
  state.conflicts = state.conflicts.filter((conflict) => {
    const own = live.get(conflict.key);
    if (own?.kind !== "syllabus") return true;
    const baseline = state.baseline[conflict.key];
    const remote =
      baseline && baseline.version > conflict.remote.version
        ? baseline
        : conflict.remote;
    if (!sameSyncContent(own, remote.item)) return true;
    state.baseline[conflict.key] = remote;
    state.seen[conflict.key] = own;
    return false;
  });
}
export function captureChanges(
  state: SyncState,
  items: SyncItem[],
  uuid: () => string,
) {
  const live = new Map(items.map((x) => [itemKey(x), x]));
  if (state.needsReview) return;
  reconcileSyllabusConflicts(state, live);
  // Older clients queued checks. Discard one only when its original base is known.
  state.outbox = state.outbox.filter((op) => {
    const base = state.baseline[op.key];
    return (
      op.item?.kind !== "syllabus" ||
      base?.version !== op.base ||
      !sameSyncContent(op.item, base.item)
    );
  });
  const pending = new Set([
    ...state.outbox.map((x) => x.key),
    ...state.conflicts.map((x) => x.key),
  ]);
  for (const conflict of state.conflicts)
    conflict.local = live.get(conflict.key) ?? null;
  for (const key of new Set([...Object.keys(state.seen), ...live.keys()])) {
    if (pending.has(key)) continue;
    const item = live.get(key) ?? null;
    if (sameSyncContent(item, state.seen[key] ?? null)) continue;
    state.outbox.push({
      id: uuid(),
      key,
      base: state.baseline[key]?.version ?? 0,
      item,
    });
    state.seen[key] = item;
  }
}
export function acceptResponse(
  state: SyncState,
  response: SyncResponse,
  items: SyncItem[],
) {
  if (response.accountId !== state.accountId || response.cursor < state.cursor)
    throw new Error("Account or cursor changed");
  const live = new Map(items.map((x) => [itemKey(x), x]));
  if (response.reset) {
    state.needsReview = true;
    return items;
  }
  const pending = new Map(state.outbox.map((x) => [x.id, x])),
    dirty = new Set([
      ...state.outbox.map((x) => x.key),
      ...state.conflicts.map((x) => x.key),
    ]);
  const records = new Map(response.records.map((x) => [x.key, x]));
  for (const receipt of response.receipts) {
    const old = records.get(receipt.record.key);
    if (!old || old.version < receipt.record.version)
      records.set(receipt.record.key, receipt.record);
  }
  for (const receipt of response.receipts) {
    const op = pending.get(receipt.id);
    if (!op) throw new Error("Unknown operation receipt");
    state.outbox = state.outbox.filter((x) => x.id !== receipt.id);
    const local = live.get(op.key) ?? null;
    const base = state.baseline[op.key];
    const received = records.get(op.key)!;
    const remote = base && base.version > received.version ? base : received;
    records.set(op.key, remote);
    if (op.item?.kind === "syllabus" || base?.item?.kind === "syllabus") {
      // Compare both sides with a known common ancestor, including edits made in flight.
      // An applied receipt is an acknowledgement of exactly that operation, even on replay.
      const ancestor =
        receipt.status === "applied"
          ? receipt.record
          : base?.version === op.base
            ? base
            : undefined;
      if (ancestor || sameSyncContent(local, remote.item)) {
        state.seen[op.key] = ancestor ? ancestor.item : local;
        dirty.delete(op.key);
        continue;
      }
    }
    if (receipt.status === "conflict") {
      state.conflicts = state.conflicts.filter((x) => x.key !== op.key);
      state.conflicts.push({ key: op.key, local, remote });
    } else if (sameSyncContent(local, op.item)) dirty.delete(op.key);
    // A local edit made during the request remains different from 'seen' and is queued next time.
  }
  for (const row of records.values()) {
    if ((state.baseline[row.key]?.version ?? 0) > row.version) continue;
    state.baseline[row.key] = row;
    const conflict = state.conflicts.find((x) => x.key === row.key);
    if (conflict) conflict.remote = row;
    if (dirty.has(row.key)) continue;
    const local = live.get(row.key) ?? null;
    const seen = state.seen[row.key] ?? null;
    if (sameSyncContent(local, row.item)) {
      state.seen[row.key] = local;
      continue;
    }
    if (!sameSyncContent(local, seen)) {
      if (row.key.startsWith("syllabus:") && sameSyncContent(seen, row.item))
        continue;
      state.conflicts.push({ key: row.key, local, remote: row });
      continue;
    }
    if (row.item) live.set(row.key, row.item);
    else live.delete(row.key);
    state.seen[row.key] = row.item;
  }
  state.cursor = response.cursor;
  state.lastSyncAt = new Date().toISOString();
  return [...live.values()];
}
export function resolveConflict(
  state: SyncState,
  key: string,
  choice: "local" | "cloud" | "both",
  items: SyncItem[],
  uuid: () => string = () => browserUuid(),
) {
  const conflict = state.conflicts.find((x) => x.key === key);
  if (!conflict) throw new Error("Conflict was already resolved");
  const live = new Map(items.map((x) => [itemKey(x), x]));
  state.baseline[key] = conflict.remote;
  state.seen[key] = conflict.remote.item;
  if (choice === "both") {
    if (conflict.local?.kind !== "collection")
      throw new Error("copy_not_supported");
    const copy = structuredClone(conflict.local);
    copy.payload.id = uuid();
    copy.payload.name = copy.payload.name.slice(0, 53) + " (copy)";
    const copyKey = itemKey(copy);
    if (live.has(copyKey) || state.baseline[copyKey])
      throw new Error("copy_identity_exists");
    live.set(copyKey, copy);
  }
  if (choice === "cloud" || choice === "both") {
    if (conflict.remote.item) live.set(key, conflict.remote.item);
    else live.delete(key);
  }
  state.conflicts = state.conflicts.filter((x) => x.key !== key);
  return [...live.values()];
}
