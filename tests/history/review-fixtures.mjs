import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { validateSandbox } from "../../scripts/dev-db/environment.mjs";
import { startSandbox } from "../../scripts/dev-db/start.mjs";
import { historyQuery } from "../../src/lib/history/query.ts";
import { readOfferingHistory } from "../../src/lib/history/reader.ts";
import { reviewBatch } from "../../src/lib/history/review.ts";
import {
  applyHistoryReview,
  listHistoryReview,
} from "../../src/lib/history/review-store.ts";

export const source = "https://foia.grades.llc/schools/osu/requests/c995479e";
export const journal = "osu_identity_dev.course_conflict_review";

export async function isolatedReview(run) {
  const root = mkdtempSync(join(tmpdir(), "waho-review-"));
  const sandbox = await startSandbox({ root, referenceDump: "" });
  validateSandbox(sandbox.env);
  const fresh = () =>
    new pg.Pool({ connectionString: sandbox.env.DATABASE_URL, max: 3 });
  const db = fresh();
  const peer = fresh();
  try {
    const { rows } = await db.query(
      `SELECT current_user='waho_local' AND
      inet_server_addr()='127.0.0.1'::inet AND current_database()=$1 AND
      current_setting('server_version_num')::int/10000=18 local FROM public.waho_sandbox`,
      [new URL(sandbox.env.DATABASE_URL).pathname.slice(1)],
    );
    assert.deepEqual(rows, [{ local: true }]);
    await db.query(`INSERT INTO osu_history_dev.batch(name,manifest,summary)
      VALUES ('transitions',repeat('a',64),'{}');
      INSERT INTO osu_history_dev.source(doc,kind,url,sha256,labels,batch_id) VALUES
      (2,'A_E_only','${source}',repeat('b',64),ARRAY['A','E'],1);
      INSERT INTO osu_eval.subject(code,display_name) VALUES ('HXTEST','Synthetic review');
      INSERT INTO osu_eval.source_dataset(source_code,name,provider)
        VALUES ('review_overlap','Additional source','Synthetic review');`);
    return await run(db, peer, fresh);
  } finally {
    await Promise.all([peer.end(), db.end()]);
    await sandbox.stop();
  }
}

// Exercise the real catalog/active views, including multiple instructors and
// two active datasets for each evaluation of one physical class.
export async function seedClaims(db, claims) {
  const input = JSON.stringify(claims);
  const rows =
    "jsonb_to_recordset($1::jsonb) AS v(term text,num text,campus text,catalog text)";
  await db.query(
    `INSERT INTO osu_eval.course(subject_id,catalog,catalog_raw,course_key)
    SELECT DISTINCT sub.id,v.catalog,v.catalog,'HXTEST|'||v.catalog
    FROM ${rows} CROSS JOIN osu_eval.subject sub WHERE sub.code='HXTEST'`,
    [input],
  );
  await db.query(
    `INSERT INTO osu_eval.section(term_id,class_number,course_id,class_title,college,department,delivery_mode,
    campus_code,class_size_category,first_seen_run_id,last_seen_run_id)
    SELECT t.id,v.num,c.id,'Synthetic','Test','Test','Online',v.campus,'S',r.id,r.id
    FROM ${rows} JOIN osu_eval.term t ON t.osu_term_code=v.term
    JOIN osu_eval.course c ON c.course_key='HXTEST|'||v.catalog
    CROSS JOIN (SELECT min(id) id FROM osu_eval.ingest_run) r`,
    [input],
  );
  await db.query(`INSERT INTO osu_eval.evaluation(section_id,instructor_id,instrument,metric_kind,n_responses,rating,
    standard_deviation,invited_count,response_ratio,source_row_hash,first_seen_run_id,last_seen_run_id)
    SELECT s.id,i.id,'SSLE','ssle_mean_all_items',12,4.2,0.42,16,75,
    encode(sha256(convert_to(concat_ws(':',s.id,i.id),'UTF8')),'hex'),i.first_seen_run_id,i.last_seen_run_id
    FROM osu_eval.section s JOIN osu_eval.course c ON c.id=s.course_id
    CROSS JOIN (SELECT * FROM osu_eval.instructor ORDER BY id LIMIT 2) i
    WHERE c.course_key LIKE 'HXTEST|%';
    INSERT INTO osu_eval.evaluation_source_state(evaluation_id,source_dataset_id,first_seen_run_id,last_seen_run_id,last_row_hash)
    SELECT e.id,d.id,e.first_seen_run_id,e.last_seen_run_id,e.source_row_hash
    FROM osu_eval.evaluation e JOIN osu_eval.section s ON s.id=e.section_id
    JOIN osu_eval.course c ON c.id=s.course_id CROSS JOIN osu_eval.source_dataset d
    WHERE c.course_key LIKE 'HXTEST|%'`);
  const actual = await db.query(
    "SELECT count(*)::int n FROM osu_history_dev.active_evaluations WHERE subject='HXTEST'",
  );
  assert.equal(actual.rows[0].n, claims.length);
}

export async function read(db, codes, options = {}, signal) {
  return readOfferingHistory(
    db,
    historyQuery.parse({ campus: "MNS", codes, ...options }),
    signal,
  );
}

export async function item(db, key) {
  const entry = (await listHistoryReview(db)).items.find(
    (row) => row.key === key,
  );
  assert(entry, "missing case " + key);
  return entry;
}

export function submit(db, decision, ...entries) {
  return applyHistoryReview(
    db,
    "synthetic-reviewer",
    reviewBatch.parse({
      decision,
      note: "Checked both term and class number against the grade report.",
      items: entries.map(({ key, digest, revision }) => ({
        key,
        digest,
        revision,
      })),
    }),
  );
}

// Interpose on individual clients only. No shared monkey-patched pool state.
export function intercept(pool, query) {
  return {
    async connect() {
      const client = await pool.connect();
      return {
        release: () => client.release(),
        query: (text, args) => query(client, text, args),
      };
    },
  };
}
