import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import pg from "pg";
import { validateSandbox } from "../../scripts/dev-db/environment.mjs";
import { startSandbox } from "../../scripts/dev-db/start.mjs";
import { readOfferingHistory } from "../../src/lib/history/reader.ts";
import { reviewBatch } from "../../src/lib/history/review.ts";
import {
  applyHistoryReview,
  listHistoryReview,
} from "../../src/lib/history/review-store.ts";

const source = "https://foia.grades.llc/schools/osu/requests/c995479e";
const actor = "synthetic-reviewer";
const note = "Checked both term and class number against the grade report.";
const table = "osu_identity_dev.course_conflict_review";
const key = "1268/010101";

// The first two evaluation labels have lost fractional padding. The third
// also changes campus and must never qualify for a display exception.
const fixture = `
  SET search_path TO osu_history_dev,pg_catalog;
  INSERT INTO batch(name,manifest,summary)
    VALUES ('review-case',repeat('a',64),'{}');
  INSERT INTO source(doc,kind,url,sha256,labels,batch_id)
    VALUES (2,'A_E_only','${source}',repeat('b',64),ARRAY['A','E'],1);
  INSERT INTO section(strm,class_number,campus,subject,catalog,grade_doc,
    grade_total,counts,source_lines,batch_id,disputed) VALUES
    (1268,'010101','MNS','TEST','7000.10',2,16,ARRAY[14,2],ARRAY[2],1,true),
    (1268,'010102','MNS','TEST','7100.50',2,19,ARRAY[15,4],ARRAY[3],1,true),
    (1268,'010103','MNS','TEST','7200.30',2,20,ARRAY[19,1],ARRAY[4],1,true);
  ALTER VIEW published_sections RENAME TO original_sections;
  CREATE TABLE published_sections AS TABLE original_sections WITH NO DATA;
  ALTER VIEW catalog_heads RENAME TO original_heads;
  CREATE VIEW catalog_heads AS SELECT '1268'::text term_code,
    '00000000-0000-0000-0000-000000000001'::uuid run_id;
  INSERT INTO published_sections SELECT strm,class_number,campus,subject,
    catalog,'21','3','UGRD',false,term_code,run_id FROM section CROSS JOIN catalog_heads;
  ALTER VIEW active_evaluations RENAME TO original_evaluations;
  CREATE TABLE active_evaluations AS TABLE original_evaluations WITH NO DATA;
  INSERT INTO active_evaluations VALUES
    (1268,'010101','MNS','TEST','7000.1'),
    (1268,'010102','MNS','TEST','7100.5'),
    (1268,'010103','COL','TEST','7200.3');
  UPDATE publication SET revision=revision+1;
  RESET search_path;`;

