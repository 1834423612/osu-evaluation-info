import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { canReadCommunityTarget } from "../../src/lib/community/resolve-target.ts";
import { PGlite } from "@electric-sql/pglite";
import {
  listContentSchema,
  mutationSchema,
} from "../../src/lib/lists/model.ts";
import { listHistory } from "../../src/lib/lists/history.ts";
import { mergeContent } from "../../src/lib/lists/merge.ts";
import {
  mutateList,
  readList,
  browseLists,
} from "../../src/lib/lists/store.ts";
import { domainSQL } from "../../src/lib/user-data/namespace.ts";

const item = {
  id: randomUUID(),
  subject: "CSE",
  catalogNumber: "2221",
  title: "Software I",
  campus: "COL",
  term: "1268",
  classNumber: "",
  note: "Read the book",
  score: 4,
};
const content = {
  title: "First year",
  description: "**Start here**",
  major: "CSE",
  career: "Undergraduate",
  year: "1",
  term: "Autumn",
  session: "",
  cover: {
    kind: "icon",
    icon: "lucide:folder",
    background: "#123456",
    color: "#ffffff",
  },
  groups: [{ id: randomUUID(), title: "Core", items: [item] }],
};
test("list topics are optional for old snapshots, normalized, bounded and merged explicitly", () => {
  assert.ok(listContentSchema.safeParse(content).success);
  const tagged = { ...content, tags: ["  GE  ", "项目课"] };
  assert.deepEqual(listContentSchema.parse(tagged).tags, ["GE", "项目课"]);
  for (const tags of [
    [""],
    ["x".repeat(25)],
    ["a", "Ａ"],
    ["tag", "Tag"],
    ["two\nlines"],
    Array.from({ length: 9 }, (_, i) => String(i)),
  ])
    assert.equal(
      listContentSchema.safeParse({ ...content, tags }).success,
      false,
    );
  const other = { ...content, tags: ["labs"] };
  assert.ok(
    mergeContent(content, tagged, other).changes.some(
      (row) => row.key === "tags" && row.conflict,
    ),
  );
  assert.deepEqual(
    mergeContent(content, tagged, other, { tags: "theirs" }).content.tags,
    other.tags,
  );
});
test("validate cover protocols, author privacy, unique references and score bounds", () => {
  assert.deepEqual(listContentSchema.parse(content), content);
  for (const url of [
    "javascript:alert(1)",
    "https://a:b@example.org/1",
    "data:image/svg+xml,foo",
    "https://127.0.0.1/image",
    "https://localhost/1",
  ])
    assert.equal(
      listContentSchema.safeParse({ ...content, cover: { kind: "url", url } })
        .success,
      false,
    );
  for (const items of [
    [item, item],
    [{ ...item, score: 6 }],
    [{ ...item, note: "\u0000" }],
  ])
    assert.equal(
      listContentSchema.safeParse({
        ...content,
        groups: [{ ...content.groups[0], items }],
      }).success,
      false,
    );
  assert.equal(
    mutationSchema.safeParse({
      action: "create",
      content,
      visibility: "private",
      author: "",
      owner: "spoof",
    }).success,
    false,
  );
});
test("combine nonoverlapping edits and require a choice for a note edited on both sides", () => {
  const a = structuredClone(content),
    b = structuredClone(content);
  a.groups[0].items[0].note = "A";
  b.groups[0].items[0].note = "B";
  a.major = "Math";
  b.title = "Second";
  b.groups[0].items.push({ ...item, id: randomUUID() });
  const { changes } = mergeContent(content, a, b);
  assert.equal(changes.filter((c) => c.conflict).length, 1);
  const key = changes.find((c) => c.conflict).key;
  assert.throws(() => mergeContent(content, a, b, {}), /conflict/);
  const merged = mergeContent(content, a, b, { [key]: "ours" }).content;
  assert.equal(merged.groups[0].items[0].note, "A");
  assert.equal(merged.groups[0].items.length, 2);
  assert.equal(merged.title, "Second");
  assert.equal(merged.major, "Math");
  b.groups = [];
  assert.ok(mergeContent(content, a, b).changes.some((c) => c.conflict));
});
test("real migration, private forks, stale reviews, follow/withdraw and shared data lifetime", async (t) => {
  const { db, act: doAs } = await listDb(t);
  const get = (user, id) => readList(db, user, id);
  const browse = (user, scope) =>
    browseLists(db, user, { scope, q: "", offset: 0 });
  const count = async (table) =>
    Number(
      (await db.query("SELECT count(*) n FROM course_list_test." + table))
        .rows[0].n,
    );
  const alice = "account-secret-A",
    bob = "account-secret-B",
    carol = "account-secret-C";
  const { id } = await doAs(alice, {
    action: "create",
    content: { ...content, tags: ["Project studio"] },
    visibility: "public",
    author: "A",
  });
  const tagged = await browseLists(db, null, {
    scope: "public",
    q: "project studio",
    offset: 0,
  });
  assert.deepEqual(tagged.lists[0].tags, ["Project studio"]);
  const find = (kind) =>
    browseLists(db, null, { scope: "public", q: "CSE 2221", kind, offset: 0 });
  assert.equal((await find("semester")).lists[0].id, id);
  assert.equal((await find("recommendation")).lists.length, 0);
  for (const q of [
    "CSE2221",
    "2221 CSE",
    "compter science 2221",
    "sofwtare",
    "proejct studio",
  ]) {
    const related = await browseLists(db, null, {
      scope: "public",
      q,
      kind: "semester",
      offset: 0,
    });
    assert.deepEqual(
      related.lists.map((list) => list.id),
      [id],
      q,
    );
    assert.deepEqual(
      (
        await browseLists(db, null, {
          scope: "public",
          q,
          kind: "recommendation",
          offset: 0,
        })
      ).lists,
      [],
    );
  }
  const byTerm = (term) =>
    browseLists(db, null, {
      scope: "public",
      offset: 0,
      q: "",
      kind: "semester",
      term,
    });
  assert.equal((await byTerm("1268")).lists.length, 0);
  const visible = (kind, id) => canReadCommunityTarget({ kind, id }, null, db);
  assert.equal(await visible("list", id), true);
  assert.equal(await visible("list-item", id + ":" + item.id), true);
  assert.equal(await visible("list-item", id + ":" + randomUUID()), false);
  await assert.rejects(
    db.transaction((tx) =>
      mutateList(
        tx,
        alice,
        {
          action: "edit",
          id,
          version: 1,
          content,
          visibility: "public",
          author: "",
        },
        async () => {
          throw Error("blocked");
        },
      ),
    ),
    /blocked/,
  );
  assert.deepEqual((await get(null, id)).content, {
    ...content,
    tags: ["Project studio"],
  });
  assert.equal(JSON.stringify(await get(null, id)).includes(alice), false);
  assert.equal(
    (await doAs(carol, { action: "follow", id, follow: false })).unchanged,
    true,
  );
  assert.equal(
    (await doAs(carol, { action: "follow", id, follow: true })).unchanged,
    undefined,
  );
  assert.equal(
    (await doAs(carol, { action: "follow", id, follow: true })).unchanged,
    true,
  );
  assert.equal((await get(null, id)).followers, 1);
  const { id: fork } = await doAs(bob, { action: "fork", id, version: 1 });
  assert.equal(await count("list_snapshot"), 1);
  assert.equal((await get(alice, id)).children.length, 0);
  await assert.rejects(get(alice, fork), /not_found/);
  await assert.rejects(
    doAs(alice, { action: "follow", follow: false, id: fork }),
    /not_found/,
  );
  assert.equal(await visible("list", fork), false);
  assert.equal(await visible("list-item", fork + ":" + item.id), false);
  await assert.rejects(
    doAs(alice, { action: "preview", id, sourceId: fork }),
    /not_found/,
  );
  const edit = (user, id, version, title, visibility = "public") =>
    doAs(user, {
      action: "edit",
      id,
      version,
      visibility,
      content: { ...content, title },
      author: "",
    });
  await edit(alice, id, 1, "A2");
  await assert.rejects(edit(alice, id, 1, "A3"), /conflict/);
  assert.equal((await browse(carol, "following")).lists[0].title, "A2");
  assert.equal((await get(bob, fork)).hasUpdates, true);
  await edit(bob, fork, 1, "B2");
  assert.equal(await count("list_blob"), 2);
  await doAs(bob, { action: "propose", id: fork, version: 2 });
  assert.equal((await get(alice, id)).proposals.length, 1);
  const preview = await doAs(alice, { action: "preview", id, sourceId: fork });
  const merge = {
    action: "merge",
    id,
    sourceId: fork,
    version: preview.version,
    sourceVersion: preview.sourceVersion,
    choices: {},
  };
  await assert.rejects(doAs(alice, merge), /conflict/);
  merge.choices[preview.changes[0].key] = "theirs";
  await doAs(alice, merge);
  assert.equal((await get(null, id)).title, "B2");
  assert.equal((await get(alice, id)).proposals.length, 0);
  await edit(bob, fork, (await get(bob, fork)).version, "B3", "private");
  assert.equal(await visible("list", fork), false);
  assert.deepEqual((await get(alice, id)).children, []);
  await assert.rejects(doAs(alice, merge), /not_found/);
  await doAs(alice, {
    action: "delete",
    id,
    version: 3,
    confirmKind: "original",
  });
  for (const who of [alice, carol, null]) {
    await assert.rejects(
      listHistory(db, who, { id, history: "1" }),
      /not_found/,
    );
    await assert.rejects(
      listHistory(db, who, { id, history: "1", revision: 2 }),
      /not_found/,
    );
  }
  await assert.rejects(get(null, id), /not_found/);
  assert.equal((await get(carol, id)).archived, true);
  assert.equal(await visible("list", id), false);
  assert.equal(await visible("list-item", id + ":" + item.id), false);
  await doAs(carol, { action: "follow", id, follow: false });
  await assert.rejects(get(carol, id), /not_found/);
  assert.equal((await get(bob, fork)).title, "B3");
  await doAs(bob, {
    action: "delete",
    id: fork,
    confirmKind: "fork",
    version: (await get(bob, fork)).version,
  });
  assert.equal(await count("course_list"), 2);
  assert.equal(await count("list_trash"), 2);
  assert.deepEqual(
    (await browse(alice, "trash")).lists.map((x) => x.id),
    [id],
  );
  assert.deepEqual(
    (await browse(bob, "trash")).lists.map((x) => x.id),
    [fork],
  );
  const root = (
    await doAs(alice, {
      action: "create",
      content,
      visibility: "public",
      author: "Alice",
    })
  ).id;
  const branch = (await doAs(bob, { action: "fork", id: root, version: 1 })).id;
  await edit(bob, branch, 1, content.title);
  const publicRoot = () => get(null, root);
  assert.equal((await publicRoot()).children.length, 0);
  assert.deepEqual(
    (await browse(null, "public")).lists.map((x) => x.id),
    [root],
  );
  await assert.rejects(
    doAs(bob, { action: "propose", id: branch, version: 2 }),
    /no_changes/,
  );
  await edit(bob, branch, 2, "Independent");
  assert.equal((await publicRoot()).children[0].id, branch);
  const outbound = {
    action: "preview",
    outgoing: true,
    id: branch,
    sourceId: root,
  };
  await assert.rejects(doAs(carol, outbound), /not_found/);
  assert.equal((await doAs(bob, outbound)).changes[0].theirs, "Independent");
  await doAs(bob, {
    action: "propose",
    id: branch,
    version: 3,
    message: "Please review",
  });
  assert.equal((await publicRoot()).children.length, 0);
  assert.equal((await get(alice, root)).proposals[0].message, "Please review");
  assert.doesNotMatch(JSON.stringify(await publicRoot()), /Please review/);
  const proposal = {
    action: "decline",
    id: root,
    sourceId: branch,
    sourceVersion: 4,
  };
  await assert.rejects(doAs(carol, proposal), /not_found/);
  await doAs(alice, proposal);
  assert.equal((await get(bob, branch)).version, 5);
  await doAs(bob, { action: "propose", id: branch, version: 5 });
  await assert.rejects(doAs(alice, proposal), /conflict/);
  await doAs(alice, {
    action: "merge",
    id: root,
    sourceId: branch,
    version: 1,
    sourceVersion: 6,
    choices: {},
  });
  assert.deepEqual((await publicRoot()).children, []);
  assert.equal((await get(bob, branch)).hasChanges, false);
  await doAs(alice, { action: "restore", id: root, version: 2, revision: 1 });
  assert.equal((await publicRoot()).title, content.title);
  assert.equal((await publicRoot()).version, 3);
  const rootHistory = (revision, before) =>
    listHistory(db, alice, { id: root, history: "1", revision, before });
  assert.deepEqual(
    (await rootHistory()).revisions.map((r) => r.kind),
    ["restore", "merge", "create"],
  );
  assert.deepEqual(
    (await rootHistory(undefined, 3)).revisions.map((r) => r.version),
    [2, 1],
  );
  assert.equal((await rootHistory(2)).changes[0].theirs, "Independent");
  const older = await listHistory(db, alice, {
    id: root,
    history: "1",
    revision: 1,
    against: 2,
  });
  assert.equal(older.changes[0].ours, "Independent");
  assert.equal(older.changes[0].theirs, content.title);
  assert.equal(older.version, 3);
  await assert.rejects(
    listHistory(db, bob, { id: root, history: "1", revision: 1, against: 2 }),
    /not_found/,
  );
  await assert.rejects(
    db.transaction((tx) =>
      mutateList(
        tx,
        alice,
        { action: "restore", id: root, version: 3, revision: 2 },
        async () => {
          throw Error("institution_required");
        },
      ),
    ),
    /institution_required/,
  );
  await db.query(
    "UPDATE course_list_test.list_revision SET created_at=now()-interval '31 days' WHERE list_id=$1 AND version=2",
    [root],
  );
  assert.deepEqual(
    (await rootHistory()).revisions.map((r) => r.version),
    [3, 1],
  );
  await assert.rejects(rootHistory(2), /not_found/);
  await assert.rejects(
    listHistory(db, alice, { id: root, history: "1", revision: 1, against: 2 }),
    /not_found/,
  );
  await assert.rejects(
    doAs(alice, { action: "restore", id: root, version: 3, revision: 2 }),
    /not_found/,
  );
  await assert.rejects(
    doAs(alice, { action: "restore", id: root, version: 2, revision: 1 }),
    /conflict/,
  );
  await assert.rejects(
    doAs(bob, { action: "restore", id: root, version: 3, revision: 1 }),
    /not_found/,
  );
  await edit(bob, branch, 7, "Fresh fork");
  assert.equal((await publicRoot()).children[0].id, branch);
  await doAs(bob, {
    action: "edit",
    id: branch,
    version: 8,
    content: { ...content, title: "Fresh fork" },
    visibility: "public",
    author: "Bob",
    forkMode: "contribution",
  });
  assert.deepEqual((await publicRoot()).children, []);
  await doAs(carol, { action: "follow", id: branch, follow: true });
  await doAs(alice, {
    action: "delete",
    id: root,
    version: 3,
    confirmKind: "original",
  });
  assert.deepEqual((await browse(null, "public")).lists, []);
  assert.equal((await get(null, branch)).title, "Fresh fork");
  await assert.rejects(
    doAs(carol, { action: "detach", id: branch, version: 9 }),
    /not_found/,
  );
  await doAs(bob, { action: "detach", id: branch, version: 9 });
  await assert.rejects(get(carol, branch), /not_found/);
  assert.equal((await get(bob, branch)).visibility, "private");
  assert.equal((await get(bob, branch)).author, "Bob");
  assert.equal((await get(bob, branch)).parent, null);
  await edit(bob, branch, 10, "My own list");
  await doAs(bob, {
    action: "edit",
    id: branch,
    version: 11,
    author: "Bob",
    visibility: "public",
    content: { ...content, term: "2026 秋季" },
  });
  assert.equal((await byTerm("1268")).lists[0].id, branch);
  assert.equal((await byTerm("1272")).lists.length, 0);
  assert.equal((await browse(null, "public")).lists[0].id, branch);
  await doAs(bob, {
    action: "edit",
    id: branch,
    version: 12,
    author: "Bob",
    visibility: "public",
    content: { ...content, term: "2026秋" },
  });
  const compact = await browseLists(db, null, {
    scope: "public",
    q: "cse2221",
    offset: 0,
  });
  assert.equal(compact.lists[0]?.id, branch);
  assert.equal((await byTerm("1268")).lists[0]?.id, branch);
});

