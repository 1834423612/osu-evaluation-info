import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { domainSQL, domainSchema } from "../../src/lib/user-data/namespace.ts";
import { mutationSchema, targetSchema } from "../../src/lib/community/model.ts";
import { voterFor, spendBudget } from "../../src/lib/community/voter.ts";
import {
  thread,
  setVote,
  postComment,
  removeComment,
  moderate,
  moderationQueue,
} from "../../src/lib/community/store.ts";

process.env.USER_DATA_SECRET = randomUUID();
process.env.USER_DATA_TRUSTED_PROXY_HEADER = "x-test-addr";
const target = { kind: "course", id: "CSE:2221:COL" };
const other = { ...target, id: "CSE:2231:COL" };
const guestHeaders = new Headers({
  "x-test-addr": "192.0.2.1",
  "user-agent": "Test/1",
  "accept-language": "en-US",
});
function browser(headers, accountId = null, topic = target) {
  return voterFor(headers, topic, accountId, true);
}
function cookieHeaders(identity) {
  const headers = new Headers(guestHeaders);
  headers.set("cookie", identity.cookie.split(";")[0]);
  return headers;
}
const comment = (body) =>
  mutationSchema.parse({
    action: "comment",
    target,
    nonce: randomUUID(),
    tag: "caution",
    body,
  });

