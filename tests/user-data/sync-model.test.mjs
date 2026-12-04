import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { snapshot } from "./fixtures.mjs";
import {
  newSyncState,
  initializeMerge,
  captureChanges,
  acceptResponse,
  resolveConflict,
  mergeConflictCount,
} from "../../src/lib/sync/model.ts";
test("fresh merges keep independent additions, while expired deletion history requires a choice before restoring a missing item", () => {
  const a = newSyncState("a"),
    local = snapshot.items[0],
    remote = snapshot.items[1];
  const response = {
    accountId: "a",
    cursor: 4,
    floor: 0,
    reset: false,
    records: [{ key: itemKey(remote), item: remote, version: 4 }],
    receipts: [],
  };
  assert.equal(initializeMerge(a, response, [local], randomUUID).length, 2);
  assert.equal(a.outbox.length, 1);
  assert.equal(a.conflicts.length, 0);
  const expired = newSyncState("a");
  assert.equal(
    initializeMerge(
      expired,
      { ...response, floor: 3, reset: true },
      [local],
      randomUUID,
    ).length,
    2,
  );
  assert.equal(expired.outbox.length, 0);
  assert.equal(expired.conflicts.length, 1);
  assert.equal(expired.conflicts[0].key, itemKey(local));
  assert.equal(expired.conflicts[0].remote.item, null);
  assert.equal(
    mergeConflictCount(
      newSyncState("a"),
      { ...response, floor: 3, reset: true },
      [local],
    ),
    1,
  );
  assert.equal(mergeConflictCount(newSyncState("a"), response, [local]), 0);
});
import { itemKey } from "../../src/lib/saved/exchange.ts";
import {
  setSavedScope,
  savedScope,
  scopedSavedKey,
  setAuthenticatedAccount,
  assertAuthenticatedAccount,
} from "../../src/lib/saved/scope.ts";
test("an account change invalidates in-flight workspace access before a new account can use it", () => {
  setAuthenticatedAccount("a");
  setSavedScope("a");
  assert.doesNotThrow(() => assertAuthenticatedAccount("a"));
  setAuthenticatedAccount("b");
  assert.equal(savedScope(), null);
  assert.throws(() => assertAuthenticatedAccount("a"));
  setAuthenticatedAccount(null);
});
const item = snapshot.items[0],
  key = itemKey(item);
function response(records = [], receipts = [], cursor = 1) {
  return { accountId: "a", floor: 0, reset: false, cursor, records, receipts };
}
test("local outbox preserves edits made while an earlier request was in flight", () => {
  const state = newSyncState("a");
  captureChanges(state, [item], randomUUID);
  const op = state.outbox[0];
  const changed = structuredClone(item);
  changed.payload.title = "Changed during request";
  const record = { key, version: 1, item };
  const result = acceptResponse(
    state,
    response([record], [{ id: op.id, status: "applied", record }]),
    [changed],
  );
  assert.equal(result[0].payload.title, changed.payload.title);
  assert.equal(state.outbox.length, 0);
  captureChanges(state, result, randomUUID);
  assert.equal(state.outbox.length, 1);
  assert.equal(state.outbox[0].base, 1);
  assert.equal(state.outbox[0].item.payload.title, changed.payload.title);
});
test("remote removals apply when clean; concurrent local edits require a choice", () => {
  const state = newSyncState("a");
  state.seen[key] = item;
  state.baseline[key] = { key, item, version: 1 };
  state.cursor = 1;
  assert.deepEqual(
    acceptResponse(state, response([{ key, version: 2, item: null }], [], 2), [
      item,
    ]),
    [],
  );
  state.seen[key] = item;
  state.baseline[key] = { key, item, version: 1 };
  state.cursor = 1;
  const changed = structuredClone(item);
  changed.payload.title = "Offline edit";
  captureChanges(state, [changed], randomUUID);
  const op = state.outbox[0],
    record = { key, item: null, version: 2 };
  assert.equal(
    acceptResponse(
      state,
      response([record], [{ id: op.id, status: "conflict", record }], 2),
      [changed],
    ).length,
    1,
  );
  assert.equal(state.conflicts.length, 1);
  assert.equal(state.outbox.length, 0);
  const kept = resolveConflict(state, key, "local", [changed]);
  captureChanges(state, kept, randomUUID);
  assert.equal(state.outbox[0].base, 2);
  state.conflicts = [{ key, local: changed, remote: record }];
  state.outbox = [];
  assert.deepEqual(resolveConflict(state, key, "cloud", [changed]), []);
});
test("a full reconciliation never silently applies or discards stale offline edits", () => {
  const state = newSyncState("a");
  captureChanges(state, [item], randomUUID);
  const before = structuredClone(state.outbox);
  assert.deepEqual(
    acceptResponse(state, { ...response([], [], 10), reset: true }, [item]),
    [item],
  );
  assert.equal(state.needsReview, true);
  assert.deepEqual(state.outbox, before);
  assert.equal(state.cursor, 0);
  assert.throws(() =>
    acceptResponse(state, { ...response(), accountId: "b" }, []),
  );
});
test("unobserved local edits survive a remote pull and require an explicit choice", () => {
  const state = newSyncState("a");
  state.seen[key] = item;
  const edit = structuredClone(item);
  edit.payload.title = "Local";
  const remote = structuredClone(item);
  remote.payload.title = "Remote";
  const next = acceptResponse(
    state,
    response([{ key, version: 7, item: remote }], [], 7),
    [edit],
  );
  assert.equal(next[0].payload.title, "Local");
  captureChanges(state, next, randomUUID);
  assert.equal(state.outbox.length, 0);
  assert.equal(state.conflicts[0].remote.version, 7);
});
test("account storage keys stay separate from guest data and other accounts", () => {
  const key = "course-atlas:saved-workspace:v1";
  setSavedScope("a");
  assert.equal(savedScope(), "a");
  assert.notEqual(scopedSavedKey(key), key);
  const a = scopedSavedKey(key);
  setSavedScope("b");
  assert.notEqual(a, scopedSavedKey(key));
  setSavedScope(null);
  assert.equal(scopedSavedKey(key), key);
  assert.throws(() => setSavedScope("../bad"));
});