test("conflicting moves keep a course exactly once and show the original annotation", () => {
  const base = structuredClone(content);
  base.groups.push(
    { id: randomUUID(), title: "A", items: [] },
    { id: randomUUID(), title: "B", items: [] },
  );
  const ours = structuredClone(base),
    theirs = structuredClone(base);
  ours.groups[1].items.push(ours.groups[0].items.pop());
  theirs.groups[2].items.push(theirs.groups[0].items.pop());
  const preview = mergeContent(base, ours, theirs);
  const conflict = preview.changes.find((c) => c.conflict);
  assert.ok(conflict);
  assert.ok(!conflict.base.includes(item.id));
  assert.deepEqual(
    mergeContent(base, ours, theirs, { [conflict.key]: "ours" }).content,
    ours,
  );
  assert.deepEqual(
    mergeContent(base, ours, theirs, { [conflict.key]: "theirs" }).content,
    theirs,
  );
  const a = structuredClone(content),
    b = structuredClone(content);
  a.groups[0].items[0].note = "Mine";
  b.groups[0].items[0].note = "New";
  assert.equal(mergeContent(content, a, b).changes[0].base, item.note);
});

test("keeping a deleted destination must not remove a course moved by a contributor", () => {
  const base = structuredClone(content);
  base.groups.push({ id: randomUUID(), title: "Electives", items: [] });
  const incoming = structuredClone(base);
  incoming.groups[1].items.push(incoming.groups[0].items.pop());
  const local = structuredClone(content);
  for (const [ours, theirs] of [
    [local, incoming],
    [incoming, local],
  ]) {
    const { changes } = mergeContent(base, ours, theirs);
    for (const side of ["ours", "theirs"]) {
      const picks = Object.fromEntries(
        changes.filter((c) => c.conflict).map((c) => [c.key, side]),
      );
      const result = mergeContent(base, ours, theirs, picks).content;
      assert.deepEqual(result, side === "ours" ? ours : theirs);
    }
  }
});

