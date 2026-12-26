import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import pg from "pg";
import { startSandbox } from "../../scripts/dev-db/start.mjs";
import { readOfferingHistory } from "../../src/lib/history/reader.ts";

test("same pool observes identity conflicts, activation, publication, pruning, rollback and loss of read permission", async () => {
  const root = mkdtempSync(join(tmpdir(), "waho-cache-"));
  const sb = await startSandbox({ root, referenceDump: "" });
  const pool = new pg.Pool({ connectionString: sb.env.DATABASE_URL, max: 1 });
  let calls = 0;
  pool.on("connect", (client) => {
    const query = client.query.bind(client);
    client.query = (...args) => {
      calls++;
      return query(...args);
    };
  });
  const req = { campus: "MNS", codes: ["TEST 0110.02H"], detail: true };
  const load = async () =>
    (await readOfferingHistory(pool, req)).courses[0].observations;
  const sql = (text) => pool.query(text);
  try {
    const cold = await load();
    assert.deepEqual(cold, []);
    assert.ok(calls <= 5, "a cold history read stays within five queries");
    const beforeWarm = calls;
    assert.deepEqual(await load(), cold);
    assert.ok(
      calls - beforeWarm <= 4,
      "a cached projection stays within four queries",
    );
    // A single plan may span multiple campuses, each fetched separately.
    // Mirror the evaluation importer's atomic activation and run completion.
    const initial = await readOfferingHistory(pool, req);
    // A dev server can outlive a checkout update. Older local generations
    // have the history facts and ingest journal but not the new marker view.
    await sql(
      "ALTER VIEW osu_history_dev.evaluation_head RENAME TO saved_head",
    );
    const legacy = await readOfferingHistory(pool, req);
    assert.deepEqual(legacy, initial);
    assert.equal(
      (
        await sql(
          "SELECT to_regclass('osu_history_dev.evaluation_head') AS view",
        )
      ).rows[0].view,
      null,
    );
    const [{ code }] = (
      await sql(`SELECT subject||' '||catalog code FROM osu_history_dev.active_evaluations
        WHERE strm=1248 AND campus='COL' ORDER BY code LIMIT 1`)
    ).rows;
    const other = {
      campus: "COL",
      codes: [code],
      from: "1248",
      through: "1248",
    };
    await sql(`INSERT INTO osu_eval.ingest_run(source_dataset_id,file_name,file_sha256,status)
        SELECT id,'pending.jsonl',repeat('b',64),'running' FROM osu_eval.source_dataset`);
    const pending = await readOfferingHistory(pool, other);
    assert.equal(pending.version, initial.version);
    assert.ok(
      pending.courses[0].observations.some((row) =>
        row.sources.some((source) => source.kind === "evaluation"),
      ),
    );
    await sql(`BEGIN;
      UPDATE osu_eval.evaluation_source_state SET active=false;
      UPDATE osu_eval.ingest_run SET status='completed',completed_at=clock_timestamp()
        WHERE file_name='pending.jsonl';
      COMMIT`);
    const after = await readOfferingHistory(pool, other);
    assert.ok(
      !after.courses[0].observations.some((row) =>
        row.sources.some((source) => source.kind === "evaluation"),
      ),
    );
    assert.notEqual(after.version, initial.version);
    await sql(
      "ALTER VIEW osu_history_dev.saved_head RENAME TO evaluation_head",
    );
    assert.deepEqual(await readOfferingHistory(pool, other), after);
    assert.equal((await readOfferingHistory(pool, req)).version, after.version);
    // Started first, but not yet visible while the later import publishes.
    await sql(`INSERT INTO osu_eval.ingest_run(source_dataset_id,file_name,file_sha256,status)
        SELECT id,'delayed.jsonl',repeat('c',64),'running' FROM osu_eval.source_dataset;
      INSERT INTO osu_eval.ingest_run(source_dataset_id,file_name,file_sha256,status,completed_at)
        SELECT id,'fast.jsonl',repeat('d',64),'completed',clock_timestamp() FROM osu_eval.source_dataset`);
    const fast = (await readOfferingHistory(pool, req)).version;
    assert.notEqual(fast, after.version);
    await sql(`BEGIN;
      UPDATE osu_eval.evaluation_source_state SET active=true;
      UPDATE osu_eval.ingest_run SET status='completed',completed_at=clock_timestamp()
        WHERE file_name='delayed.jsonl';
      COMMIT`);
    const delayed = await readOfferingHistory(pool, other);
    assert.notEqual(delayed.version, fast);
    assert.deepEqual(delayed.courses, pending.courses);
    await sql(`SET search_path TO osu_history_dev,pg_catalog;
 INSERT INTO batch(name,manifest,summary) VALUES ('cache',repeat('a',64),'{}');
 INSERT INTO source(doc,kind,url,sha256,labels,batch_id) VALUES (2,'A_E_only','https://foia.grades.llc/schools/osu/requests/c995479e',repeat('a',64),ARRAY['A','E'],1);
 INSERT INTO section(strm,class_number,campus,subject,catalog,grade_doc,grade_total,counts,source_lines,batch_id) VALUES(1268,'010101','MNS','TEST','0110.02H',2,10,ARRAY[10,0],ARRAY[2],1);
 UPDATE publication SET revision=1;
 ALTER VIEW published_sections RENAME TO original_sections;
 CREATE TABLE published_sections AS TABLE original_sections WITH NO DATA;
 ALTER VIEW catalog_heads RENAME TO original_heads;
 CREATE VIEW catalog_heads AS SELECT '1268'::text term_code,'00000000-0000-0000-0000-000000000001'::uuid run_id;
 ALTER VIEW active_evaluations RENAME TO original_active;
 CREATE TABLE active_evaluations AS TABLE original_active WITH NO DATA;`);
    assert.equal((await load())[0].marks.E, 0);
    const report = async (latestBefore = "1272") =>
      (await readOfferingHistory(pool, { ...req, detail: false, latestBefore }))
        .courses[0].gradeSummary;
    assert.equal((await report()).reported, 10);
    assert.equal((await report()).bands.E, 0);
    assert.equal(await report("1268"), undefined);
    assert.equal(await report("1258"), undefined);
    await sql(
      "INSERT INTO active_evaluations VALUES (1268,'010101','MNS','TEST','0110.02H')",
    );
    assert.equal((await load())[0].evalSections, 1);
    await sql("UPDATE active_evaluations SET campus='COL'");
    assert.ok(!(await load()).some((r) => r.marks));
    await sql(`INSERT INTO section(strm,class_number,campus,subject,catalog,grade_doc,grade_total,counts,source_lines,batch_id)
 VALUES(1268,'010102','MNS','TEST','0110.02H',2,12,ARRAY[10,2],ARRAY[3],1);
 UPDATE publication SET revision=revision+1`);
    const partial = (await load())[0];
    assert.equal(
      await report(),
      undefined,
      "a contested term must not become a summary",
    );
    assert.equal(partial.reportedTotal, 12);
    assert.equal(partial.conflictedSections, 1);
    await sql(
      "DELETE FROM section WHERE class_number='010102';UPDATE publication SET revision=revision+1",
    );
    await sql("DELETE FROM active_evaluations");
    assert.equal((await load())[0].evalSections, 0);
    await sql(
      "INSERT INTO published_sections VALUES (1268,'010101','MNS','TEST','0110.02H','21','3','UGRD',false,'1268','00000000-0000-0000-0000-000000000001')",
    );
    assert.equal((await load())[0].catalogSections, 1);
    await exerciseGradeSeries(sql, pool, req);
    await sql(
      "INSERT INTO published_sections VALUES (1268,'010103','MNS','TEST','0110.02H','22','3','UGRD',false,'1268','00000000-0000-0000-0000-000000000001')",
    );
    assert.equal(
      await report(),
      undefined,
      "multiple same-term identities cannot share a summary",
    );
    const collision = (await readOfferingHistory(pool, req)).courses[0];
    assert.equal(collision.conflictReason, "identity_mismatch");
    assert.deepEqual(collision.conflictTerms, ["1268"]);
    assert.equal(collision.historyScope, undefined);
    await sql("DELETE FROM published_sections WHERE class_number='010103'");
    await sql(
      "UPDATE published_sections SET last_seen_run='00000000-0000-0000-0000-000000000002'",
    );
    assert.equal((await load())[0].catalogSections, 0);
    await sql(
      "UPDATE published_sections SET last_seen_run='00000000-0000-0000-0000-000000000001'",
    );
    await sql("UPDATE published_sections SET cancelled=true");
    assert.equal((await load())[0].evidence, "cancelled");
    assert.equal(
      await report(),
      undefined,
      "a cancelled term must not become a summary",
    );
    await sql("UPDATE published_sections SET catalog='0110'");
    assert.ok(!(await load()).some((r) => r.marks));
    await sql("DELETE FROM published_sections");
    assert.equal((await load())[0].reportedTotal, 10);
    // A conflict seen at import survives pruning. An independent offering
    // match must not make that class a positive planner observation.
    await sql("UPDATE section SET disputed=true");
    assert.deepEqual(await load(), []);
    const before = async (latestBefore) =>
      (await readOfferingHistory(pool, { ...req, detail: false, latestBefore }))
        .courses[0];
    assert.equal((await before("1272")).missingReason, "identity_conflict");
    assert.equal((await before("1272")).conflictReason, "section_mismatch");
    assert.deepEqual((await before("1272")).conflictTerms, ["1268"]);
    assert.equal((await before("1268")).missingReason, "no_observations");
    assert.equal((await before("1272")).missingReason, "identity_conflict");
    await sql(
      "INSERT INTO published_sections VALUES (1268,'010103','MNS','TEST','0110.02H','21','3','UGRD',false,'1268','00000000-0000-0000-0000-000000000001')",
    );
    const planning = {
      ...req,
      detail: false,
      career: "UGRD",
      through: "1268",
      identities: [{ code: req.codes[0], courseId: "21", offering: "3" }],
    };
    const [held] = (await readOfferingHistory(pool, planning)).courses;
    assert.equal(held.identity, "matched");
    assert.equal(held.missingReason, "identity_conflict");
    assert.deepEqual(held.observations, []);
    await sql(
      "UPDATE section SET disputed=false; DELETE FROM published_sections",
    );
    assert.equal((await load())[0].reportedTotal, 10);
    await sql("CREATE ROLE history_denied; SET ROLE history_denied");
    await assert.rejects(load, (e) => e.code === "42501");
    await sql(`RESET ROLE; GRANT USAGE ON SCHEMA osu_history_dev,osu_catalog TO history_denied;
 GRANT SELECT ON ALL TABLES IN SCHEMA osu_history_dev,osu_catalog TO history_denied;
 SET ROLE history_denied`);
    assert.equal((await load())[0].reportedTotal, 10);
    await sql(
      `RESET ROLE; REVOKE SELECT ON osu_history_dev.evaluation_head FROM history_denied; SET ROLE history_denied`,
    );
    await assert.rejects(load, (e) => e.code === "42501");
    await sql(
      `RESET ROLE; GRANT SELECT ON osu_history_dev.evaluation_head TO history_denied;
       REVOKE SELECT ON osu_history_dev.source FROM history_denied; SET ROLE history_denied`,
    );
    await assert.rejects(load, (e) => e.code === "42501");
    await sql(
      "RESET ROLE; DELETE FROM section; UPDATE publication SET revision=2",
    );
    assert.deepEqual(await load(), []);
    await sql(
      "ALTER TABLE osu_history_dev.publication RENAME TO missing_publication",
    );
    await assert.rejects(load, (e) => e.code === "42P01");
  } finally {
    await pool.end();
    await sb.stop();
  }
});

