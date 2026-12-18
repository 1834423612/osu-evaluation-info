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

test("private course lists share bounded word and subject repair without changing course numbers", async () => {
  const { createLocalTextIndex, createLocalTextMatcher } =
    await import("../../src/lib/search/local-text.ts");
  const rows = [
    "PSYCH 1100",
    "PSYCH 1100H",
    "PSYCH 1110",
    "Software Engineering",
    "Riverstone",
    "心理学",
  ];
  const index = createLocalTextIndex(rows, (value) => [value]);
  for (const [input, expected] of [
    ["psyhc1100", [rows[0]]],
    ["psychology 1100", [rows[0]]],
    ["1100 Psychology", [rows[0]]],
    ["PSYCH 1110", [rows[2]]],
    ["pscyh 1100H", [rows[1]]],
    ["softwareengineering", [rows[3]]],
    ["softwrae engin", [rows[3]]],
    ["sof tware", [rows[3]]],
    ["Riverstnoe", [rows[4]]],
    ["心理", [rows[5]]],
    ["PSYCH 1111", []],
  ]) {
    assert.deepEqual(index.search(input), expected, input);
    assert.deepEqual(
      rows.filter(createLocalTextMatcher(input)),
      expected,
      input,
    );
  }
});

test("an exact local subject is never replaced by a longer prefix or an existing similar subject", async () => {
  const { createLocalTextIndex } =
    await import("../../src/lib/search/local-text.ts");
  const items = ["ART 1100", "ARTEDUC 1100", "BIOLOGY 1101", "UROLOGY 1100"];
  const index = createLocalTextIndex(items, (item) => [item]);
  assert.deepEqual(index.filter("ART 1100"), ["ART 1100"]);
  assert.deepEqual(index.search("BIOLOGY1100"), []);
});

test("local course prefix queries remain usable while entering the number", async () => {
  const { createLocalTextIndex } =
    await import("../../src/lib/search/local-text.ts");
  const rows = ["CSE 2221", "CSE 2222", "CSE 2231"];
  const index = createLocalTextIndex(rows, (item) => [item]);
  for (const query of ["cse 222", "cse222", "cse 22", "cse22"])
    assert.deepEqual(
      index.filter(query),
      query.endsWith("222") ? rows.slice(0, 2) : rows,
      query,
    );
});

test("local text preserves short labels and never treats valid absent subjects or punctuation as broad matches", async () => {
  const { createLocalTextIndex, createLocalTextMatcher } =
    await import("../../src/lib/search/local-text.ts");
  const rows = ["Folder 1", "Folder 2", "AIRSCI 3101"];
  const index = createLocalTextIndex(rows, (item) => [item]);
  for (const [q, expected] of [
    ["ANIMSCI 3101", []],
    ["!", []],
    [" ", rows],
    ["Folder 1", ["Folder 1"]],
  ]) {
    assert.deepEqual(index.filter(q), expected, q);
    assert.deepEqual(rows.filter(createLocalTextMatcher(q)), expected, q);
  }
});