test("a single move is one decision while independent edits survive both choices", () => {
  const base = structuredClone(content);
  base.groups.push({ id: randomUUID(), title: "B", items: [] });
  const ours = structuredClone(base),
    theirs = structuredClone(base);
  ours.groups[0].title = "Local";
  theirs.groups[1].items.push(theirs.groups[0].items.pop());
  const { changes } = mergeContent(base, ours, theirs);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].conflict, false);
  assert.match(changes[0].ours, /Local/);
  assert.match(changes[0].theirs, /B/);
  assert.deepEqual(
    mergeContent(base, ours, theirs, { [changes[0].key]: "ours" }).content,
    ours,
  );
  const merged = mergeContent(base, ours, theirs, {}).content;
  assert.equal(merged.groups[0].title, "Local");
  assert.deepEqual(merged.groups[1].items, [item]);
  assert.deepEqual(merged.groups[0].items, []);
  assert.throws(
    () =>
      mergeContent(base, ours, theirs, {
        ["groups / " + base.groups[0].id + " / items / " + item.id]: "ours",
      }),
    /conflict/,
  );
});

test("group order choices compare just common groups and retain independent insertions", () => {
  const g = (title) => ({ id: randomUUID(), title, items: [] });
  const a = g("A"),
    b = g("B"),
    c = g("C"),
    extra = g("New");
  const base = { ...content, groups: [a, b, c] },
    ours = { ...content, groups: [c, a, extra, b] },
    theirs = { ...content, groups: [b, a, c] };
  const { changes } = mergeContent(base, ours, theirs);
  assert.deepEqual(changes, [
    {
      key: "groups / order",
      conflict: true,
      base: "A → B → C",
      ours: "C → A → B",
      theirs: "B → A → C",
    },
  ]);
  assert.throws(() => mergeContent(base, ours, theirs, {}), /conflict/);
  assert.deepEqual(
    mergeContent(base, ours, theirs, { "groups / order": "ours" }).content,
    ours,
  );
  assert.deepEqual(
    mergeContent(base, ours, theirs, { "groups / order": "theirs" }).content
      .groups,
    [b, a, extra, c],
  );
});

