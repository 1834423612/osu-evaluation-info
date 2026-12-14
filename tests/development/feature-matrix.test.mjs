import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Client } from "pg";
import { startSandbox } from "../../scripts/dev-db/start.mjs";
import { validateSandbox } from "../../scripts/dev-db/environment.mjs";
import { scenarios, verifyScenario } from "../../scripts/dev-db/scenarios.mjs";
import { exampleComment } from "../../src/lib/development/translated-comments.ts";
import { commentLanguage } from "../../src/lib/translation/comment-language.ts";
import {
  readPublicationEvidence,
  readPublicationGeo,
} from "../../src/lib/user-data/publication.ts";

test("DEV sample translation requires an exact match in the selected language", () => {
  const source = "The morning section leaves time for the afternoon lab.";
  assert.equal(
    exampleComment(source, "zh-CN"),
    "这个班安排在早上，下午可以上实验课。",
  );
  assert.equal(exampleComment(source, "en"), undefined);
  assert.equal(exampleComment(source + "?", "zh-CN"), undefined);
});

test("DEV fixture table checks only accept simple qualified names", async () => {
  const db = { query: () => assert.fail("unexpected query") };
  for (const value of [
    "a.table;",
    "1table.a",
    "test.foo bar",
    "db.a.b",
    "schema.1table",
  ])
    await assert.rejects(
      verifyScenario(db, { [value]: 1 }),
      /Invalid fixture table/,
    );
});

test(
  "local DEV fixture packs have valid privacy evidence, sample translations and stable identities",
  {
    skip: process.env.DEV_MATRIX_TEST !== "1",
    timeout: 240000,
  },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), "waho-dev-matrix-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    let generation;
    for (const repeat of [false, true]) {
      const { env, stop } = await startSandbox({ root, referenceDump: "" });
      const db = new Client({ connectionString: env.DATABASE_URL });
      try {
        validateSandbox(env);
        assert.equal(env.NEXT_PUBLIC_PUBLICATION_GEO, "0");
        assert.equal(env.NEXT_PUBLIC_WAHO_REFERENCE_SOURCE, "synthetic");
        assert.equal(env.WAHO_DEV_REFERENCE_MODE, "");
        await db.connect();
        if (repeat) assert.equal(env.PGDATABASE, generation);
        generation = env.PGDATABASE;
        await db.query("BEGIN READ ONLY");
        for (const scenario of scenarios)
          await verifyScenario(db, scenario.minimum);
        const { rows: accounts } =
          await db.query(`SELECT u.id,u.name,p.show_name,p.show_email,p.show_nickname
        FROM osu_identity_dev."user" u LEFT JOIN osu_identity_dev.public_profile p ON u.id=p.user_id ORDER BY u.name`);
        assert.deepEqual(
          accounts.map((r) => [r.name, r.show_nickname]),
          [
            ["Alex", null],
            ["Jordan", true],
            ["Robin", null],
            ["Sam", false],
          ],
        );
        assert.ok(accounts.every((r) => !r.show_name && !r.show_email));
        const shares = (
          await db.query(
            "SELECT snapshot,visibility FROM osu_identity_dev.shared_collection",
          )
        ).rows;
        assert.equal(shares.filter((s) => s.visibility === "link").length, 3);
        assert.equal(shares.filter((s) => s.visibility === "public").length, 3);
        for (const { snapshot, visibility } of shares) {
          if (visibility === "link") {
            assert.equal(snapshot.collections, undefined);
            continue;
          }
          assert.equal(snapshot.collections?.length, 3);
          const keys = snapshot.collections.flatMap((folder) => folder.members);
          assert.ok(
            new Set(keys).size < keys.length,
            "the sender can share one item in several folders",
          );
        }
        const { rows: comments } = await db.query(
          "SELECT body FROM osu_community_dev.community_comment WHERE NOT hidden AND removed_at IS NULL",
        );
        assert.ok(comments.length >= 37);
        for (const { body } of comments) {
          const source = commentLanguage(body);
          const destination = source === "en" ? "zh-CN" : "en";
          assert.ok(
            exampleComment(body, destination),
            "missing local translation for " + body.slice(0, 18),
          );
        }
        const { rows: events } = await db.query(
          "SELECT * FROM osu_identity_dev.publication_event",
        );
        const { rows: geo } = await db.query(
          "SELECT * FROM osu_identity_dev.publication_geo",
        );
        assert.ok(geo.length >= 3 && geo.length < events.length);
        // Each actual ballot should have exactly one matching synthetic write,
        // with independent proofs for signed-in and anonymous votes.
        const { rows: ballots } = await db.query(`
          SELECT guest, value, coalesce(comment_id::text, kind||':'||target_id) target,
                 CASE WHEN comment_id IS NOT NULL THEN kind||':'||target_id END related
          FROM osu_community_dev.community_vote
        `);
        const ballotKeys = [];
        const seen = new Set();
        const statuses = new Set();
        for (const row of events) {
          const item = readPublicationEvidence(row, env);
          assert.match(item.userAgent, /^WahO-Synthetic/);
          assert.ok(
            item.accountId?.startsWith("dev-") || item.guest?.length === 64,
          );
          assert.ok(!row.evidence.includes(item.userAgent));
          seen.add(row.action);
          if (
            row.action === "community.down" ||
            row.action === "community.up"
          ) {
            ballotKeys.push(
              JSON.stringify([
                !!item.guest,
                row.action === "community.down" ? -1 : 1,
                item.target,
                item.related,
              ]),
            );
            if (!item.guest && item.target === "course:MATH:1151:COL")
              assert.equal(
                item.accountId,
                accounts.find((a) => a.name === "Jordan").id,
              );
          }
          if (!item.browser) {
            assert.equal(row.geo_digest, null);
            statuses.add("offline");
            continue;
          }
          const location = readPublicationGeo(
            geo.find((g) => g.digest.equals(row.geo_digest)),
            env,
          );
          assert.equal(
            item.browser.primary,
            location.ipv4?.address ?? location.ipv6.address,
          );
          assert.equal(
            item.browser.secondary,
            location.ipv4 ? (location.ipv6?.address ?? null) : null,
          );
          statuses.add(item.browser.match);
        }
        assert.ok(ballots.some((row) => !row.guest));
        assert.ok(ballots.some((row) => row.guest));
        const expectedBallots = ballots.map(
          ({ guest, value, target, related }) =>
            JSON.stringify([guest, value, target, related]),
        );
        assert.equal(ballotKeys.length, expectedBallots.length);
        assert.deepEqual(ballotKeys.sort(), expectedBallots.sort());
        for (const action of [
          "community.comment",
          "community.up",
          "community.down",
          "list.create",
          "list.delete",
          "list.fork",
          "list.system-share",
          "share.create",
          "share.copy-link",
          "share.import-request",
          "share.import",
          "transfer.create",
          "transfer.request",
          "transfer.show-link",
          "page.create",
          "page.system-share",
          "calendar.create",
          "calendar.copy-link",
          "calendar.subscribe",
          "calendar.update",
          "plan.create",
          "plan.copy-link",
          "diagnostic.submit",
          "feedback.submit",
        ])
          assert.ok(seen.has(action), action);
        assert.deepEqual(
          statuses,
          new Set(["ipv4", "ipv6", "different", "offline"]),
        );
        await db.query("COMMIT");
      } finally {
        await db.end().catch(() => {});
        await stop();
      }
    }
  },
);