async function exerciseGradeSeries(sql, pool, req) {
  const card = async (overrides = {}) =>
    (
      await readOfferingHistory(pool, {
        ...req,
        detail: false,
        latestBefore: "1272",
        ...overrides,
      })
    ).courses[0];
  assert.equal((await card()).gradeSeries, undefined);
  await sql(`INSERT INTO section(strm,class_number,campus,subject,catalog,grade_doc,grade_total,counts,source_lines,batch_id,original_strm)
    VALUES (1264,'010201','MNS','TEST','0110.02H',2,16,ARRAY[16,0],ARRAY[4],1,1262),
    (1262,'010202','MNS','TEST','0110.02H',2,17,ARRAY[15,2],ARRAY[5],1,NULL),
    (1262,'010203','MNS','TEST','0110.02H',2,13,ARRAY[10,3],ARRAY[6],1,NULL),
    (1258,'010204','MNS','TEST','0110.02H',2,30,ARRAY[12,18],ARRAY[7],1,NULL),
    (1258,'010205','COL','TEST','0110.02H',2,120,ARRAY[120,0],ARRAY[8],1,NULL);
    UPDATE publication SET revision=revision+1;
    CREATE OR REPLACE VIEW catalog_heads AS SELECT term_code,'00000000-0000-0000-0000-000000000001'::uuid run_id
      FROM unnest(ARRAY['1268','1262','1258']) term_code;
    INSERT INTO published_sections VALUES (1262,'010202','MNS','TEST','0110.02H','21','3','UGRD',false,'1262','00000000-0000-0000-0000-000000000001')`);
  const complete = await card();
  assert.deepEqual(
    complete.gradeSeries?.map((x) => [x.term, x.reported, x.bands.A]),
    [
      ["1268", 10, 10],
      ["1262", 30, 25],
      ["1258", 30, 12],
    ],
  );
  assert.deepEqual(complete.gradeSummary, complete.gradeSeries[0]);
  assert.deepEqual(
    complete.observations.map((x) => x.term),
    ["1268"],
  );
  assert.equal(complete.coverage.terms, 4);
  assert.deepEqual(
    (await card({ latestBefore: "1268" })).gradeSeries,
    complete.gradeSeries.slice(1),
  );
  assert.equal((await card({ from: "1264" })).gradeSeries, undefined);
  assert.equal((await card({ career: "GRAD" })).gradeSeries, undefined);
  assert.equal(
    (await card({ career: "GRAD" })).conflictReason,
    "career_mismatch",
  );
  assert.equal(
    (await readOfferingHistory(pool, req)).courses[0].gradeSeries,
    undefined,
  );
  await sql("UPDATE published_sections SET cancelled=true WHERE strm=1262");
  assert.deepEqual(
    (await card()).gradeSeries.map((g) => g.term),
    ["1268", "1258"],
  );
  await sql(
    "INSERT INTO published_sections SELECT 1262,'010203','MNS','TEST','0110.02H','21','3','UGRD',false,'1262','00000000-0000-0000-0000-000000000001'",
  );
  assert.deepEqual(
    (await card()).gradeSeries.map((g) => g.term),
    ["1268", "1258"],
    "a cancelled graded section cannot hide behind a live sibling",
  );
  await sql("DELETE FROM published_sections WHERE class_number='010203'");
  await sql(
    "UPDATE published_sections SET cancelled=false,course_id='22' WHERE strm=1262",
  );
  assert.equal((await card()).gradeSeries, undefined);
  assert.deepEqual((await card()).gradeSummary, complete.gradeSummary);
  await sql(
    "UPDATE published_sections SET course_id='21',offering='4' WHERE strm=1262",
  );
  assert.equal((await card()).gradeSeries, undefined);
  assert.deepEqual((await card()).gradeSummary, complete.gradeSummary);
  await sql("UPDATE published_sections SET offering='3' WHERE strm=1262");
  assert.deepEqual((await card()).gradeSeries, complete.gradeSeries);
  await exerciseCodeHistory(sql, pool, req, card, complete);
  await sql(
    "UPDATE published_sections SET course_id='21',career='GRAD' WHERE strm=1262",
  );
  assert.equal((await card()).identity, "conflict");
  assert.equal((await card()).conflictReason, "multiple_careers");
  assert.deepEqual((await card()).conflictTerms, ["1268", "1262"]);
  await sql(
    "UPDATE published_sections SET career='UGRD' WHERE strm=1262;UPDATE section SET disputed=true WHERE class_number='010202'",
  );
  assert.deepEqual(
    (await card()).gradeSeries.map((g) => g.term),
    ["1268", "1258"],
  );
  await sql(
    "DELETE FROM section WHERE strm<1268; DELETE FROM published_sections WHERE strm<1268; UPDATE publication SET revision=revision+1",
  );
}