test("moving a course never discards a parallel note or an unrelated rename", () => {
  const base = structuredClone(content);
  base.groups.push({ id: randomUUID(), title: "Destination", items: [] });
  const ours = structuredClone(base),
    theirs = structuredClone(base);
  ours.groups[0].items[0].note = "Local annotation";
  ours.groups[1].title = "Edited destination";
  theirs.groups[1].items.push({ ...theirs.groups[0].items.pop(), score: 5 });
  for (const [a, b] of [
    [ours, theirs],
    [theirs, ours],
  ]) {
    const preview = mergeContent(base, a, b);
    assert.ok(!preview.changes.some((c) => c.conflict || c.key === "groups"));
    const merged = mergeContent(base, a, b, {}).content;
    assert.equal(merged.groups[1].title, "Edited destination");
    assert.deepEqual(merged.groups[1].items, [
      { ...item, note: "Local annotation", score: 5 },
    ]);
    assert.equal(merged.groups[0].items.length, 0);
  }
});
test("diverging move and note conflicts can be resolved separately without losing surrounding changes", () => {
  const base = structuredClone(content);
  base.groups.push(
    { id: randomUUID(), title: "Left", items: [] },
    { id: randomUUID(), title: "Right", items: [] },
  );
  for (const sameDestination of [true, false]) {
    const ours = structuredClone(base),
      theirs = structuredClone(base);
    ours.groups[1].items.push({ ...ours.groups[0].items.pop(), note: "Mine" });
    theirs.groups[sameDestination ? 1 : 2].items.push({
      ...theirs.groups[0].items.pop(),
      note: "Theirs",
    });
    ours.groups[0].title = "Mine changed";
    theirs.groups[2].title = "Incoming change";
    const preview = mergeContent(base, ours, theirs);
    const conflicts = preview.changes.filter((c) => c.conflict);
    assert.equal(conflicts.length, sameDestination ? 1 : 2);
    const note = conflicts.find((c) => c.key.endsWith(" / note"));
    assert.equal(note.base, item.note);
    const move = conflicts.find((c) => c.key.endsWith(" / move"));
    if (!sameDestination) {
      assert.match(move.base, /Core/);
      assert.doesNotMatch(move.base, /[0-9a-f]{8}-/);
    }
    const choices = Object.fromEntries(
      conflicts.map((c) => [c.key, c === note ? "ours" : "theirs"]),
    );
    const merged = mergeContent(base, ours, theirs, choices).content;
    assert.deepEqual(
      merged.groups.flatMap((g) => g.items),
      [{ ...item, note: "Mine" }],
    );
    assert.equal(merged.groups[sameDestination ? 1 : 2].items.length, 1);
    assert.deepEqual(
      merged.groups.map((g) => g.title),
      ["Mine changed", "Left", "Incoming change"],
    );
  }
});

