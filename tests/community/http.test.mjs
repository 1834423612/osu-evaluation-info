import { test } from "node:test";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { domainSQL } from "../../src/lib/user-data/namespace.ts";

test("community HTTP authorization, no-store privacy, input bounds and private-list revocation", async (t) => {
  // Disposable database, mocked account resolver, real route validation and SQL.
  const db = new PGlite();
  t.after(() => db.close());
  const origin = "http://localhost:3131";
  Object.assign(process.env, {
    NODE_ENV: "test",
    USER_DATA_SCHEMA: "community_http",
    AUTH_DEV_BASE_URL: origin,
    USER_DATA_SECRET: randomUUID(),
  });
  delete process.env.BETTER_AUTH_SECRET;
  delete process.env.DATABASE_URL;
  for (const name of ["20261114_user_data_base", "20261211_community"])
    await db.exec(
      domainSQL(readFileSync("db/migrations/" + name + ".sql", "utf8")),
    );
  await db.exec(
    "CREATE TABLE community_http.course_list(id uuid PRIMARY KEY,visibility text); CREATE TABLE community_http.institutional_email(user_id text,email text,verified_at timestamptz)",
  );
  const target = { kind: "list", id: randomUUID() };
  await db.query(
    "INSERT INTO community_http.course_list VALUES ($1,'public')",
    [target.id],
  );
  const query = (sql, params) => db.query(sql, params);
  globalThis.communityTestClient = { query, release() {} };
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      const mock =
        specifier === "@/lib/db"
          ? "export function getDatabasePool(){return {connect:async()=>globalThis.communityTestClient}};export function queryDatabase(...args){return globalThis.communityTestClient.query(...args)}"
          : specifier === "@/lib/auth/server"
            ? "export async function accountSession(){return globalThis.communityTestSession}"
            : null;
      if (mock)
        return {
          shortCircuit: true,
          url: "data:text/javascript," + encodeURIComponent(mock),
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
  t.after(() => {
    hooks.deregister();
    delete globalThis.communityTestClient;
    delete globalThis.communityTestSession;
  });
  const { GET, POST } = await import("../../src/app/api/community/route.ts");
  const admin = await import("../../src/app/api/admin/community/route.ts");
  const url = origin + "/api/community";
  const req = (body, headers = {}) =>
    new Request(url, {
      method: "POST",
      headers: { origin, "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  const read = () =>
    GET(
      new Request(url + "?" + new URLSearchParams({ ...target, details: "1" })),
    );
  const note = {
    action: "comment",
    tag: "recommend",
    target,
    nonce: randomUUID(),
    body: "Clear expectations",
  };
  const vote = { action: "vote", target, value: 1, device: randomUUID() };
  assert.equal(
    (await POST(req(vote, { origin: "https://other.invalid" }))).status,
    403,
  );
  assert.equal(
    (await POST(req(vote, { "Content-Type": "text/plain" }))).status,
    415,
  );
  assert.equal(
    (await POST(req({ ...note, body: "a".repeat(16400) }))).status,
    413,
  );
  assert.equal((await POST(req({ ...note, accountId: "not-me" }))).status, 400);
  assert.equal(
    (await POST(req(vote, { "Content-Type": "application/jsonp" }))).status,
    415,
  );
  assert.equal((await POST(req(note))).status, 401);
  assert.equal(
    (await admin.GET(new Request(origin + "/api/admin/community"))).status,
    403,
  );
  assert.equal((await admin.POST(req({}))).status, 403);
  const ballot = await POST(req(vote));
  assert.equal(ballot.status, 200);
  assert.match(ballot.headers.get("set-cookie"), /HttpOnly/);
  assert.deepEqual(await ballot.json(), { votes: { up: 1, down: 0, mine: 1 } });
  const user = {
    id: "private-user-id",
    email: "private@example.test",
    emailVerified: true,
  };
  globalThis.communityTestSession = { user };
  const owner = { "X-Waho-Account": user.id };
  assert.equal((await POST(req(note, owner))).status, 403);
  user.email = "private.1@osu.edu";
  // A stale tab must not attribute a draft to the next signed-in account.
  assert.equal((await POST(req(note))).status, 401);
  globalThis.communityTestSession = {
    user: { ...user, id: "another-verified-user" },
  };
  const changed = await POST(req(note, owner));
  assert.equal(changed.status, 401);
  assert.deepEqual(await changed.json(), { error: "account_changed" });
  assert.equal((await (await read()).json()).total, 0);
  globalThis.communityTestSession = { user };
  assert.equal((await POST(req(note, owner))).status, 201);
  const mine = await (await read()).json();
  assert.equal(mine.items[0].mine, true);
  assert.equal(mine.access, "publish");
  const removal = { action: "remove", target, commentId: mine.items[0].id };
  assert.equal(
    (await POST(req(removal, { "X-Waho-Account": "different-account" })))
      .status,
    401,
  );
  assert.doesNotMatch(
    JSON.stringify(mine),
    /private-user-id|private.1@osu.edu/,
  );
  globalThis.communityTestSession = null;
  const response = await read();
  assert.equal(response.headers.get("cache-control"), "no-store");
  const data = await response.json();
  assert.equal(data.items[0].mine, false);
  assert.equal(data.access, "guest");
  assert.doesNotMatch(
    JSON.stringify(data),
    /private|account|nonce|email|device|actor|session/i,
  );
  await db.exec("UPDATE community_http.course_list SET visibility='private'");
  assert.equal((await read()).status, 404);
  assert.equal((await POST(req(vote))).status, 404);
});