async function exerciseCodeHistory(sql, pool, req, card, complete) {
  const history = async (options = {}) =>
    (await readOfferingHistory(pool, { ...req, ...options })).courses[0];
  // Same public course and campus, but two separate offerings. Duplicate
  // catalog listings for an ungraded class count only once across offerings.
  await sql(`INSERT INTO published_sections VALUES
    (1268,'010103','MNS','TEST','0110.02H','21','4','UGRD',false,'1268','00000000-0000-0000-0000-000000000001'),
    (1268,'010103','MNS','TEST','0110.02H','21','3','UGRD',false,'1268','00000000-0000-0000-0000-000000000001')`);
  const view = await history();
  assert.equal(view.historyScope, "course_code");
  assert.equal(view.identity, "unknown");
  assert.equal(view.conflictReason, undefined);
  assert.equal(view.observations[0].catalogSections, 2);
  assert.equal(view.observations[0].reportedTotal, 10);
  assert.deepEqual((await card()).gradeSummary, complete.gradeSummary);
  assert.equal((await card()).gradeSeries, undefined);
  assert.equal((await card()).historyScope, "course_code");
  assert.equal((await card({ latestBefore: "1268" })).historyScope, undefined);
  assert.equal((await card({ career: "GRAD" })).historyScope, "course_code");
  assert.doesNotMatch(
    JSON.stringify(view),
    /course_id|courseId|offering|class_number|010103/,
  );
  for (const options of [
    { detail: false },
    {
      career: "UGRD",
      identities: [{ code: req.codes[0], courseId: "21", offering: "3" }],
    },
  ]) {
    const strict = await history(options);
    assert.equal(strict.identity, "conflict");
    assert.equal(strict.conflictReason, "multiple_offerings");
    assert.deepEqual(strict.conflictTerms, ["1268"]);
    assert.deepEqual(strict.observations, []);
    assert.equal(strict.historyScope, undefined);
  }
  // A class linked to multiple offerings still fails the section-level
  // check, including when a previously returned summary has been cached.
  await sql(
    "UPDATE published_sections SET class_number='010101' WHERE offering='4'",
  );
  const disputed = await card({ from: "1268" });
  assert.equal(disputed.conflictReason, "section_mismatch");
  assert.equal(disputed.historyScope, undefined);
  assert.equal(disputed.gradeSummary, undefined);
  await sql(
    "UPDATE published_sections SET class_number='010103' WHERE offering='4'",
  );
  assert.deepEqual((await card()).gradeSummary, complete.gradeSummary);
  await sql(
    "UPDATE published_sections SET career='GRAD', cancelled=true WHERE offering='4'",
  );
  assert.equal((await history({ career: "UGRD" })).historyScope, "course_code");
  assert.equal((await history()).observations[0].evidence, "grade_observed");
  assert.deepEqual(
    (await card({ career: "GRAD" })).gradeSummary,
    complete.gradeSummary,
  );
  assert.equal((await card({ career: "GRAD" })).gradeSeries, undefined);
  assert.equal(
    (await history({ detail: false })).conflictReason,
    "multiple_careers",
  );
  await sql(
    "UPDATE published_sections SET career='GRAD' WHERE class_number='010103' AND offering='3'",
  );
  assert.equal((await history()).conflictReason, "multiple_careers");
  assert.equal((await history()).historyScope, undefined);
  await verifyCourseSnapshots(sql, history, req, card, complete);
  await sql(
    "UPDATE published_sections SET career='UGRD' WHERE class_number='010103' AND offering='3'",
  );
  await sql("UPDATE published_sections SET career=NULL WHERE offering='4'");
  assert.equal((await history()).identity, "conflict");
  await sql(
    "UPDATE published_sections SET career='UGRD',course_id='' WHERE offering='4'",
  );
  assert.equal((await history()).identity, "conflict");
  await sql(
    "UPDATE published_sections SET course_id='21',offering=NULL WHERE offering='4'",
  );
  assert.equal((await history()).identity, "conflict");
  await sql(`DELETE FROM published_sections WHERE class_number='010103';
    UPDATE published_sections SET offering='4',career='GRAD' WHERE strm=1262`);
  const crossTerm = await card({ career: "UGRD" });
  assert.equal(crossTerm.historyScope, "course_code");
  assert.equal(crossTerm.gradeSeries, undefined);
  assert.deepEqual(crossTerm.gradeSummary, complete.gradeSummary);
  await sql("UPDATE published_sections SET course_id='22' WHERE strm=1262");
  assert.equal((await card()).identity, "conflict");
  await sql(
    "UPDATE published_sections SET course_id='21',offering='3',career='UGRD' WHERE strm=1262",
  );
  assert.deepEqual(await card(), complete);
}