async function listDb(t) {
  process.env.USER_DATA_SCHEMA = "course_list_test";
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(
    "CREATE SCHEMA course_list_test;" +
      domainSQL(readFileSync("db/migrations/20261211_lists.sql", "utf8")) +
      domainSQL(
        readFileSync("db/migrations/20261213_list_history.sql", "utf8"),
      ) +
      domainSQL(readFileSync("db/migrations/20261213_list_trash.sql", "utf8")),
  );
  const doAs = (user, input) =>
    db.transaction((tx) =>
      mutateList(tx, user, mutationSchema.parse(input), async () => {}),
    );
  return { db, act: doAs };
}
async function family(t) {
  const { db, act } = await listDb(t);
  const { id: root } = await act("owner", {
    action: "create",
    author: "Owner",
    visibility: "public",
    content,
  });
  return { db, act, root };
}
test("reader-facing changes ignore replaced IDs but retain real differences after a merge", async (t) => {
  const { db, act, root } = await family(t);
  const { id } = await act("reader", { action: "fork", id: root, version: 1 });
  const same = {
    ...content,
    groups: [
      {
        ...content.groups[0],
        id: randomUUID(),
        items: [{ ...item, id: randomUUID() }],
      },
    ],
  };
  const publish = (version, data) =>
    act("reader", {
      action: "edit",
      id,
      version,
      content: data,
      visibility: "public",
      author: "Another",
    });
  await publish(1, same);
  const visible = () => readList(db, null, root);
  assert.deepEqual((await visible()).children, []);
  assert.equal((await readList(db, "reader", id)).hasChanges, false);
  await assert.rejects(
    act("reader", { action: "propose", id, version: 2 }),
    /no_changes/,
  );
  const changed = structuredClone(same);
  changed.groups[0].items[0].score = 2;
  await publish(2, changed);
  assert.deepEqual(
    (await visible()).children.map((x) => x.id),
    [id],
  );
  assert.equal((await readList(db, "reader", id)).hasChanges, true);
  const original = structuredClone(content);
  original.groups[0].items[0].score = 2;
  await act("owner", {
    action: "edit",
    id: root,
    version: 1,
    content: original,
    visibility: "public",
    author: "Owner",
  });
  assert.deepEqual((await visible()).children, []);
  assert.equal((await readList(db, "reader", id)).hasChanges, false);
  await assert.rejects(
    act("reader", { action: "propose", id, version: 3 }),
    /no_changes/,
  );
});
test("a same-owner fork can be trashed, undone and recovered without changing the original", async (t) => {
  const { db, act, root } = await family(t);
  const mine = (scope, user = "owner") =>
    browseLists(db, user, { scope, q: "", offset: 0 });
  const { id } = await act("owner", {
    action: "fork",
    id: root,
    version: 1,
    author: "Owner",
  });
  assert.notEqual(root, id);
  const copy = await readList(db, "owner", id);
  const original = await readList(db, null, root);
  assert.equal(copy.title, original.title);
  assert.equal(copy.forkMode, "independent");
  const remove = { action: "delete", id, version: 1, confirmKind: "fork" };
  assert.equal(
    mutationSchema.safeParse({ action: "delete", id, version: 1 }).success,
    false,
  );
  await assert.rejects(act("owner", { ...remove, id: root }), /conflict/);
  await assert.rejects(act("stranger", remove), /not_found/);
  await act("owner", remove);
  await assert.rejects(act("owner", remove), /not_found/);
  assert.deepEqual(await readList(db, null, root), original);
  await assert.rejects(readList(db, "owner", id), /not_found/);
  assert.deepEqual(
    (await mine("mine")).lists.map((v) => v.id),
    [root],
  );
  const [gone] = (await mine("trash")).lists;
  assert.equal(gone.id, id);
  assert.equal(gone.trashed.kind, "fork");
  assert.equal(gone.trashed.visibility, "private");
  assert.equal(
    Date.parse(gone.trashed.expiresAt) - Date.parse(gone.trashed.deletedAt),
    30 * 86400000,
  );
  assert.deepEqual((await mine("trash", "stranger")).lists, []);
  await assert.rejects(mine("trash", null), /unauthorized/);
  const recover = { action: "recover", id, version: 1, visibility: "private" };
  await assert.rejects(act("stranger", recover), /not_found/);
  await assert.rejects(
    act("owner", { ...recover, visibility: "public" }),
    /conflict/,
  );
  await assert.rejects(act("owner", { ...recover, version: 2 }), /conflict/);
  await act("owner", recover);
  const back = await readList(db, "owner", id);
  assert.deepEqual(back.content, copy.content);
  assert.equal(back.parent.id, root);
  assert.equal(back.visibility, "private");
  assert.equal(back.version, 2);
  assert.equal(back.author, copy.author);
  assert.deepEqual((await mine("trash")).lists, []);
  await assert.rejects(act("owner", remove), /conflict/);
  await assert.rejects(act("owner", recover), /not_found/);
  await act("owner", { ...remove, version: 2 });
  await assert.rejects(act("owner", recover), /conflict/);
  await db.exec(
    "UPDATE course_list_test.list_trash SET deleted_at=now()-interval '31 days'",
  );
  await assert.rejects(act("owner", { ...recover, version: 2 }), /not_found/);
  assert.deepEqual((await mine("trash")).lists, []);
});

