import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";

test("local search normalizes once and matches reordered words, accents and compact course codes", async () => {
  assert.ok(
    existsSync("src/lib/search/local-text.ts"),
    "local text index exists",
  );
  const { createLocalTextIndex } =
    await import("../../src/lib/search/local-text.ts");
  let reads = 0;
  const records = [
    { title: "CSE 2221", context: "Software I · José Smith" },
    { title: "Other", context: "Software CSE 2231" },
    { title: "José Smith", context: "Mathematics" },
  ];
  const index = createLocalTextIndex(records, (item) => {
    reads++;
    return [item.title, item.context];
  });
  assert.deepEqual(index.search("smith JOSE"), [records[2], records[0]]);
  assert.deepEqual(index.search("ＣＳＥ２２２１"), [records[0]]);
  assert.deepEqual(index.search("software cse"), [records[0], records[1]]);
  assert.deepEqual(index.search("nonsense"), []);
  assert.equal(
    reads,
    records.length,
    "typing never re-extracts document fields",
  );
});
