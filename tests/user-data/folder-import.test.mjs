import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { mergeImportedFolders } from "../../src/lib/saved/collections.ts";
import { collectionsSchema } from "../../src/lib/saved/collection-schema.ts";

test("successive partial saves from a shared collection preserve earlier members and local edits", () => {
  const original = {
    id: randomUUID(),
    name: "Reading",
    tags: [],
    members: ["course:PSYCH_1100"],
  };
  const another = { ...original, id: randomUUID() };
  const local = {
    ...original,
    name: "My weekly reading",
    tags: ["Autumn"],
    members: [...original.members, "course:ENGLISH_1110"],
  };
  const partial = {
    ...original,
    members: ["course:PSYCH_1100", "course:COMPSTD_1100"],
  };
  const result = collectionsSchema.parse(
    mergeImportedFolders([another, local], [partial]),
  );
  assert.deepEqual(result, [
    another,
    { ...local, members: [...local.members, "course:COMPSTD_1100"] },
  ]);
  assert.deepEqual(mergeImportedFolders(result, [partial]), result);
  assert.equal(local.members.length, 2);
  assert.equal(partial.members.length, 2);
  assert.equal(mergeImportedFolders([another], [partial]).length, 2);
});
