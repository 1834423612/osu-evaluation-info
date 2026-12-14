import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mergeContent } from "../../src/lib/lists/merge.ts";
import { listContentSchema } from "../../src/lib/lists/model.ts";
import { resolveChanges } from "../../src/lib/lists/editor.ts";

const entry = (extra = {}) => ({
  id: randomUUID(),
  subject: "CSE",
  catalogNumber: "2221",
  campus: "COL",
  term: "1268",
  title: "Software I",
  classNumber: "991",
  note: "",
  score: null,
  ...extra,
});
function copies(left = {}, right = {}, group = 0) {
  const base = {
    title: "Fall",
    description: "",
    major: "",
    career: "",
    year: "",
    session: "",
    term: "",
    cover: {
      kind: "icon",
      icon: "lucide:folder",
      background: "#123456",
      color: "#ffffff",
    },
    groups: ["Main", "Optional"].map((title) => ({
      id: randomUUID(),
      title,
      items: [],
    })),
  };
  const ours = structuredClone(base),
    theirs = structuredClone(base);
  ours.groups[0].items.push(entry(left));
  theirs.groups[group].items.push(entry(right));
  return [base, ours, theirs];
}
function apply(base, ours, theirs, picks = {}) {
  const { changes } = mergeContent(base, ours, theirs);
  const choices = resolveChanges(changes, picks);
  assert.ok(choices, "unresolved merge");
  return listContentSchema.parse(
    mergeContent(base, ours, theirs, choices).content,
  );
}
const items = (d) => d.groups.flatMap((g) => g.items);

test("two additions to the same group preserve the destination course discussion and independent annotations", () => {
  const [base, ours, theirs] = copies({ note: "Local" }, { score: 4 });
  for (const [a, b] of [
    [ours, theirs],
    [theirs, ours],
  ]) {
    const merged = apply(base, a, b);
    assert.deepEqual(items(merged), [
      { ...items(a)[0], note: "Local", score: 4 },
    ]);
  }
  const docs = copies();
  assert.deepEqual(mergeContent(...docs).changes, []);
  assert.deepEqual(apply(...docs), docs[1]);
});

test("parallel new notes and scores require independent choices, without a synthetic order conflict", () => {
  const docs = copies({ note: "Mine", score: 5 }, { note: "Theirs", score: 3 });
  const { changes } = mergeContent(...docs);
  assert.deepEqual(changes.map((c) => c.key.split(" / ").at(-1)).sort(), [
    "note",
    "score",
  ]);
  assert.ok(
    changes.every((c) => c.conflict && c.context.course === "CSE 2221"),
  );
  assert.throws(() => mergeContent(...docs, {}), /conflict/);
  const choices = Object.fromEntries(
    changes.map((c) => [c.key, c.key.endsWith(" / score") ? "theirs" : "ours"]),
  );
  assert.deepEqual(items(apply(...docs, choices)), [
    { ...items(docs[1])[0], score: 3 },
  ]);
});

test("a new baseline with the other UUID tracks later edits, moves, removals and reverse sync", () => {
  const [base, ours, theirs] = copies({ note: "Local" }, { score: 4 });
  const merged = apply(base, ours, theirs);
  const fork = structuredClone(theirs);
  items(fork)[0].score = 5;
  const second = apply(theirs, merged, fork);
  assert.deepEqual(items(second), [{ ...items(ours)[0], score: 5 }]);
  const synced = apply(fork, fork, second);
  assert.deepEqual(items(synced), [{ ...items(fork)[0], note: "Local" }]);
  const moved = structuredClone(second);
  moved.groups[1].items.push(moved.groups[0].items.pop());
  const edited = structuredClone(fork);
  items(edited)[0].score = 2;
  const next = apply(fork, moved, edited);
  assert.deepEqual(next.groups[1].items, [{ ...items(ours)[0], score: 2 }]);
  assert.equal(items(next).length, 1);
  const removal = structuredClone(fork);
  removal.groups[0].items = [];
  const review = mergeContent(fork, second, removal);
  assert.equal(review.changes.length, 1);
  assert.equal(review.changes[0].conflict, true);
  assert.deepEqual(
    items(apply(fork, second, removal, { [review.changes[0].key]: "theirs" })),
    [],
  );
});

test("distinct offerings, groups and ambiguous repeated rows stay independent", () => {
  for (const change of [
    { term: "1272" },
    { campus: "MNS" },
    { classNumber: "992" },
    { classNumber: "" },
    { subject: "STAT" },
    { catalogNumber: "2222" },
  ]) {
    assert.equal(items(apply(...copies({}, change))).length, 2);
  }
  assert.equal(items(apply(...copies({}, {}, 1))).length, 2);
  const [base, ours, theirs] = copies();
  ours.groups[0].items.push(entry({ note: "another" }));
  assert.equal(items(apply(base, ours, theirs)).length, 3);
});

test("concurrent placement in opposite positions requires a single order decision", () => {
  const docs = copies();
  const previous = entry({ catalogNumber: "1223" });
  docs[0].groups[0].items.push(previous);
  docs[1].groups[0].items.push(previous);
  docs[2].groups[0].items.unshift(previous);
  const { changes } = mergeContent(...docs);
  assert.equal(changes.length, 1);
  assert.match(changes[0].key, / \/ order$/);
  assert.equal(changes[0].conflict, true);
  for (const side of ["ours", "theirs"]) {
    const out = apply(...docs, { [changes[0].key]: side });
    assert.deepEqual(
      items(out).map((i) => i.catalogNumber),
      items(docs[side === "ours" ? 1 : 2]).map((i) => i.catalogNumber),
    );
  }
});
test("a later deletion cannot silently bypass a move after receiving IDs were retained", () => {
  const [base, ours, theirs] = copies({ note: "Mine" }, { score: 3 });
  const merged = apply(base, ours, theirs);
  merged.groups[1].items.push(merged.groups[0].items.pop());
  const removed = structuredClone(theirs);
  removed.groups[0].items = [];
  for (const [a, b] of [
    [merged, removed],
    [removed, merged],
  ]) {
    const { changes } = mergeContent(theirs, a, b);
    assert.equal(changes.length, 1);
    assert.equal(changes[0].conflict, true);
    for (const side of ["ours", "theirs"]) {
      const chosen = side === "ours" ? a : b;
      assert.deepEqual(
        items(apply(theirs, a, b, { [changes[0].key]: side })).map(
          (i) => i.note,
        ),
        items(chosen).map((i) => i.note),
      );
    }
  }
});

test("title disagreement is visible, and a preexisting copy in a different group never steals the new annotation", () => {
  const docs = copies({ title: "First" }, { title: "Second", note: "Useful" });
  const other = entry({ note: "Unrelated" });
  for (const doc of docs) doc.groups[1].items.push(other);
  const { changes } = mergeContent(...docs);
  const conflict = changes.filter((c) => c.conflict);
  assert.equal(conflict.length, 1);
  assert.match(conflict[0].key, / \/ course$/);
  const result = apply(...docs, { [conflict[0].key]: "ours" });
  assert.deepEqual(items(result), [
    { ...items(docs[1])[0], note: "Useful" },
    other,
  ]);
});
