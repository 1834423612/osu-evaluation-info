import assert from "node:assert/strict";
import test from "node:test";
import { createHash, randomUUID } from "node:crypto";
import {
  equivalentContent,
  snapshotKey,
} from "../../src/lib/lists/equivalence.ts";
import { listContentSchema } from "../../src/lib/lists/model.ts";
import { mergeContent } from "../../src/lib/lists/merge.ts";

function example() {
  const item = {
    id: randomUUID(),
    subject: "CSE",
    catalogNumber: "2221",
    title: "Software",
    term: "1268",
    classNumber: "191",
    campus: "COL",
    note: "Open lab",
    score: 4,
  };
  return listContentSchema.parse({
    title: "Fall",
    description: "Read this",
    major: "CSE",
    career: "Undergraduate",
    year: "1",
    term: "Autumn",
    session: "Full",
    cover: {
      kind: "icon",
      icon: "lucide:folder",
      background: "#aabbcc",
      color: "#112233",
    },
    groups: [
      {
        id: randomUUID(),
        title: "Core",
        items: [item, { ...item, id: randomUUID(), classNumber: "192" }],
      },
      { id: randomUUID(), title: "Optional", items: [] },
      {
        id: randomUUID(),
        title: "Core",
        items: [{ ...item, id: randomUUID(), note: "Other", score: null }],
      },
    ],
  });
}
function rekey(content) {
  const copy = structuredClone(content);
  for (const group of copy.groups) {
    group.id = randomUUID();
    for (const item of group.items) item.id = randomUUID();
  }
  return copy;
}
// Simulate the separate snapshot metadata, course and annotation blobs.
function compact(content) {
  const hash = (x) =>
    createHash("sha256").update(JSON.stringify(x)).digest("hex");
  const { groups, ...details } = content;
  const entries = groups.flatMap((g) =>
    g.items.map(({ id, note, score, ...course }, position) => ({
      id,
      position,
      entry: [g.id, hash(course), hash({ note, score })],
    })),
  );
  return snapshotKey(
    { ...details, groups: groups.map(({ id, title }) => ({ id, title })) },
    entries
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
      .map((e) => e.entry),
  );
}
function verify(a, b, equal) {
  assert.equal(equivalentContent(a, b), equal);
  assert.equal(compact(a) === compact(b), equal);
}

test("reader equivalence ignores UUIDs, empty legacy topics, color case and JSON property order", () => {
  const a = example(),
    b = rekey(a);
  b.tags = [];
  b.cover = {
    icon: a.cover.icon,
    background: "#AABBCC",
    color: a.cover.color,
    kind: "icon",
  };
  verify(a, b, true);
  verify(b, a, true);
  const old = structuredClone(b);
  equivalentContent(a, b);
  assert.deepEqual(b, old);
});

test("reader equivalence preserves all visible fields, multiplicity, ordering and empty groups", () => {
  const a = example();
  for (const key of [
    "title",
    "description",
    "major",
    "career",
    "year",
    "term",
    "session",
  ]) {
    const b = rekey(a);
    b[key] += "!";
    verify(a, b, false);
  }
  for (const key of [
    "subject",
    "catalogNumber",
    "title",
    "term",
    "campus",
    "classNumber",
    "note",
    "score",
  ]) {
    const b = rekey(a);
    const item = b.groups[0].items[0];
    item[key] = key === "score" ? null : item[key] + "!";
    verify(a, b, false);
  }
  for (const change of [
    (b) => b.groups.reverse(),
    (b) => b.groups[0].items.reverse(),
    (b) => (b.groups[1].title = "Changed"),
    (b) => b.groups.splice(1, 1),
    (b) => b.groups[2].items.unshift(b.groups[0].items.pop()),
    (b) =>
      b.groups[0].items.push({ ...b.groups[0].items[0], id: randomUUID() }),
    (b) => (b.cover.color = "#454545"),
    (b) => (b.cover.icon = "lucide:star"),
    (b) => (b.tags = ["GE"]),
  ]) {
    const b = rekey(a);
    change(b);
    verify(a, b, false);
  }
  verify({ ...a, tags: ["GE", "Lab"] }, { ...a, tags: ["Lab", "GE"] }, false);
  verify(
    { ...a, cover: { kind: "url", url: "https://example.com/a" } },
    { ...a, cover: { kind: "url", url: "https://example.com/A" } },
    false,
  );
});

test("a matched contribution retains two discussion IDs without appearing as a changed fork", () => {
  const original = example(),
    fork = structuredClone(original),
    base = structuredClone(original);
  base.groups[0].items = [];
  for (const item of fork.groups[0].items) item.id = randomUUID();
  fork.groups[0].items[0].note = "Contributor";
  original.groups[0].items[0].note = "";
  const result = mergeContent(base, original, fork, {}).content;
  assert.notEqual(result.groups[0].items[0].id, fork.groups[0].items[0].id);
  verify(result, fork, true);
  fork.groups[0].items[0].score = 5;
  verify(result, fork, false);
});