test("restoring a public source rechecks publishing access, preserves revisions and does not reopen proposals", async (t) => {
  const { db, act, root: id } = await family(t);
  await act("reader", { action: "follow", id, follow: true });
  const { id: fork } = await act("helper", { action: "fork", id, version: 1 });
  await act("helper", {
    action: "edit",
    id: fork,
    version: 1,
    content: { ...content, title: "Variant" },
    visibility: "public",
    author: "Helper",
  });
  await act("helper", { action: "propose", id: fork, version: 2 });
  await act("owner", {
    action: "delete",
    id,
    version: 1,
    confirmKind: "original",
  });
  assert.equal((await readList(db, "reader", id)).archived, true);
  await assert.rejects(readList(db, null, id), /not_found/);
  const recover = { action: "recover", id, version: 1, visibility: "public" };
  await assert.rejects(
    db.transaction((tx) =>
      mutateList(tx, "owner", recover, async () => {
        throw Error("restricted");
      }),
    ),
    /restricted/,
  );
  await assert.rejects(readList(db, null, id), /not_found/);
  await act("owner", recover);
  const original = await readList(db, "owner", id);
  assert.equal(original.author, "Owner");
  assert.equal(original.version, 2);
  assert.equal(original.proposals.length, 0);
  assert.equal((await readList(db, "reader", id)).following, true);
  assert.equal((await readList(db, null, id)).archived, false);
  assert.equal((await readList(db, "helper", fork)).parent.id, id);
  const log = await listHistory(db, "owner", { id, history: "1" });
  assert.deepEqual(
    log.revisions.map((r) => r.kind),
    ["restore", "create"],
  );
  await act("owner", {
    action: "delete",
    id,
    version: 2,
    confirmKind: "original",
  });
  await act("owner", { ...recover, version: 2, visibility: "private" });
  await assert.rejects(readList(db, "reader", id), /not_found/);
  assert.equal((await readList(db, "owner", id)).followers, 0);
  assert.equal((await readList(db, "helper", fork)).parent, null);
});
test("archive forks preserve their origin without sharing private parent details", async (t) => {
  const { db, act, root } = await family(t);
  await act("reader", { action: "follow", id: root, follow: true });
  await act("owner", {
    action: "delete",
    id: root,
    version: 1,
    confirmKind: "original",
  });
  const fork = { action: "fork", id: root, version: 1, author: "Reader" };
  await assert.rejects(act("stranger", fork), /not_found/);
  const { id } = await act("reader", fork);
  const copy = await readList(db, "reader", id);
  assert.equal(copy.forkMode, "independent");
  assert.equal(copy.parent, null);
  assert.equal(copy.author, "Reader");
  assert.equal(copy.visibility, "private");
  const log = await listHistory(db, "reader", { id, history: "1" });
  assert.equal(log.revisions[0].kind, "fork");
  assert.equal(log.revisions[0].sourceVersion, 1);
  await act("reader", { action: "follow", id: root, follow: false });
  await act("reader", {
    action: "edit",
    id,
    version: 1,
    visibility: "public",
    author: "Reader",
    content,
  });
  assert.equal((await readList(db, null, id)).parent, null);
  assert.deepEqual(
    (await browseLists(db, null, { scope: "public", offset: 0, q: "" })).lists,
    [],
  );
  await assert.rejects(
    act("reader", { action: "propose", id, version: 2 }),
    /not_found/,
  );
  await act("reader", { action: "detach", id, version: 2 });
  await assert.rejects(readList(db, null, id), /not_found/);
  assert.equal((await readList(db, "reader", id)).forkMode, undefined);
});

