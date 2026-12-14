import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "pg";
import {
  sampleId,
  validateSandbox,
} from "../../scripts/dev-db/environment.mjs";
import { userDataTable as table } from "../../src/lib/user-data/namespace.ts";
import { requireInstitutionalIdentity } from "../../src/lib/auth/institution.ts";
import { hasAdminRole } from "../../src/lib/auth/admin-roles.ts";
import {
  browseLists,
  readList,
  mutateList,
} from "../../src/lib/lists/store.ts";
import { listHistory } from "../../src/lib/lists/history.ts";
import { draftChecks } from "../../src/lib/lists/draft-review.ts";
import { thread, moderationQueue } from "../../src/lib/community/store.ts";
import { voterFor } from "../../src/lib/community/voter.ts";
import {
  discussionTerms,
  canReadCommunityTarget,
} from "../../src/lib/community/resolve-target.ts";
import {
  listFeedback,
  feedbackDetail,
  updateFeedback,
} from "../../src/lib/feedback/reports.ts";

test(
  "fresh DEV list collaboration, multilingual discussions and feedback",
  { skip: process.env.LIST_DISCUSSION_FIXTURES !== "1", timeout: 240000 },
  async (t) => {
    const { startSandbox } = await import("../../scripts/dev-db/start.mjs");
    const root = await mkdtemp(join(tmpdir(), "waho-discussion-check-"));
    const saved = { ...process.env };
    let sandbox, db;
    try {
      sandbox = await startSandbox({ root, referenceDump: "" });
      validateSandbox(sandbox.env);
      Object.assign(process.env, sandbox.env);
      db = new Client({ connectionString: sandbox.env.DATABASE_URL });
      await db.connect();
      const q = db.query.bind(db);
      const alex = sampleId("alex"),
        jordan = sampleId("jordan"),
        sam = sampleId("sam"),
        guest = sampleId("guest");
      const accounts = (
        await q(
          'SELECT id,email,"emailVerified" FROM ' +
            table("user") +
            " WHERE id=ANY($1::text[])",
          [[alex, jordan, sam, guest]],
        )
      ).rows;
      const auth = (id) =>
        requireInstitutionalIdentity(
          accounts.find((a) => a.id === id),
          db,
        );
      await t.test(
        "only verified samples can publish and only the admin can moderate",
        async () => {
          for (const id of [alex, jordan, sam]) await auth(id);
          await assert.rejects(auth(guest), /institution_required/);
          assert.equal(await hasAdminRole(alex, q), true);
          for (const id of [sam, jordan, guest])
            assert.equal(await hasAdminRole(id, q), false);
        },
      );
      const find = async (
        owner,
        title,
        scope = owner ? "mine" : "public",
        extra = {},
      ) => {
        const page = await browseLists(db, owner, {
          scope,
          q: title,
          offset: 0,
          ...extra,
        });
        const entry = page.lists.find((x) => x.title === title);
        assert.ok(entry, "Missing sample " + title);
        return readList(db, owner, entry.id);
      };
      await t.test(
        "private checklists, unverified drafts and cross-term readers",
        async () => {
          const practice = await find(alex, "班次对照 · 编辑练习");
          const issues = draftChecks(
            practice.content.groups,
            practice.term,
          ).flatMap((c) => c.issues);
          assert.deepEqual([...new Set(issues)].sort(), [
            "empty",
            "note",
            "repeat",
            "term",
          ]);
          assert.equal(issues.filter((k) => k === "repeat").length, 1);
          const robin = await find(guest, "My first course draft");
          await assert.rejects(readList(db, jordan, robin.id), /not_found/);
          await assert.rejects(
            mutateList(
              db,
              guest,
              {
                action: "edit",
                version: robin.version,
                id: robin.id,
                visibility: "public",
                content: robin.content,
                author: "",
              },
              () => auth(guest),
            ),
            /institution_required/,
          );
          const general = await find(null, "统计与编程入门", "public", {
            kind: "recommendation",
          });
          assert.ok(
            new Set(
              general.content.groups.flatMap((g) => g.items.map((i) => i.term)),
            ).size >= 2,
          );
          const spring = await find(
            null,
            "Spring 2026 · Calculus notebook",
            "public",
            { kind: "semester", term: "1262" },
          );
          assert.equal(spring.content.groups[0].items[0].term, "1262");
        },
      );
      await t.test(
        "discovery and review use real snapshots, stable identities and distinct ownership",
        async () => {
          const guide = await find(null, "大一理科选课指南");
          assert.deepEqual(
            guide.children.map((c) => c.title),
            ["走读生的理科排课法"],
          );
          const branch = await find(alex, "大一秋季 · 理科选课笔记");
          assert.ok(branch.hasUpdates && branch.visibility === "private");
          const target = await find(alex, "统计与编程入门");
          const source = target.proposals[0];
          const preview = await mutateList(
            db,
            alex,
            { action: "preview", id: target.id, sourceId: source.id },
            () => auth(alex),
          );
          assert.ok(preview.changes.filter((c) => c.conflict).length >= 2);
          assert.ok(preview.changes.some((c) => c.key.endsWith(" / move")));
          assert.equal(
            (await readList(db, jordan, target.id)).proposals.length,
            0,
          );
          assert.equal((await readList(db, sam, source.id)).proposed, true);
          const move = target.content.groups[0].items[1];
          await q("BEGIN");
          try {
            await mutateList(
              db,
              alex,
              {
                action: "merge",
                id: target.id,
                sourceId: source.id,
                version: preview.version,
                sourceVersion: preview.sourceVersion,
                choices: Object.fromEntries(
                  preview.changes.map((c) => [c.key, "theirs"]),
                ),
              },
              () => auth(alex),
            );
            const merged = await readList(db, alex, target.id);
            assert.equal(merged.proposals.length, 0);
            assert.equal(merged.children.length, 0);
            assert.equal(merged.content.groups[1].title, "用门店数据练习分析");
            assert.match(merged.content.groups[0].items[0].note, /模拟销售表/);
            assert.deepEqual(
              merged.content.groups[1].items.find((i) => i.id === move.id),
              move,
            );
            assert.equal((await readList(db, sam, source.id)).proposed, false);
          } finally {
            await q("ROLLBACK");
          }
          for (const [title, kind] of [
            ["从摇滚乐到电影配乐", "edit"],
            ["周三下午的野外实验", "accepted"],
            ["编程自学清单", "restore"],
          ]) {
            const copy = await find(alex, title);
            const log = await listHistory(db, alex, {
              history: "1",
              id: copy.id,
            });
            assert.equal(log.revisions[0].kind, kind);
            if (copy.parent)
              assert.equal(
                (await readList(db, null, copy.parent.id)).children.length,
                0,
              );
            if (kind === "restore")
              assert.ok(
                (
                  await listHistory(db, alex, {
                    history: "1",
                    id: copy.id,
                    against: 2,
                    revision: 1,
                  })
                ).changes.length,
              );
          }
        },
      );
      await t.test(
        "making a parent private while a review queues closes the proposal without a lock cycle",
        async () => {
          const parent = "ffffffff-ffff-4fff-bfff-ffffffffffff";
          const child = "00000000-0000-4000-8000-000000000000";
          const sample = await find(alex, "统计与编程入门");
          const lists = table("course_list");
          // Force UUID order to oppose the ancestor order.
          await q(
            `INSERT INTO ${lists}(id,owner_id,visibility,head)
       SELECT $1,$2,'public',head FROM ${lists} WHERE id=$3`,
            [parent, alex, sample.id],
          );
          await q(
            `INSERT INTO ${lists}(id,owner_id,visibility,head,parent_id,base,fork_mode,proposed)
       SELECT $1,$2,'public',head,$3,head,'contribution',true FROM ${lists} WHERE id=$3`,
            [child, sam, parent],
          );
          const review = new Client({
            connectionString: sandbox.env.DATABASE_URL,
          });
          await review.connect();
          let outcome;
          try {
            await q("BEGIN");
            await q("SET LOCAL lock_timeout = '1500ms'");
            await q(`SELECT id FROM ${lists} WHERE id=$1 FOR UPDATE`, [parent]);
            await review.query("BEGIN");
            outcome = mutateList(
              review,
              alex,
              {
                action: "decline",
                id: parent,
                sourceId: child,
                sourceVersion: 1,
              },
              () => auth(alex),
            ).then(
              () => null,
              (e) => e,
            );
            const until = Date.now() + 3500;
            while (
              !(
                await q(
                  "SELECT pg_backend_pid()=ANY(pg_blocking_pids($1)) AS waiting",
                  [review.processID],
                )
              ).rows[0].waiting
            ) {
              assert.ok(
                Date.now() < until,
                "review must queue behind the parent",
              );
              await new Promise((done) => setTimeout(done, 10));
            }
            await mutateList(
              db,
              alex,
              {
                action: "edit",
                id: parent,
                visibility: "private",
                version: 1,
                content: sample.content,
                author: "",
              },
              () => auth(alex),
            );
            await q("COMMIT");
            assert.match((await outcome)?.message ?? "", /not_found/);
            const childView = await readList(db, sam, child);
            assert.equal(childView.parent, null);
            assert.equal(childView.proposed, false);
            assert.equal(childView.version, 2);
            assert.equal(
              (await listHistory(db, sam, { id: child, history: "1" }))
                .revisions[0].kind,
              "withdraw",
            );
          } finally {
            await q("ROLLBACK");
            await outcome;
            await review.query("ROLLBACK");
            await review.end();
          }
        },
      );
      await t.test(
        "comment context, opposing ballots, pagination and term-specific sections",
        async () => {
          const load = async (kind, id, user = alex, cursor = null) => {
            const target = { kind, id };
            assert.ok(await canReadCommunityTarget(target, user, db));
            return thread(
              q,
              target,
              voterFor(new Headers(), target, user, false),
              true,
              cursor,
            );
          };
          const id = "MATH:1151:COL",
            first = await load("course", id);
          assert.ok(first.next && first.votes.up > 0 && first.votes.down > 0);
          const all = [
            ...first.items,
            ...(await load("course", id, alex, first.next)).items,
          ];
          assert.equal(new Set(all.map((x) => x.id)).size, first.total);
          const valid = await discussionTerms({ kind: "course", id }, db);
          for (const term of ["1262", "1268"]) {
            assert.ok(valid.includes(term));
            const comments = first.items.filter((x) => x.termCode === term);
            assert.ok(
              comments.some((c) => /[一-龥]/.test(c.body)) &&
                comments.some((c) => /[a-z]{4}/i.test(c.body)),
            );
          }
          assert.ok(
            first.items.some((c) => !c.termCode) &&
              first.items.some((c) => c.mine),
          );
          assert.ok(
            first.items.some((c) => c.votes.mine === -1) &&
              first.items.some((c) => c.votes.mine === 1),
          );
          const old = await load("section", "1262:12345"),
            recent = await load("section", "1268:12345");
          assert.ok(old.total && recent.total);
          assert.ok(
            old.items.every(
              (c) =>
                !c.termCode && !recent.items.some((row) => row.id === c.id),
            ),
          );
          const anchor = "12345678-1234-4234-8234-123456789abc";
          for (const [kind, key] of [
            ["list", anchor],
            ["list-item", anchor + ":42345678-1234-4234-8234-123456789abc"],
            ["instructor", "riverstone.101"],
            ["rmp-profile", "123"],
            ["rmp-review", "12301"],
          ]) {
            const data = await load(kind, key);
            assert.ok(data.items.some((c) => c.termCode === "1268"));
          }
        },
      );
      await t.test(
        "feedback links to both visible and hidden comments and enforces revisions",
        async () => {
          const reports = (await listFeedback(null, null, db)).items;
          const audits = await q(
            "SELECT count(*)::int AS n FROM " +
              table("publication_event") +
              " WHERE action='feedback.submit'",
          );
          assert.equal(audits.rows[0].n, reports.length);
          assert.deepEqual(
            new Set(reports.map((x) => x.status)),
            new Set(["new", "reviewing", "resolved"]),
          );
          assert.ok(reports.some((x) => x.marks >= 2));
          for (const [status, hidden] of [
            ["resolved", true],
            ["new", false],
          ]) {
            const report = reports.find(
              (x) => x.category === "report" && x.status === status,
            );
            assert.ok(report);
            const detail = await feedbackDetail(report.id, db);
            assert.equal(detail.observed_context, null);
            const [entry] = (
              await moderationQueue(q, detail.payload.target.id, null)
            ).items;
            assert.equal(entry.hidden, hidden);
            if (!hidden) {
              await q("BEGIN");
              try {
                const change = {
                  id: report.id,
                  status: "reviewing",
                  revision: report.revision,
                };
                await updateFeedback(change, db);
                await assert.rejects(updateFeedback(change, db), /conflict/);
              } finally {
                await q("ROLLBACK");
              }
            }
          }
        },
      );
      const totals = {};
      for (const relation of [
        "course_list",
        "list_revision",
        "list_entry",
        "list_follow",
        "community_comment",
        "community_vote",
        "community_moderation",
        "diagnostic_feedback",
      ]) {
        totals[relation] = (
          await q("SELECT count(*)::int AS n FROM " + table(relation))
        ).rows[0].n;
      }
      t.diagnostic(JSON.stringify(totals));
    } finally {
      try {
        await db?.end();
      } finally {
        for (const key of Object.keys(process.env))
          if (!(key in saved)) delete process.env[key];
        Object.assign(process.env, saved);
        await sandbox?.stop();
        await rm(root, { recursive: true, force: true });
      }
    }
  },
);
