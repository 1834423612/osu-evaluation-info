import assert from "node:assert/strict";
import { test } from "node:test";
import { registerHooks } from "node:module";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { domainSQL } from "../../src/lib/user-data/namespace.ts";
import {
  analyticsPath,
  analyticsUrl,
} from "../../src/lib/analytics/privacy.ts";
import { canReadCommunityTarget } from "../../src/lib/community/resolve-target.ts";
test("a private course list URL never becomes an analytics path", () => {
  assert.equal(
    analyticsPath("/lists/" + randomUUID() + "?create=1#secret"),
    "/lists/[id]",
  );
  assert.equal(
    analyticsUrl("https://site.test/lists/" + randomUUID() + "?secret=1"),
    "https://site.test/lists/[id]",
  );
});
test("authorize actual list routes and collect only unreachable snapshots in an isolated installation", async (t) => {
  const db = new PGlite();
  const origin = "http://localhost:3131",
    schema = "test_lists";
  Object.assign(process.env, {
    NODE_ENV: "test",
    USER_DATA_SCHEMA: schema,
    AUTH_SCHEMA: schema,
    AUTH_TABLE_PREFIX: "",
    AUTH_DEV_BASE_URL: origin,
    USER_DATA_SECRET: randomUUID(),
    DATABASE_URL: "postgresql://127.0.0.1:1/disabled",
  });
  const client = {
    release() {},
    async query(sql, args) {
      const r = await db.query(sql, args);
      return { ...r, rowCount: r.affectedRows };
    },
  };
  globalThis.osuEvaluationPool = {
    connect: async () => client,
    query: client.query,
  };
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "@/lib/auth/server")
        return {
          shortCircuit: true,
          url: "data:text/javascript,export function accountSession(){return globalThis.listSession}",
        };
      if (specifier.startsWith("@/lib/"))
        return next(
          new URL("../../src/" + specifier.slice(2) + ".ts", import.meta.url)
            .href,
          context,
        );
      return next(specifier, context);
    },
  });
  t.after(async () => {
    hooks.deregister();
    delete globalThis.osuEvaluationPool;
    delete globalThis.listSession;
    await db.close();
  });
  for (const name of [
    "20261114_user_data_base",
    "20261211_lists",
    "20261213_list_history",
    "20261213_list_trash",
    "20261211_community",
    "20261213_community_context",
    "20261213_publication",
    "20261211_feedback",
  ])
    await db.exec(
      domainSQL(readFileSync("db/migrations/" + name + ".sql", "utf8")),
    );
  await db.exec(`CREATE TABLE test_lists.installation(name text); INSERT INTO test_lists.installation VALUES ('auth:');
 CREATE TABLE test_lists."user"(id text); INSERT INTO test_lists."user" VALUES ('user-1'), ('user-2');
 CREATE TABLE test_lists.institutional_email(user_id text,email text,verified_at timestamptz);
 INSERT INTO test_lists.diagnostic_feedback(id,actor_digest,payload_digest,payload,created_at)
 VALUES(gen_random_uuid(),'a','b','{}',now()-interval '31 days'),(gen_random_uuid(),'a','c','{}',now());`);
  const { GET, POST } = await import("../../src/app/api/lists/route.ts");
  const { maintainUserData } =
    await import("../../src/lib/user-data/maintenance.ts");
  const read = (q, headers) =>
    GET(new Request(origin + "/api/lists?" + q, { headers }));
  const send = (data, headers = {}) =>
    POST(
      new Request(origin + "/api/lists", {
        method: "POST",
        headers: { origin, "content-type": "application/json", ...headers },
        body: JSON.stringify(data),
      }),
    );
  const item = {
    id: randomUUID(),
    subject: "ECON",
    catalogNumber: "2001.01",
    campus: "COL",
    term: "1268",
    classNumber: "",
    title: "Economics",
    score: null,
    note: "x' --",
  };
  const content = {
    title: "Sample",
    cover: {
      kind: "icon",
      icon: "lucide:folder",
      background: "#ff0000",
      color: "#ffffff",
    },
    description: "",
    major: "",
    career: "",
    year: "",
    term: "",
    session: "",
    groups: [{ id: randomUUID(), title: "Core", items: [item] }],
  };
  const create = {
    action: "create",
    content,
    visibility: "public",
    author: "",
  };
  assert.equal((await send(create)).status, 401);
  const user = {
    id: "user-1",
    email: "person@example.com",
    emailVerified: true,
  };
  globalThis.listSession = { user };
  assert.equal(
    (await send(create, { origin: "https://example.org" })).status,
    403,
  );
  assert.equal(
    (await send(create, { "x-waho-account": "user-2" })).status,
    401,
  );
  assert.equal((await send(create)).status, 403);
  const { id } = await (
    await send({ ...create, visibility: "private" })
  ).json();
  assert.ok(id);
  user.id = "user-2";
  assert.equal((await read("id=" + id)).status, 404);
  assert.equal(
    (await send({ action: "delete", id, version: 1, confirmKind: "original" }))
      .status,
    404,
  );
  user.id = "user-1";
  user.email = "student.1@osu.edu";
  assert.equal(
    (await send({ ...create, action: "edit", version: 1, id })).status,
    200,
  );
  globalThis.listSession = null;
  const history = "id=" + id + "&history=1";
  assert.equal((await read(history)).status, 404);
  globalThis.listSession = { user };
  const page = await (await read(history)).json();
  assert.deepEqual(
    page.revisions.map((r) => r.kind),
    ["edit", "create"],
  );
  assert.doesNotMatch(JSON.stringify(page), /user-1|digest|owner_id/);
  assert.equal((await read(history + "&revision=1")).status, 200);
  user.id = "user-2";
  assert.equal((await read(history + "&revision=1")).status, 404);
  user.id = "user-1";
  globalThis.listSession = null;
  const result = await read("id=" + id);
  const tag = result.headers.get("etag");
  assert.ok(tag);
  assert.equal((await read("id=" + id, { "If-None-Match": tag })).status, 304);
  assert.equal(result.headers.get("cache-control"), "no-store");
  const published = await result.json();
  assert.equal(published.author, null);
  assert.equal(published.content.groups[0].items[0].note, "x' --");
  assert.doesNotMatch(
    JSON.stringify(published),
    /user-1|student\.1|owner_id|digest/,
  );
  globalThis.listSession = { user };
  user.id = "user-2";
  const fork = await (await send({ action: "fork", id, version: 2 })).json();
  assert.ok(fork.id);
  globalThis.listSession = null;
  assert.equal((await read("id=" + id, { "If-None-Match": tag })).status, 304);
  globalThis.listSession = { user };
  user.id = "user-1";
  assert.equal((await send({ action: "delete", id, version: 2 })).status, 400);
  assert.equal(
    (await send({ action: "delete", id, version: 2, confirmKind: "fork" }))
      .status,
    409,
  );
  assert.equal(
    (await send({ action: "delete", id, version: 2, confirmKind: "original" }))
      .status,
    200,
  );
  assert.equal((await read("id=" + id, { "If-None-Match": tag })).status, 404);
  const trash = await (await read("scope=trash")).json();
  assert.deepEqual(
    trash.lists.map((row) => row.id),
    [id],
  );
  assert.doesNotMatch(
    JSON.stringify(trash),
    /user-1|student\.1|owner_id|digest/,
  );
  user.id = "user-2";
  assert.deepEqual((await (await read("scope=trash")).json()).lists, []);
  const recover = { action: "recover", id, version: 2, visibility: "public" };
  assert.equal((await send(recover)).status, 404);
  user.id = "user-1";
  assert.equal((await send(recover)).status, 200);
  assert.equal((await send(recover)).status, 404);
  assert.equal((await (await read("id=" + id)).json()).version, 3);
  assert.equal(
    (await send({ action: "delete", id, version: 3, confirmKind: "original" }))
      .status,
    200,
  );
  const first = await maintainUserData(true);
  const events = await db.query(
    "SELECT action FROM test_lists.publication_event",
  );
  for (const action of [
    "list.create",
    "list.edit",
    "list.delete",
    "list.fork",
    "list.recover",
  ])
    assert.ok(
      events.rows.some((row) => row.action === action),
      action,
    );
  await db.exec(
    "UPDATE test_lists.publication_event SET created_at=now()-interval '31 days'",
  );
  assert.equal(
    (await maintainUserData(true)).tables.publication_event.removed,
    events.rows.length,
  );
  assert.equal(first.tables.list_blob.removed, 0);
  assert.equal(first.tables.diagnostic_feedback.removed, 1);
  user.id = "user-2";
  assert.equal((await read("id=" + fork.id)).status, 200);
  assert.equal(
    (
      await send({
        action: "delete",
        id: fork.id,
        version: 1,
        confirmKind: "fork",
      })
    ).status,
    200,
  );
  const dry = await maintainUserData(false);
  assert.equal(dry.tables.list_snapshot.eligible, 0);
  assert.equal(dry.tables.course_list.eligible, 0);
  assert.equal(dry.tables.list_trash.eligible, 0);
  await db.exec(
    "UPDATE test_lists.list_trash SET deleted_at=now()-interval '31 days'",
  );
  assert.equal(
    (
      await send({
        action: "recover",
        id: fork.id,
        version: 1,
        visibility: "private",
      })
    ).status,
    404,
  );
  const last = await maintainUserData(true);
  assert.equal(last.tables.list_trash.removed, 2);
  assert.equal(last.tables.course_list.removed, 2);
  assert.equal(last.tables.list_snapshot.removed, 1);
  assert.equal(last.tables.list_blob.removed, 2);
  assert.equal(last.tables.diagnostic_feedback.removed, 0);
  user.id = "user-1";
  const original = await (await send(create)).json();
  user.id = "user-2";
  assert.equal(
    (await send({ action: "follow", id: original.id, follow: true })).status,
    200,
  );
  const branch = await (
    await send({ action: "fork", id: original.id, version: 1 })
  ).json();
  assert.equal(
    (
      await send({
        ...create,
        id: branch.id,
        action: "edit",
        version: 1,
        content: { ...content, title: "Independent" },
        visibility: "private",
      })
    ).status,
    200,
  );
  await db.exec(`DELETE FROM test_lists."user" WHERE id='user-1'`);
  await maintainUserData(true);
  assert.equal((await (await read("id=" + original.id)).json()).archived, true);
  assert.equal(
    (await send({ action: "follow", id: original.id, follow: false })).status,
    200,
  );
  await db.exec(
    `UPDATE test_lists.list_revision SET created_at=now()-interval '31 days'`,
  );
  const gc = await maintainUserData(true);
  assert.equal(gc.tables.list_snapshot.removed, 1);
  assert.equal(
    (await (await read("id=" + branch.id)).json()).title,
    "Independent",
  );
});
test("discussion subjects use canonical campus, term, roster and source keys", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`CREATE SCHEMA osu_catalog; CREATE SCHEMA osu_rmp; CREATE SCHEMA osu_eval;
 CREATE TABLE osu_catalog.term_archives(term_code text,run_id int); INSERT INTO osu_catalog.term_archives VALUES ('1268',1);
 CREATE TABLE osu_catalog.course_snapshots(term_code text,last_seen_run int,subject text,catalog_number text,campus_code text);
 INSERT INTO osu_catalog.course_snapshots VALUES ('1268',1,'MATH','1151.01','COL');
 CREATE TABLE osu_catalog.section_snapshots(term_code text,last_seen_run int,class_number text);
 INSERT INTO osu_catalog.section_snapshots VALUES ('1268',1,'12345');
 CREATE TABLE osu_eval.instructor(name_dot_number text); INSERT INTO osu_eval.instructor VALUES ('test.1');
 CREATE TABLE osu_rmp.instructor_identity(name_dot_number text);
 CREATE TABLE osu_rmp.professor(legacy_id bigint); INSERT INTO osu_rmp.professor VALUES(99);
 CREATE TABLE osu_rmp.review(legacy_id bigint); INSERT INTO osu_rmp.review VALUES(101);`);
  for (const [kind, ok, bad] of [
    ["course", "MATH:1151.01:COL", "MATH:1151.01:MNS"],
    ["section", "1268:12345", "1264:12345"],
    ["instructor", "test.1", "Test Name"],
    ["rmp-profile", "99", "101"],
    ["rmp-review", "101", "99"],
  ]) {
    assert.equal(
      await canReadCommunityTarget({ kind, id: ok }, null, db),
      true,
    );
    assert.equal(
      await canReadCommunityTarget({ kind, id: bad }, null, db),
      false,
    );
  }
});