const savedSyllabus = snapshot.items.find((item) => item.kind === "syllabus");
const syllabusKey = itemKey(savedSyllabus);
const laterCheck = {
  ...savedSyllabus,
  payload: { ...savedSyllabus.payload, checkedAt: "2026-12-04T01:00:00Z" },
};
const cloudSyllabus = { key: syllabusKey, version: 1, item: savedSyllabus };
function syllabusState() {
  const state = newSyncState("a");
  initializeMerge(
    state,
    response([cloudSyllabus]),
    [savedSyllabus],
    randomUUID,
  );
  return state;
}
test("checking the same syllabus on two devices keeps the local observation and never queues a write", () => {
  const state = newSyncState("a");
  assert.equal(
    mergeConflictCount(state, response([cloudSyllabus]), [laterCheck]),
    0,
  );
  assert.deepEqual(
    initializeMerge(state, response([cloudSyllabus]), [laterCheck], randomUUID),
    [laterCheck],
  );
  captureChanges(state, [laterCheck], randomUUID);
  assert.deepEqual(state.outbox, []);
  assert.deepEqual(
    acceptResponse(state, response([{ ...cloudSyllabus, version: 2 }], [], 2), [
      laterCheck,
    ]),
    [laterCheck],
  );
  const deleted = { key: syllabusKey, version: 3, item: null };
  assert.deepEqual(
    acceptResponse(state, response([deleted], [], 3), [laterCheck]),
    [],
  );
  assert.deepEqual(state.conflicts, []);
});
test("legacy check-only conflicts and queued checks clear against live content, preserving genuine changes", () => {
  for (const field of [
    "checkedAt",
    "savedAt",
    "acknowledged",
    "latest",
    "entry",
    "deleted",
  ]) {
    const state = syllabusState();
    state.conflicts = [
      { key: syllabusKey, local: laterCheck, remote: cloudSyllabus },
    ];
    const edited = structuredClone(laterCheck);
    if (field === "savedAt") edited.payload.savedAt = edited.payload.checkedAt;
    if (field === "acknowledged" || field === "latest")
      edited.payload[field].snapshotId = "different";
    if (field === "entry") edited.payload.entry.catalogNumber = "1200";
    captureChanges(state, field === "deleted" ? [] : [edited], randomUUID);
    assert.equal(state.conflicts.length, field === "checkedAt" ? 0 : 1, field);
    assert.deepEqual(state.outbox, []);
  }
  const state = syllabusState();
  state.outbox = [
    { id: randomUUID(), key: syllabusKey, base: 1, item: laterCheck },
  ];
  state.seen[syllabusKey] = laterCheck;
  const edited = structuredClone(laterCheck);
  edited.payload.acknowledged = edited.payload.latest;
  captureChanges(state, [edited], randomUUID);
  assert.deepEqual(
    state.outbox.map((op) => [op.base, op.item]),
    [[1, edited]],
  );
});
test("a stale legacy clock revision can be rebased without losing a concurrent local edit", () => {
  const state = syllabusState();
  const local = structuredClone(laterCheck);
  local.payload.acknowledged = local.payload.latest;
  captureChanges(state, [local], randomUUID);
  const op = state.outbox[0];
  const row = { ...cloudSyllabus, version: 2, item: laterCheck };
  const next = acceptResponse(
    state,
    response([row], [{ id: op.id, status: "conflict", record: row }], 2),
    [local],
  );
  assert.deepEqual(state.conflicts, []);
  captureChanges(state, next, randomUUID);
  assert.deepEqual(
    state.outbox.map((op) => [op.base, op.item]),
    [[2, local]],
  );
  assert.notEqual(state.outbox[0].id, op.id);
  const remote = structuredClone(savedSyllabus);
  remote.payload.latest.snapshotId = "newer";
  const divergent = { ...cloudSyllabus, version: 3, item: remote };
  acceptResponse(
    state,
    response(
      [divergent],
      [{ id: state.outbox[0].id, status: "conflict", record: divergent }],
      3,
    ),
    next,
  );
  assert.equal(state.conflicts.length, 1);
});

test("a replayed syllabus receipt cannot hide a newer cloud revision or an in-flight local acknowledgement", () => {
  const state = syllabusState();
  const published = structuredClone(savedSyllabus);
  published.payload.latest.snapshotId = "published";
  captureChanges(state, [published], randomUUID);
  const op = state.outbox[0];
  const accepted = { ...cloudSyllabus, item: published, version: 2 };
  const newer = structuredClone(published);
  newer.payload.latest.snapshotId = "subsequent";
  const cloud = { ...accepted, version: 3, item: newer };
  const local = structuredClone(published);
  local.payload.acknowledged = local.payload.latest;
  const next = acceptResponse(
    state,
    response([cloud], [{ id: op.id, status: "applied", record: accepted }], 3),
    [local],
  );
  assert.deepEqual(next, [local]);
  assert.deepEqual(state.conflicts, [
    { key: syllabusKey, local, remote: cloud },
  ]);
});
