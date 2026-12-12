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
  process.env.USER_DATA_SCHEMA = "course_list_test";
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(
    "CREATE SCHEMA course_list_test;" +
      domainSQL(readFileSync("db/migrations/20261211_lists.sql", "utf8")),
  );
  const doAs = (user, input) =>
    db.transaction((tx) =>
      mutateList(tx, user, mutationSchema.parse(input), async () => {}),
    );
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
  await doAs(carol, { action: "follow", id, follow: true });
  await doAs(carol, { action: "follow", id, follow: true });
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
  await doAs(alice, { action: "delete", id, version: 3 });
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
    version: (await get(bob, fork)).version,
  });
  assert.equal(await count("course_list"), 0);
});
