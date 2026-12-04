import test from "node:test";
import assert from "node:assert/strict";
import { snapshot } from "./fixtures.mjs";
import * as comparison from "../../src/lib/sync/differences.ts";

test("same-titled favorites expose the exact nested fields that differ", () => {
  const local = structuredClone(snapshot.items[0]);
  const cloud = structuredClone(local);
  cloud.payload.sections[0].meetings[0].startTime = "10:00";
  assert.deepEqual(comparison.syncItemDifferences(local, cloud), [
    {
      path: ["sections", "#12345 (s1)", "meetings", "1", "startTime"],
      local: "09:00",
      cloud: "10:00",
    },
  ]);
});

test("collection member differences show exact additions and removals without repeating shared members", () => {
  const local = {
    kind: "collection",
    payload: {
      id: "one",
      name: "Same name",
      tags: [],
      members: ["course:shared", "course:device"],
    },
  };
  const cloud = structuredClone(local);
  cloud.payload.members = ["course:shared", "course:cloud"];
  assert.deepEqual(comparison.syncItemDifferences(local, cloud), [
    {
      path: ["members"],
      local: ["course:device"],
      cloud: ["course:cloud"],
      listDifference: true,
    },
  ]);
});

test("removals identify the saved state; syllabus review lists content changes without observation timestamps", () => {
  const item = snapshot.items[3];
  const removed = comparison.syncItemDifferences(null, item);
  assert.deepEqual(removed[0], { path: ["saved"], local: false, cloud: true });
  assert.deepEqual(
    removed.find((row) => row.path[0] === "entry"),
    { path: ["entry"], local: undefined, cloud: item.payload.entry },
  );
  const cloud = structuredClone(item);
  cloud.payload.checkedAt = "2026-11-28T12:00:00Z";
  cloud.payload.savedAt = "2026-11-28T11:00:00Z";
  assert.deepEqual(comparison.favoriteConflictDetails(item, cloud), {
    changes: [],
    timestamps: [
      {
        path: ["savedAt"],
        local: item.payload.savedAt,
        cloud: cloud.payload.savedAt,
      },
      {
        path: ["checkedAt"],
        local: item.payload.checkedAt,
        cloud: cloud.payload.checkedAt,
      },
    ],
  });
  cloud.payload.latest.modifiedAt = "2026-12-02T00:00:00Z";
  cloud.payload.entry.catalogNumber = "1200";
  cloud.payload.entry.classNumber = "29740";
  assert.deepEqual(comparison.favoriteConflictDetails(item, cloud).changes, [
    { path: ["entry", "catalogNumber"], local: "1151", cloud: "1200" },
    { path: ["entry", "classNumber"], local: "12345", cloud: "29740" },
    {
      path: ["latest", "modifiedAt"],
      local: null,
      cloud: "2026-12-02T00:00:00Z",
    },
  ]);
});

test("object property order has no field differences", () => {
  const local = snapshot.items[1];
  assert.deepEqual(
    comparison.syncItemDifferences(local, {
      payload: local.payload,
      kind: local.kind,
    }),
    [],
  );
});

test("inserting a saved section compares that section and leaves existing sections intact", () => {
  const local = structuredClone(snapshot.items[0]),
    cloud = structuredClone(local);
  const added = {
    ...cloud.payload.sections[0],
    id: "s2",
    classNumber: "24680",
  };
  cloud.payload.sections.unshift(added);
  assert.deepEqual(comparison.syncItemDifferences(local, cloud), [
    { path: ["sections", "#24680 (s2)"], local: undefined, cloud: added },
  ]);
});