test("strict target and text validation never accepts actor fields or browser HTML", () => {
  assert.equal(
    targetSchema.parse({ kind: "instructor", id: "name.42" }).id,
    "name.42",
  );
  assert.throws(() => targetSchema.parse({ ...target, id: " abc" }));
  assert.throws(() => targetSchema.parse({ ...target, kind: "unknown" }));
  for (const value of [
    " ",
    "\u0000",
    "\u202etest",
    "\u200b",
    "x".repeat(2001),
    "<img>",
    "hello </a>",
  ]) {
    assert.throws(() => comment(value));
  }
  assert.equal(
    comment("x < y for all examples").body,
    "x < y for all examples",
  );
  assert.equal(comment("  3 < 5\r\nMath 1148 ").body, "3 < 5\nMath 1148");
  assert.throws(() =>
    mutationSchema.parse({ ...comment("OK"), accountId: "other" }),
  );
  for (const value of ["1", true, 2, 0.5]) {
    assert.throws(() =>
      mutationSchema.parse({
        action: "vote",
        target,
        device: randomUUID(),
        value,
      }),
    );
  }
});
test("a signed HttpOnly browser binding is scoped by topic, distinct on the same campus address and expires", () => {
  const one = browser(guestHeaders),
    two = browser(guestHeaders);
  assert.notEqual(one.voter, two.voter);
  assert.match(one.cookie, /HttpOnly; SameSite/);
  const headers = cookieHeaders(one);
  assert.equal(browser(headers).voter, one.voter);
  assert.notEqual(browser(headers, null, other).voter, one.voter);
  assert.equal(
    browser(guestHeaders, "user").voter,
    browser(headers, "user").voter,
  );
  assert.equal(
    voterFor(headers, target, null, false, Date.now() + 91 * 86400000).voter,
    null,
  );
  headers.set(
    "cookie",
    headers.get("cookie").replace(/.$/, (x) => (x === "1" ? "0" : "1")),
  );
  assert.equal(voterFor(headers, target, null, false).voter, null);
});
test("community schema isolates development and production", () => {
  assert.equal(
    domainSchema("community_vote", { NODE_ENV: "production" }),
    "osu_community",
  );
  assert.equal(
    domainSchema("community_comment", { NODE_ENV: "development" }),
    "osu_community_dev",
  );
});
test("disposable PostgreSQL tests for ballots, anonymous comments, removal, keyset pagination and moderation", async (t) => {
  process.env.USER_DATA_SCHEMA = "test_community";
  const db = new PGlite();
  t.after(() => db.close());
  for (const name of [
    "20261114_user_data_base",
    "20261211_community",
    "20261213_community_context",
  ]) {
    await db.exec(
      domainSQL(readFileSync("db/migrations/" + name + ".sql", "utf8")),
    );
  }
  const query = (sql, params) => db.query(sql, params);
  const one = browser(guestHeaders),
    two = browser(guestHeaders);
  const first = browser(cookieHeaders(one), "secret-author");
  const device = randomUUID(),
    otherDevice = randomUUID();
  const lookup = (identity = one, cursor = null) =>
    thread(query, target, identity, true, cursor);
  const vote = (identity, value, deviceId = device, commentId = null) =>
    setVote(query, target, identity, {
      action: "vote",
      target,
      value,
      device: deviceId,
      commentId,
    });
  await t.test(
    "mutual exclusion, undo, no extra ballot on login or concurrent duplicate, no raw signals",
    async () => {
      await Promise.all([vote(one, 1), vote(one, 1)]);
      await vote(two, -1, otherDevice);
      assert.deepEqual((await lookup()).votes, { up: 1, down: 1, mine: 1 });
      await vote(one, -1);
      assert.deepEqual((await lookup()).votes, { up: 0, down: 2, mine: -1 });
      await vote(first, 1);
      assert.deepEqual((await lookup(first)).votes, {
        up: 1,
        down: 1,
        mine: 1,
      });
      assert.equal((await lookup()).votes.mine, 0);
      await assert.rejects(vote(one, 1), /device_vote/);
      await assert.rejects(vote(browser(guestHeaders), 1), /device_vote/);
      await vote(first, 0);
      assert.deepEqual((await lookup()).votes, { up: 0, down: 1, mine: 0 });
      await vote(first, 1);
      await vote(browser(guestHeaders, "secret-author"), -1, randomUUID());
      assert.deepEqual((await lookup(first)).votes, {
        up: 0,
        down: 2,
        mine: -1,
      });
      const raw = JSON.stringify(
        (await db.query("SELECT * FROM test_community.community_vote")).rows,
      );
      for (const field of [device, "secret-author", "192.0.2.1", "Test/1"])
        assert.ok(!raw.includes(field));
    },
  );
  await t.test(
    "publishing is idempotent, author IDs never reach public responses, private actions verify owner and parent",
    async () => {
      const note = comment("It's 10% quizzes. Allow time for the labs.");
      await postComment(query, "secret-author", note);
      await postComment(query, "secret-author", note);
      const publicThread = await lookup();
      assert.equal(publicThread.total, 1);
      const item = publicThread.items[0];
      assert.deepEqual(Object.keys(item).sort(), [
        "body",
        "createdAt",
        "id",
        "mine",
        "tag",
        "votes",
      ]);
      assert.equal(item.mine, false);
      assert.equal((await lookup(first)).items[0].mine, true);
      assert.equal(item.body, note.body);
      assert.ok(!JSON.stringify(publicThread).includes("secret-author"));
      await assert.rejects(
        removeComment(query, "someone", target, item.id),
        /not_found/,
      );
      await assert.rejects(
        removeComment(query, "secret-author", other, item.id),
        /not_found/,
      );
      await assert.rejects(
        setVote(query, other, two, {
          action: "vote",
          target: other,
          value: 1,
          device,
          commentId: item.id,
        }),
        /not_found/,
      );
      await vote(one, 1, device, item.id);
      assert.deepEqual((await lookup()).items[0].votes, {
        up: 1,
        down: 0,
        mine: 1,
      });
      const action = { id: item.id, hidden: true, reason: "Check the report" };
      await moderate(query, "moderator", action);
      assert.equal((await lookup()).total, 0);
      await assert.rejects(vote(one, 1, device, item.id), /not_found/);
      const queue = await moderationQueue(query, item.id, null);
      assert.equal(queue.items[0].accountId, "secret-author");
      assert.equal(queue.items[0].reason, action.reason);
      await moderate(query, "moderator", { ...action, hidden: false });
      assert.equal((await lookup()).total, 1);
      await removeComment(query, "secret-author", target, item.id);
      assert.equal((await lookup()).total, 0);
      await assert.rejects(moderate(query, "moderator", action), /not_found/);
      assert.equal(
        (
          await db.query(
            "SELECT count(*)::int AS n FROM test_community.community_moderation",
          )
        ).rows[0].n,
        2,
      );
    },
  );
  await t.test(
    "keyset cursor retains exact timestamp and excludes concurrent newer comments",
    async () => {
      for (let n = 0; n < 14; n++)
        await postComment(query, "secret-author", comment("Comment " + n));
      const start = await lookup();
      assert.ok(start.next);
      await postComment(query, "secret-author", comment("New"));
      const next = await lookup(one, start.next);
      assert.equal(
        new Set([...start.items, ...next.items].map((item) => item.id)).size,
        14,
      );
      assert.equal(next.next, null);
    },
  );
  await t.test(
    "rate budgets reject a burst from one device without blocking all campus users",
    async () => {
      let blocked = false;
      for (let i = 0; i < 50; i++) {
        try {
          await spendBudget(query, guestHeaders, one, target, device, "vote");
        } catch (e) {
          assert.equal(e.status, 429);
          blocked = true;
          break;
        }
      }
      assert.equal(blocked, true);
      await spendBudget(query, guestHeaders, two, target, otherDevice, "vote");
    },
  );
});