test("closing a parent records each withdrawn proposal and rejects stale child edits", async (t) => {
  const { db, act, root } = await family(t);
  const children = [];
  for (const user of ["reader", "another"]) {
    const { id } = await act(user, { action: "fork", id: root, version: 1 });
    await act(user, {
      action: "edit",
      id,
      version: 1,
      visibility: "public",
      author: user,
      content: { ...content, title: user },
    });
    await act(user, {
      action: "propose",
      id,
      version: 2,
      message: "review me",
    });
    children.push({ id, user });
  }
  await act("owner", {
    action: "edit",
    id: root,
    version: 1,
    visibility: "private",
    author: "Owner",
    content: { ...content, title: "private parent" },
  });
  for (const { id, user } of children) {
    const copy = await readList(db, user, id);
    assert.equal(copy.version, 4);
    assert.equal(copy.proposed, false);
    assert.equal(copy.parent, null);
    assert.doesNotMatch(JSON.stringify(copy), /private parent|review me/);
    await assert.rejects(
      act(user, {
        action: "edit",
        id,
        version: 3,
        visibility: "public",
        author: user,
        content,
      }),
      /conflict/,
    );
    const log = await listHistory(db, user, { id, history: "1" });
    assert.deepEqual(
      log.revisions.map((r) => r.kind),
      ["withdraw", "propose", "edit", "fork"],
    );
    assert.equal(log.revisions[0].message, null);
    assert.equal(log.revisions[0].sourceVersion, null);
    await assert.rejects(
      listHistory(db, "owner", { id, history: "1" }),
      /not_found/,
    );
    await assert.rejects(
      act(user, { action: "preview", id, sourceId: root }),
      /not_found/,
    );
  }
});

