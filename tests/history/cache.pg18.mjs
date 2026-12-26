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
  const req = { campus: "MNS", codes: ["TEST 0110.02H"], detail: true };
  const load = async () =>
    (await readOfferingHistory(pool, req)).courses[0].observations;
  const sql = (text) => pool.query(text);
  try {
    assert.deepEqual(await load(), []);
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
    await sql(
      "UPDATE published_sections SET last_seen_run='00000000-0000-0000-0000-000000000002'",
    );
    assert.equal((await load())[0].catalogSections, 0);
    await sql(
      "UPDATE published_sections SET last_seen_run='00000000-0000-0000-0000-000000000001'",
    );
    await sql("UPDATE published_sections SET cancelled=true");
    assert.equal((await load())[0].evidence, "cancelled");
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
 REVOKE SELECT ON osu_history_dev.source FROM history_denied; SET ROLE history_denied`);
    await assert.rejects(load, (e) => e.code === "42501");
    await sql(
      "RESET ROLE; DELETE FROM section; UPDATE publication SET revision=2",
    );
    assert.deepEqual(await load(), []);
  } finally {
    await pool.end();
    await sb.stop();
  }
});
