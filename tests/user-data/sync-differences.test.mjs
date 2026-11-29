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
      path: ["sections", "1", "meetings", "1", "startTime"],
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

test("removal conflicts and metadata-only changes remain distinguishable", () => {
  const item = snapshot.items[3];
  assert.deepEqual(comparison.syncItemDifferences(null, item), [
    { path: ["saved"], local: false, cloud: true },
  ]);
  const cloud = structuredClone(item);
  cloud.payload.checkedAt = "2026-11-28T12:00:00Z";
  assert.deepEqual(comparison.syncItemDifferences(item, cloud), [
    {
      path: ["checkedAt"],
      local: "2026-11-14T12:00:00Z",
      cloud: "2026-11-28T12:00:00Z",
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