test("same destination with opposite placement requires an order decision and preserves notes", () => {
  const base = structuredClone(content);
  base.groups.push({
    id: randomUUID(),
    title: "More",
    items: [{ ...item, id: randomUUID(), catalogNumber: "2222" }],
  });
  const ours = structuredClone(base),
    theirs = structuredClone(base);
  ours.groups[1].items.push(ours.groups[0].items.pop());
  theirs.groups[1].items.unshift(theirs.groups[0].items.pop());
  ours.groups[1].items[1].note = "Keep me";
  const { changes } = mergeContent(base, ours, theirs);
  assert.equal(changes.length, 1);
  const [change] = changes;
  assert.equal(change.conflict, true);
  assert.equal(change.ours, "CSE 2222 → CSE 2221");
  assert.equal(change.theirs, "CSE 2221 → CSE 2222");
  assert.throws(() => mergeContent(base, ours, theirs, {}), /conflict/);
  for (const side of ["ours", "theirs"]) {
    const result = mergeContent(base, ours, theirs, {
      [change.key]: side,
    }).content;
    const items = result.groups[1].items;
    assert.deepEqual(
      items.map((x) => x.id),
      (side === "ours" ? ours : theirs).groups[1].items.map((x) => x.id),
    );
    assert.equal(items.find((x) => x.id === item.id).note, "Keep me");
  }
});

test("a second proposal only reviews new edits and never replays a rejected field", async (t) => {
  const { db, act, root } = await family(t);
  const { id } = await act("reader", { action: "fork", id: root, version: 1 });
  const first = { ...content, title: "Reader title", major: "Data" };
  await act("reader", {
    action: "edit",
    id,
    visibility: "public",
    version: 1,
    content: first,
    author: "Reader",
  });
  await act("reader", { action: "propose", id, version: 2, parentVersion: 1 });
  const merge = {
    action: "merge",
    id: root,
    sourceId: id,
    version: 1,
    sourceVersion: 3,
    choices: { title: "ours", major: "theirs" },
  };
  await act("owner", merge);
  const current = () => readList(db, "owner", root);
  assert.equal((await current()).title, content.title);
  assert.equal((await current()).major, "Data");
  assert.deepEqual((await current()).children, []);
  await assert.rejects(
    act("reader", { action: "propose", id, version: 4 }),
    /no_changes/,
  );
  await act("reader", {
    action: "edit",
    id,
    visibility: "public",
    version: 4,
    content: { ...first, description: "Second review" },
    author: "Reader",
  });
  assert.equal((await current()).children[0].id, id);
  await act("reader", { action: "propose", id, version: 5, parentVersion: 2 });
  assert.deepEqual((await current()).children, []);
  await assert.rejects(act("owner", merge), /conflict/);
  const review = await act("owner", {
    action: "preview",
    id: root,
    sourceId: id,
  });
  assert.deepEqual(
    review.changes.map((c) => c.key),
    ["description"],
  );
  await act("owner", {
    ...merge,
    version: 2,
    sourceVersion: 6,
    choices: { description: "theirs" },
  });
  assert.equal((await current()).title, content.title);
  assert.equal((await current()).content.description, "Second review");
  assert.equal((await current()).author, "Owner");
  assert.equal((await readList(db, "reader", id)).author, "Reader");
  assert.deepEqual((await current()).children, []);
  assert.deepEqual(
    (await listHistory(db, "reader", { id, history: "1" })).revisions.map(
      (r) => r.kind,
    ),
    ["accepted", "propose", "edit", "accepted", "propose", "edit", "fork"],
  );
});
