import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import pg from "pg";
import { validateSandbox } from "../../scripts/dev-db/environment.mjs";
import { startSandbox } from "../../scripts/dev-db/start.mjs";
import { readOfferingHistory } from "../../src/lib/history/reader.ts";
import { stockSql } from "../../src/lib/history/history-sql.ts";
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
  let calls = 0;
  pool.on("connect", (client) => {
    const query = client.query.bind(client);
    client.query = (...args) => {
      calls++;
      return query(...args);
    };
  });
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
          items: items.map(({ key, digest, revision, change }) => ({
            key,
            digest,
            revision,
            ...(decision === "release" && change ? { target: change.to } : {}),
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
        // A card request can include both spellings. Even a warm projection
        // must recheck the latest decision and the evidence in its snapshot.
        const batch = () =>
          readOfferingHistory(pool, {
            campus: "MNS",
            codes: ["TEST 7000.1", "TEST 7000.10"],
            latestBefore: "1272",
          });
        const start = calls;
        const cold = await batch();
        const warmStart = calls;
        const warm = await batch();
        const costs = [warmStart - start, calls - warmStart];
        assert.deepEqual(cold, warm);
        assert.equal(cold.courses[0].gradeSummary, undefined);
        assert.equal(cold.courses[1].gradeSummary?.reported, 16);
        assert.ok(
          costs[0] <= 5 && costs[1] <= 4,
          "cold/warm review queries: " + costs.join("/"),
        );
        const row = await detail();
        assert.equal(row.observations[0]?.reportedTotal, 16);
        assert.equal(row.observations.length, 1);
        assert.equal(row.observations[0].marks.A, 14);
        assert.equal(row.observations[0].evalSections, 1);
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
        assert.deepEqual(
          alias.observations,
          [],
          "the reviewed evaluation moved to 7000.10",
        );
        const pair = async () =>
          (
            await readOfferingHistory(pool, {
              campus: "MNS",
              detail: true,
              codes: ["TEST 7000.1", "TEST 7000.10"],
            })
          ).courses.map((c) => c.observations.map((r) => r.evalSections));
        assert.deepEqual(await pair(), [[], [1]]);
        // Correct one reviewed class, not every evaluation sharing a label.
        await pool.query(
          "INSERT INTO osu_history_dev.active_evaluations VALUES (1268,'010105','MNS','TEST','7000.1')",
        );
        try {
          assert.deepEqual(await pair(), [[1], [1]]);
        } finally {
          await pool.query(
            "DELETE FROM osu_history_dev.active_evaluations WHERE class_number='010105'",
          );
        }
        await assert.rejects(submit("hold", second, first), {
          code: "stale",
          status: 409,
        });
        assert.equal((await get(second.key)).revision, "0");
        assert.equal((await get()).revision, released.revision);
        await submit("hold", released);
        await assertHeld();
        assert.deepEqual(
          await pair(),
          [[1], []],
          "holding the class restores its original label",
        );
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
      "verified course changes apply only to the reviewed public section",
      () => exerciseChanges(pool, get, submit),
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

// Public identifiers, source URLs and file digests match the documented
// changes. Counts, marks and unrelated catalog anchors are synthetic.
const changes = [
  {
    key: "1238/37114",
    campus: "MNS",
    from: "ENGLISH 2271",
    to: "ENGLISH 3271",
    kind: "renumber",
    source: "https://solutions.org.ohio-state.edu/MNS/_Flat/MNS20234.html",
    reported: null,
  },
  {
    key: "1242/4980",
    campus: "COL",
    from: "BUSOBA 7332",
    to: "BUSOBA 7332.01",
    kind: "renumber",
    source,
    reported: 23,
  },
  {
    key: "1258/11452",
    campus: "COL",
    from: "EDUTL 8610",
    to: "TLCTE 8610",
    kind: "subject_change",
    source: "https://foia.grades.llc/schools/osu/requests/71e861cb",
    reported: 17,
  },
];

const changeFixture = `
  SET search_path TO osu_history_dev,pg_catalog;
  INSERT INTO source(doc,kind,url,sha256,labels,batch_id) VALUES
    (3,'regional','${changes[0].source}',
     'a12a0e353eb4873d546fa8edca14ca420faa0730f0e8d446d7c6e91e74f0649c',NULL,1),
    (4,'A_E_only','${changes[1].source}',
     '3634a5d57d1e2a3ab9b5d10cc9b34366b9fd542e3391f5773ec6d461ddf4f24a',ARRAY['A','E'],1),
    (5,'A_E_only','${changes[2].source}',
     '9f57659f1b5589ea83e310193c93c49ddea28cadfc1bc38a0df98af280b97d71',ARRAY['A','E'],1);
  INSERT INTO section(strm,class_number,campus,subject,catalog,
    schedule_doc,locator,capacity,batch_id,disputed) VALUES
    (1238,'37114','MNS','ENGLISH','2271',3,'138',12,1,true),
    (1238,'37115','MNS','ENGLISH','2222',3,'139',37,1,false);
  INSERT INTO section(strm,class_number,campus,subject,catalog,
    grade_doc,grade_total,counts,source_lines,batch_id,disputed) VALUES
    (1242,'4980','COL','BUSOBA','7332.01',4,23,ARRAY[21,2],ARRAY[483],1,true),
    (1258,'11452','COL','TLCTE','8610',5,17,ARRAY[14,3],ARRAY[5679],1,true);
  INSERT INTO active_evaluations VALUES
    (1238,'37114','MNS','ENGLISH','3271'),
    (1242,'4980','COL','BUSOBA','7332'),
    (1258,'11452','COL','EDUTL','8610');
  INSERT INTO published_sections SELECT 1268,n,campus,subject,catalog,id,'1',career,false,term_code,run_id
    FROM catalog_heads CROSS JOIN (VALUES
    ('93001','MNS','ENGLISH','3271','91','UGRD'),
    ('93002','COL','BUSOBA','7332.01','92','GRAD'),
    ('93003','COL','TLCTE','8610','93','GRAD')) v(n,campus,subject,catalog,id,career);
  UPDATE publication SET revision=revision+1;
  RESET search_path;`;

async function exerciseChanges(pool, get, submit) {
  await pool.query(changeFixture);
  // Unrelated evaluation codes can reuse an imported class number. Only
  // release candidates should trigger an extra lookup on the card path.
  await pool.query(`INSERT INTO osu_history_dev.active_evaluations VALUES
    (1238,'37115','MNS','OTHER','1000')`);
  const { rows: unrelated } = await pool.query(
    stockSql("osu_history_dev", true, false, true),
    [["OTHER 1000"], "MNS", 1238, 1238],
  );
  assert.equal(unrelated.length, 1);
  assert.equal(unrelated[0].n, 1);
  assert.equal(unrelated[0].evaluation_keys, null);
  await pool.query(
    "DELETE FROM osu_history_dev.active_evaluations WHERE class_number='37115'",
  );
  const cases = await Promise.all(changes.map((c) => get(c.key)));
  for (const [i, row] of cases.entries()) {
    const expected = changes[i];
    assert.equal(row.kind, expected.kind, expected.key);
    assert.equal(row.eligible, true);
    assert.equal(row.source, expected.source);
    assert.equal(row.change.from, expected.from);
    assert.equal(row.change.to, expected.to);
    for (const link of [row.change.proof, row.change.corroboration]) {
      const url = new URL(link);
      assert.equal(url.protocol, "https:");
      assert.ok(
        url.hostname === "solutions.org.ohio-state.edu" ||
          /(^|\.)osu\.edu$/.test(url.hostname),
      );
    }
    assert.notEqual(row.change.proof, row.change.corroboration);
  }

  await changedEvidenceMustBlock(pool, get, submit);
  const read = async (c, code, options = { detail: true }) =>
    (
      await readOfferingHistory(pool, {
        campus: c.campus,
        codes: [code],
        through: "1258",
        ...options,
      })
    ).courses[0];
  const card = (c, code) => read(c, code, { latestBefore: "1262" });
  const control = () => read(changes[0], "ENGLISH 2222");
  const untouched = await control();
  assert.equal(untouched.observations[0].scheduleCapacity, 37);
  const before = await Promise.all(changes.map((c) => read(c, c.to)));
  const nonDisplay = await Promise.all(changes.map((c) => read(c, c.to, {})));
  for (const [i, c] of changes.entries()) {
    assert.ok(
      before[i].observations.every(
        (x) => !x.listedSections && !x.gradeSections,
      ),
    );
    assert.equal((await card(c, c.to)).gradeSummary, undefined);
  }
  // Prime the old code separately to catch stale and order-dependent cache keys.
  await card(changes[0], changes[0].from);
  // An old tab can fetch a fresh digest but cannot confirm a new course code.
  for (const change of [undefined, { to: "ENGLISH 4570" }]) {
    await assert.rejects(submit("release", cases[1], { ...cases[0], change }), {
      status: 409,
    });
    assert.equal((await get(cases[1].key)).revision, "0");
  }
  await submit("release", ...cases);
  for (const [i, c] of changes.entries()) {
    const term = c.key.split("/")[0];
    const fresh = await read(c, c.to);
    assert.equal(fresh.observations.length, 1, c.key);
    const row = fresh.observations[0];
    assert.equal(row.term, term);
    assert.equal(row.identifiedSections, 1);
    assert.equal(row.evalSections, 1, c.to);
    assert.ok(row.sources.some((s) => s.url === c.source));
    assert.equal(row.reportedTotal, c.reported);
    const summary = await card(c, c.to);
    assert.equal(summary.observations[0].term, term);
    if (c.reported === null) {
      assert.equal(row.evidence, "schedule_only");
      assert.equal(row.listedSections, 1);
      assert.equal(row.scheduleCapacity, 12);
      assert.equal(row.scheduleEnrolled, null);
      assert.equal(row.gradeSections, 0);
      assert.equal(row.marks, null);
      assert.equal(summary.gradeSummary, undefined);
      assert.ok(
        summary.observations[0].sources.some((s) => s.kind === "schedule"),
      );
    } else {
      assert.equal(row.gradeSections, 1);
      assert.equal(summary.gradeSummary.reported, c.reported);
    }
    const old = await card(c, c.from);
    assert.equal(old.gradeSummary, undefined);
    assert.equal(old.gradeSeries, undefined);
    assert.deepEqual(
      old.observations,
      [],
      "the card must not duplicate this class under " + c.from,
    );
    const oldDetail = await read(c, c.from);
    assert.deepEqual(
      oldDetail.observations,
      [],
      "the old code has no other classes in this window",
    );
    const both = await readOfferingHistory(pool, {
      campus: c.campus,
      codes: [c.from, c.to],
      detail: true,
      from: term,
      through: term,
    });
    const [previous, current] = both.courses;
    assert.deepEqual(previous.observations, []);
    assert.deepEqual(current.observations, [row]);
    assert.equal(current.observations[0].evalSections, 1);
    const [newCard, oldCard] = (
      await readOfferingHistory(pool, {
        campus: c.campus,
        codes: [c.to, c.from],
        latestBefore: "1262",
      })
    ).courses;
    assert.deepEqual(newCard.observations, summary.observations);
    assert.deepEqual(newCard.gradeSummary, summary.gradeSummary);
    assert.deepEqual(oldCard.observations, []);
    assert.equal(oldCard.gradeSummary, undefined);
    assert.deepEqual(
      (await read(c, c.to, { latestBefore: term })).observations,
      [],
    );
    const planner = await read(c, c.to, {
      through: "1268",
      career: i === 0 ? "UGRD" : "GRAD",
      identities: [{ code: c.to, courseId: String(91 + i), offering: "1" }],
    });
    assert.equal(planner.identity, "matched");
    assert.deepEqual(planner.observations, []);
    assert.deepEqual(await read(c, c.to, {}), nonDisplay[i]);
  }
  assert.deepEqual(await control(), untouched);
  const moved = await get(changes[0].key);
  assert.equal(moved.state, "release");
  // A decision cannot outlive the evidence it was based on, even for
  // the target-only read, which would otherwise hit the old projection.
  await pool.query(
    "UPDATE osu_history_dev.active_evaluations SET campus='COL' WHERE class_number='37114'",
  );
  try {
    assert.equal((await get(moved.key)).changed, true);
    const newer = await read(changes[0], changes[0].to);
    assert.ok(newer.observations.every((o) => !o.listedSections));
    assert.ok(
      (await card(changes[0], changes[0].to)).observations.every(
        (o) => !o.sources.some((s) => s.kind === "schedule"),
      ),
    );
  } finally {
    await pool.query(
      "UPDATE osu_history_dev.active_evaluations SET campus='MNS' WHERE class_number='37114'",
    );
  }
  const original = (
    await pool.query(`SELECT subject,catalog,disputed FROM osu_history_dev.section
   WHERE strm=1238 AND class_number='37114'`)
  ).rows;
  assert.deepEqual(
    original,
    [{ subject: "ENGLISH", catalog: "2271", disputed: true }],
    "the review never rewrites the imported source",
  );
  await submit("reopen", moved);
  assert.deepEqual(await read(changes[0], changes[0].to), before[0]);
  assert.equal(
    (await card(changes[1], changes[1].to)).gradeSummary.reported,
    23,
  );
  await submit("reopen", await get(changes[1].key), await get(changes[2].key));
  for (const [i, c] of changes.entries()) {
    assert.deepEqual(await read(c, c.to), before[i]);
    assert.equal((await card(c, c.to)).gradeSummary, undefined);
    assert.ok(
      (await card(c, c.to)).observations.every((o) =>
        o.sources.every((s) => s.url !== c.source),
      ),
    );
  }
  assert.deepEqual(await control(), untouched);
}

async function changedEvidenceMustBlock(pool, get, submit) {
  // The source URL alone does not identify the workbook. Several editions
  // share a FOIA request, and .02 can denote an entirely different course.
  const mutations = [
    [
      "1242/4980",
      "UPDATE osu_history_dev.section SET catalog='7332.02' WHERE class_number='4980'",
      "UPDATE osu_history_dev.section SET catalog='7332.01' WHERE class_number='4980'",
    ],
    [
      "1242/4980",
      "UPDATE osu_history_dev.source SET sha256='770ae93f4f7155aa37272fd452c149d7e41824763f38e7d3e6ec19475a170579' WHERE doc=4",
      "UPDATE osu_history_dev.source SET sha256='3634a5d57d1e2a3ab9b5d10cc9b34366b9fd542e3391f5773ec6d461ddf4f24a' WHERE doc=4",
    ],
    [
      "1252/11452",
      `UPDATE osu_history_dev.section SET strm=1252 WHERE class_number='11452';
    UPDATE osu_history_dev.active_evaluations SET strm=1252 WHERE class_number='11452'`,
      `UPDATE osu_history_dev.section SET strm=1258 WHERE class_number='11452';
    UPDATE osu_history_dev.active_evaluations SET strm=1258 WHERE class_number='11452'`,
    ],
  ];
  for (const [key, sql, restore] of mutations) {
    await pool.query(sql);
    try {
      const changed = await get(key);
      assert.equal(changed.eligible, false, key);
      await assert.rejects(submit("release", changed), {
        code: "invalid_decision",
        status: 409,
      });
    } finally {
      await pool.query(restore);
    }
  }
}
