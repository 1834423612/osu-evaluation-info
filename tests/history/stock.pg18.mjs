import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import pg from "pg";
import { stockSql } from "../../src/lib/history/history-sql.ts";
import { latest } from "../../src/lib/planning/reference-offerings.ts";
import { startSandbox } from "../../scripts/dev-db/start.mjs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("only accepted generations and active, unambiguous section identities contribute", async () => {
  const sb = await startSandbox({
    root: mkdtempSync(join(tmpdir(), "waho-stock-")),
    referenceDump: "",
  });
  const c = new pg.Client({ connectionString: sb.env.DATABASE_URL });
  await c.connect();
  try {
    await c.query("begin");
    await c.query(`
 CREATE TEMP TABLE sync_runs(id int,status text,completed_at timestamptz,terms jsonb);
 INSERT INTO sync_runs VALUES (1,'complete',now(),'["1262"]'),(2,'complete',now(),'["1262"]'),(3,'running',null,'["1262"]'),(4,'complete',now(),'["1264"]');
 CREATE TEMP TABLE snapshot_versions AS SELECT id run_id,now() published_at FROM sync_runs;
 CREATE TEMP TABLE term_archives AS SELECT 2 run_id,'1262' term_code;
 CREATE TEMP TABLE section_snapshots(term_code text,class_number text,campus_code text,subject text,catalog_number text,last_seen_run int,course_id text,offering_number text,data jsonb);
 INSERT INTO section_snapshots SELECT '1262',n,'MNS','TEST',num,r,course,'1',jsonb_build_object('career',career)
 FROM (VALUES('001','1100',2,'1','UGRD'),('002','1100',1,'1','UGRD'),('003','1100',3,'1','UGRD'),('004','1100',4,'1','UGRD'),('005','1100',2,'1','UGRD'),('006','1100',2,'1','UGRD'),('006','1100',2,'1','GRAD'),('007','1100',2,'2','UGRD'),('008','1100',2,'1','UGRD')) v(n,num,r,course,career);
 CREATE TEMP TABLE term AS SELECT 1 id,2026 calendar_year,'SP' season,'1262' osu_term_code;
 CREATE TEMP TABLE subject AS SELECT 1 id,'TEST' code;
 CREATE TEMP TABLE course AS SELECT 1 id,1 subject_id,'1100' catalog,false catalog_unknown UNION ALL SELECT 2,1,'',false;
 CREATE TEMP TABLE section AS SELECT n id,1 term_id,CASE WHEN n=10 THEN 2 ELSE 1 END course_id,lpad(n::text,3,'0') class_number,'MNS' campus_code FROM unnest(array[1,9,10,11]) n;
 CREATE TEMP TABLE evaluation AS SELECT id,id section_id FROM section UNION ALL SELECT 20,1;
 CREATE TEMP TABLE ingest_run(id bigint,status text,completed_at timestamptz);
 CREATE TEMP TABLE evaluation_source_state AS SELECT id evaluation_id,id<>11 active FROM evaluation;
 CREATE TEMP TABLE incoming_section(strm int,class_number text,campus text,subject text,catalog text);
 INSERT INTO incoming_section SELECT 1262,lpad(n::text,3,'0'),CASE WHEN n=5 THEN 'COL' ELSE 'MNS' END,'TEST',CASE n WHEN 7 THEN '1100.02' WHEN 8 THEN '1100H' ELSE '1100' END FROM generate_series(1,11)n;
 INSERT INTO incoming_section VALUES (1252,'001','MNS','TEST','1100');
 `);
    const sql = (file) =>
      readFileSync(file, "utf8")
        .replaceAll("osu_catalog.", "pg_temp.")
        .replaceAll("osu_eval.", "pg_temp.")
        .replaceAll("__HISTORY__.", "pg_temp.")
        .replaceAll("CREATE OR REPLACE VIEW pg_temp.", "CREATE TEMP VIEW ");
    await c.query(sql("db/schemas/history-stock.sql"));
    await c.query(
      "ALTER TABLE section RENAME TO eval_section; CREATE TEMP VIEW section AS SELECT *,class_number='004' AS disputed FROM incoming_section",
    );
    const inputs = [["TEST 1100"], "MNS", 1002, 1998];
    const current = async () =>
      (await c.query(stockSql("pg_temp"), inputs)).rows.filter(
        (r) => r.kind === "catalog",
      );
    const baseline = await current();
    assert(baseline.length);
    await c.query(
      "ALTER TABLE sync_runs ADD expected_sections int DEFAULT 1, ADD fetched_hits int DEFAULT 1",
    );
    const head = () =>
      latest({
        query: (sql) => c.query(sql.replaceAll("osu_catalog.", "pg_temp.")),
      });
    assert.equal((await head()).run_id, 4);
    await c.query(
      "UPDATE snapshot_versions SET published_at=now()+interval '1 hour' WHERE run_id=4",
    );
    assert.equal((await head()).run_id, 2);
    await c.query(
      "UPDATE snapshot_versions SET published_at=now()+interval '1 hour'",
    );
    assert.deepEqual(await current(), []);
    assert.equal(await head(), undefined);
    await c.query("UPDATE snapshot_versions SET published_at=now()");
    assert.deepEqual(await current(), baseline);
    const result = (await c.query(sql("scripts/history/reuse.sql"))).rows;
    assert.equal(result.length, 12);
    const rows = result
      .filter((r) => r.strm === 1262)
      .sort((a, b) => a.class_number.localeCompare(b.class_number));
    assert.deepEqual(
      rows.map((x) => x.decision),
      [
        "reuse_catalog",
        "new_history",
        "new_history",
        "new_history",
        "identity_conflict",
        "identity_conflict",
        "identity_conflict",
        "identity_conflict",
        "reuse_eval",
        "new_history",
        "new_history",
      ],
    );
    assert.equal(rows[0].in_eval, true);
    assert.equal(result.find((r) => r.strm === 1252).decision, "new_history");
    const conflicts = async (campus = "MNS") =>
      (
        await c.query(stockSql("pg_temp"), [
          inputs[0],
          campus,
          ...inputs.slice(2),
        ])
      ).rows
        .filter((r) => r.kind === "conflict")
        .map((r) => r.disputed_key)
        .sort();
    // 004 is held at import, 005 has a campus mismatch, 006 has two careers.
    const held = ["1262/004", "1262/006"];
    assert.deepEqual(await conflicts("COL"), ["1262/005"]);
    assert.deepEqual(await conflicts(), held);
    await c.query(`
 INSERT INTO section_snapshots SELECT term_code,class_number,campus_code,subject,catalog_number,
 last_seen_run,CASE class_number WHEN '001' THEN '2' ELSE course_id END,
 CASE class_number WHEN '002' THEN '2' ELSE offering_number END,data
 FROM section_snapshots WHERE class_number IN ('001','002');
 UPDATE section_snapshots SET last_seen_run=2 WHERE class_number='002';`);
    assert.deepEqual(await conflicts(), ["1262/001", "1262/002", ...held]);
    const counted = await current();
    assert.equal(
      counted.reduce((total, row) => total + row.n, 0),
      6,
      "each accepted class number counts once across offerings, IDs and careers",
    );
    assert.ok(
      counted.some((row) => row.offering === "2"),
      "identity checks still see duplicate listings",
    );
    await c.query("update term set osu_term_code='1254'");
    assert.equal(
      (await c.query("select count(*) from active_evaluations")).rows[0].count,
      "0",
    );
  } finally {
    await c.query("rollback");
    await c.end();
    await sb.stop();
  }
});