async function verifyCourseSnapshots(sql, history, req, card, complete) {
  // A section for offering 3 says GRAD, while its siblings say UGRD.
  // Only the exact published course row can settle an offering's level.
  await sql(`ALTER VIEW osu_catalog.course_snapshots RENAME TO saved_courses;
    CREATE TABLE osu_catalog.course_snapshots AS
      SELECT term_code,last_seen_run,campus_code,subject,catalog_number,course_id,offering_number,data
        FROM osu_catalog.saved_courses WITH NO DATA;
    INSERT INTO osu_catalog.course_snapshots
      SELECT DISTINCT term_code,last_seen_run,campus,subject,catalog,course_id,offering,
        jsonb_build_object('academicCareer',CASE WHEN offering='3' THEN 'Undergraduate' ELSE 'Graduate' END)
      FROM published_sections WHERE strm=1268`);
  assert.equal((await history()).identity, "conflict", "1262 is still missing");
  assert.equal((await history({ from: "1268" })).historyScope, "course_code");
  await sql(`INSERT INTO osu_catalog.course_snapshots
    SELECT term_code,last_seen_run,campus,subject,catalog,course_id,offering,
      '{"academicCareer":"Undergraduate"}'::jsonb FROM published_sections WHERE strm=1262`);
  const result = await history();
  assert.equal(result.historyScope, "course_code");
  assert.equal(result.identity, "unknown");
  assert.equal(result.observations[0].catalogSections, 2);
  assert.deepEqual((await card()).gradeSummary, complete.gradeSummary);
  assert.equal((await card()).gradeSeries, undefined);
  await sql(`CREATE ROLE history_no_courses;
    GRANT USAGE ON SCHEMA osu_history_dev,osu_catalog TO history_no_courses;
    GRANT SELECT ON ALL TABLES IN SCHEMA osu_history_dev,osu_catalog TO history_no_courses;
    REVOKE SELECT ON osu_catalog.course_snapshots FROM history_no_courses;
    SET ROLE history_no_courses`);
  assert.equal((await history()).conflictReason, "multiple_careers");
  assert.equal((await card()).gradeSummary, undefined);
  await sql("RESET ROLE");
  assert.equal((await history()).historyScope, "course_code");
  for (const options of [
    { detail: false },
    { asOf: "2099-01-01T00:00:00Z" },
    {
      career: "UGRD",
      identities: [{ code: req.codes[0], courseId: "21", offering: "3" }],
    },
  ]) {
    const strict = await history(options);
    assert.equal(strict.conflictReason, "multiple_careers");
    assert.deepEqual(strict.observations, []);
  }
  // A warm projection must not keep a validation whose key has drifted.
  await sql("CREATE TEMP TABLE proof AS TABLE osu_catalog.course_snapshots");
  await sql(
    `UPDATE osu_catalog.course_snapshots SET data='{"academicCareer":"Unknown"}' WHERE offering_number='4'`,
  );
  assert.equal((await history()).conflictReason, "multiple_careers");
  assert.equal((await card()).gradeSummary, undefined);
  await sql(
    "TRUNCATE osu_catalog.course_snapshots; INSERT INTO osu_catalog.course_snapshots TABLE proof",
  );
  for (const change of [
    "term_code='1258'",
    "last_seen_run='00000000-0000-0000-0000-000000000002'",
    "campus_code='LMA'",
    "subject='OTHER'",
    "catalog_number='0110.02'",
    "course_id='22'",
    "offering_number='4'",
    `data='{"academicCareer":"Graduate"}'`,
    `data='{"academicCareer":" "}'`,
    `data='{"career":"UGRD"}'`,
  ]) {
    await sql(
      "UPDATE osu_catalog.course_snapshots SET " +
        change +
        " WHERE term_code='1262'",
    );
    assert.equal((await history()).conflictReason, "multiple_careers", change);
    assert.equal((await card()).gradeSummary, undefined, change);
    await sql(
      "TRUNCATE osu_catalog.course_snapshots; INSERT INTO osu_catalog.course_snapshots TABLE proof",
    );
  }
  await sql(
    "INSERT INTO osu_catalog.course_snapshots SELECT * FROM proof WHERE term_code='1262'",
  );
  assert.equal(
    (await history()).identity,
    "conflict",
    "duplicate catalog matches are not proof",
  );
  await sql("DROP TABLE osu_catalog.course_snapshots");
  assert.equal(
    (await history()).identity,
    "conflict",
    "missing course view leaves the original decision intact",
  );
  await sql("ALTER VIEW osu_catalog.saved_courses RENAME TO course_snapshots");
}