test("PG18 history review protects evidence, decisions and publication boundaries", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "waho-history-review-"));
  const sb = await startSandbox({ root, referenceDump: "" });
  validateSandbox(sb.env);
  const pool = new pg.Pool({ connectionString: sb.env.DATABASE_URL, max: 4 });
  try {
    await pool.query(fixture);
    const read = async (options) =>
      (
        await readOfferingHistory(pool, {
          campus: "MNS",
          codes: ["TEST 7000.10"],
          ...options,
        })
      ).courses[0];
    const detail = () => read({ detail: true });
    const card = () => read({ latestBefore: "1272" });
    const plan = () =>
      read({
        career: "UGRD",
        identities: [{ code: "TEST 7000.10", courseId: "21", offering: "3" }],
      });
    const assertHeld = async () => {
      assert.deepEqual((await detail()).observations, []);
      assert.equal((await card()).gradeSummary, undefined);
    };
    await assertHeld();
    assert.equal((await plan()).identity, "matched");
    assert.deepEqual((await plan()).observations, []);
    assert.equal(
      (await pool.query("SELECT to_regclass($1)::text name", [table])).rows[0]
        .name,
      table,
      "sandbox migrations must install the review journal",
    );
    const list = () => listHistoryReview(pool);
    const get = async (id = key) => {
      const result = await list();
      assert.equal(result.ready, true);
      const item = result.items.find((row) => row.key === id);
      assert.ok(item, "expected conflict " + id);
      return item;
    };
    const submit = (decision, ...items) =>
      applyHistoryReview(
        pool,
        actor,
        reviewBatch.parse({
          decision,
          note,
          items: items.map(({ key, digest, revision }) => ({
            key,
            digest,
            revision,
          })),
        }),
      );
    const first = await get();
    const second = await get("1268/010102");
    const other = await get("1268/010103");
    assert.equal(first.kind, "format");
    assert.equal(first.source, source);
    assert.equal(first.state, "pending");
    assert.equal(first.code, "TEST 7000.10");
    assert.ok(
      first.claims.some(
        (c) => c.kind === "evaluation" && c.catalog === "7000.1",
      ),
    );
    assert.equal(first.eligible, true);
    assert.equal(second.eligible, true);
    assert.equal(other.kind, "campus");
    assert.equal(other.eligible, false);
    await t.test(
      "a competing catalog code without a class still blocks approval",
      async () => {
        await pool.query(`ALTER VIEW osu_catalog.course_snapshots RENAME TO original_courses;
        CREATE TABLE osu_catalog.course_snapshots AS
        SELECT term_code,last_seen_run,campus_code,subject,catalog_number,course_id,offering_number,data
        FROM osu_catalog.original_courses WITH NO DATA;
        INSERT INTO osu_catalog.course_snapshots SELECT term_code,run_id,'MNS','TEST','7000.1','44','2','{}'::jsonb FROM osu_history_dev.catalog_heads;`);
        try {
          const ambiguous = await get();
          assert.equal(ambiguous.kind, "ambiguous");
          assert.equal(ambiguous.eligible, false);
          await assert.rejects(submit("release", first), { code: "stale" });
        } finally {
          await pool.query(
            "DROP TABLE osu_catalog.course_snapshots; ALTER VIEW osu_catalog.original_courses RENAME TO course_snapshots",
          );
        }
      },
    );
    await t.test(
      "a concurrent source correction invalidates the complete batch before commit",
      async () => {
        let injected = false;
        const interleaved = {
          async connect() {
            const client = await pool.connect();
            return {
              release: () => client.release(),
              async query(sql, args) {
                const result = await client.query(sql, args);
                if (
                  !injected &&
                  sql.includes("INSERT INTO") &&
                  sql.includes("course_conflict_review")
                ) {
                  injected = true;
                  await pool.query(
                    "UPDATE osu_history_dev.active_evaluations SET campus='COL' WHERE class_number='010102'",
                  );
                }
                return result;
              },
            };
          },
        };
        try {
          await assert.rejects(
            applyHistoryReview(
              interleaved,
              actor,
              reviewBatch.parse({
                decision: "release",
                note,
                items: [first, second].map(({ key, digest, revision }) => ({
                  key,
                  digest,
                  revision,
                })),
              }),
            ),
            { code: "stale", status: 409 },
          );
          assert.ok(injected);
          assert.deepEqual((await get()).events, []);
          assert.deepEqual((await get(second.key)).events, []);
        } finally {
          await pool.query(
            "UPDATE osu_history_dev.active_evaluations SET campus='MNS' WHERE class_number='010102'",
          );
        }
      },
    );
    await t.test("an unsafe member rejects the entire batch", async () => {
      await assert.rejects(submit("release", first, other), {
        code: "invalid_decision",
        status: 409,
      });
      assert.deepEqual((await get()).events, []);
      assert.deepEqual((await get(other.key)).events, []);
      await assertHeld();
    });
    await t.test(
      "a live-only hold ends if the discrepancy disappears, without deleting the log",
      async () => {
        await pool.query(
          "UPDATE osu_history_dev.section SET disputed=false WHERE class_number='010103'",
        );
        const code = "TEST 7200.30";
        const readThird = () => read({ detail: true, codes: [code] });
        await submit("hold", await get(other.key));
        assert.deepEqual((await readThird()).observations, []);
        await pool.query(
          "DELETE FROM osu_history_dev.active_evaluations WHERE class_number='010103'",
        );
        assert.equal((await readThird()).observations[0].reportedTotal, 20);
        assert.ok(!(await list()).items.some((i) => i.key === other.key));
        assert.equal(
          (
            await pool.query(
              "SELECT decision FROM " + table + " WHERE case_key=$1",
              [other.key],
            )
          ).rows[0].decision,
          "hold",
        );
      },
    );
    await t.test(
      "only the public course history receives a reversible release",
      async () => {
        await submit("release", first);
        const released = await get();
        assert.equal(released.state, "release");
        assert.notEqual(released.revision, first.revision);
        assert.equal(released.events.length, 1);
        assert.equal(released.events[0].actor, actor);
        assert.equal(released.events[0].note, note);
        const row = await detail();
        assert.equal(row.observations[0]?.reportedTotal, 16);
        assert.equal(row.observations.length, 1);
        assert.equal(row.observations[0].marks.A, 14);
        assert.equal((await card()).gradeSummary.reported, 16);
        assert.equal(
          (await read({ latestBefore: "1268" })).gradeSummary,
          undefined,
        );
        assert.doesNotMatch(
          JSON.stringify(row),
          /synthetic-reviewer|Checked both term|010101/,
        );
        assert.deepEqual((await plan()).observations, []);
        assert.deepEqual((await read({})).observations, []);
        const alias = await read({ detail: true, codes: ["TEST 7000.1"] });
        assert.ok(!alias.observations.some((x) => x.reportedTotal));
        await assert.rejects(submit("hold", second, first), {
          code: "stale",
          status: 409,
        });
        assert.equal((await get(second.key)).revision, "0");
        assert.equal((await get()).revision, released.revision);
        await submit("hold", released);
        await assertHeld();
        await submit("release", await get());
        assert.equal((await card()).gradeSummary.reported, 16);
        await submit("reopen", await get());
        await assertHeld();
        const pending = await get();
        assert.equal(pending.state, "pending");
        assert.equal(pending.events.length, 4);
      },
    );
    await t.test(
      "two concurrent decisions on one revision cannot both commit",
      async () => {
        const attempts = await Promise.allSettled([
          submit("hold", second),
          submit("investigate", second),
        ]);
        assert.equal(
          attempts.filter((r) => r.status === "fulfilled").length,
          1,
        );
        const failure = attempts.find((r) => r.status === "rejected");
        assert.equal(failure.reason.code, "stale");
        assert.equal(failure.reason.status, 409);
        assert.equal((await get(second.key)).events.length, 1);
      },
    );
    await t.test(
      "a new report invalidates a release and its cached summary",
      async () => {
        await submit("release", await get());
        const previous = await get();
        assert.equal((await card()).gradeSummary.reported, 16);
        await pool.query(`UPDATE osu_history_dev.section SET grade_total=18, counts=ARRAY[15,3]
       WHERE class_number='010101'; UPDATE osu_history_dev.publication SET revision=revision+1`);
        await assertHeld();
        const current = await get();
        assert.equal(current.changed, true);
        assert.equal(current.state, "pending");
        assert.notEqual(current.digest, previous.digest);
        await assert.rejects(submit("hold", previous), {
          code: "stale",
          status: 409,
        });
        await submit("release", current);
        assert.equal((await card()).gradeSummary.reported, 18);
        assert.deepEqual((await plan()).observations, []);
      },
    );
    await t.test(
      "a changed live claim or a second real decimal code invalidates a cached release",
      async () => {
        const released = await get();
        await pool.query(
          "UPDATE osu_history_dev.active_evaluations SET campus='COL' WHERE class_number='010101'",
        );
        await assertHeld();
        const reassigned = await get();
        assert.equal(reassigned.changed, true);
        assert.equal(reassigned.kind, "campus");
        await assert.rejects(submit("hold", released), {
          code: "stale",
          status: 409,
        });
        await pool.query(`UPDATE osu_history_dev.active_evaluations SET campus='MNS' WHERE class_number='010101';
          INSERT INTO osu_history_dev.published_sections
            SELECT strm,'010104',campus,subject,'7000.1','22',offering,career,false,term_code,last_seen_run
            FROM osu_history_dev.published_sections WHERE class_number='010101'`);
        await assertHeld();
        const collision = await get();
        assert.equal(collision.kind, "ambiguous");
        await assert.rejects(submit("release", collision), {
          code: "invalid_decision",
          status: 409,
        });
        await pool.query(
          "DELETE FROM osu_history_dev.published_sections WHERE class_number='010104'",
        );
        await submit("reopen", await get(), await get(second.key));
        const approvals = [await get(), await get(second.key)];
        assert.ok(approvals.every((item) => item.state === "pending"));
        await submit("release", ...approvals);
        const both = await readOfferingHistory(pool, {
          campus: "MNS",
          detail: true,
          codes: ["TEST 7000.10", "TEST 7100.50"],
        });
        assert.deepEqual(
          both.courses.map((c) => c.observations[0].reportedTotal),
          [18, 19],
        );
      },
    );
    await t.test(
      "missing review storage leaves existing public history safe",
      async () => {
        await pool.query(`ALTER TABLE ${table} RENAME TO offline_review`);
        assert.equal((await list()).ready, false);
        await assert.rejects(submit("hold", first), {
          code: "read_only",
          status: 503,
        });
        await assertHeld();
        assert.deepEqual((await plan()).observations, []);
      },
    );
  } finally {
    await pool.end();
    await sb.stop();
  }
});
