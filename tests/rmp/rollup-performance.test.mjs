import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { COURSE_SQL, courseReviewPageSql } from "../../src/lib/rmp/queries.ts";

// Never use credentials or a shared database. Only install into a new temporary cluster.
test(
  "RMP course rollups reuse the scoped review set without mixing profiles, campuses or snapshots",
  {
    skip: process.env.RMP_LOCAL_BENCHMARK !== "1",
    timeout: 150000,
  },
  async (t) => {
    const { cluster } = await import("../../scripts/dev-db/cluster.mjs");
    const root = await mkdtemp(join(tmpdir(), "rmp-perf-"));
    const server = await cluster(root);
    t.after(async () => {
      await server.stop();
      await rm(root, { recursive: true, force: true });
    });
    const { db, env } = await server.database();
    const peer = new pg.Client({ connectionString: env.DATABASE_URL });
    try {
      await peer.connect();
      assert.match(
        (await db.query("SHOW server_version")).rows[0].server_version,
        /^18\./,
      );
      await seed(db);
      await compare(db, t);
      await pages(db, t);
      await concurrent(db, peer);
    } finally {
      await peer.end();
      await db.end();
    }
  },
);

async function seed(db) {
  for (const schema of [
    "rmp",
    "rmp-collector",
    "rmp-app",
    "rmp-course-matching",
    "rmp-admin",
    "rmp-library",
  ]) {
    const sql = await readFile("db/schemas/" + schema + ".sql", "utf8");
    await db.query(sql.replaceAll("__RMP_ADMIN__", "osu_rmp"));
  }
  await db.query(`
 INSERT INTO osu_rmp.collection_run(status) VALUES('completed');
 INSERT INTO osu_rmp.school(legacy_id,graphql_id,campus_code,name) VALUES(1,'one','COL','One'),(2,'two','MNS','Two');
 INSERT INTO osu_rmp.professor(legacy_id,graphql_id,first_name,last_name,last_seen_run_id,active)
 SELECT n,'p'||n,'Demo',n::text,1,n<>7 FROM generate_series(1,9000) n;
 INSERT INTO osu_rmp.professor_school
 SELECT n,CASE WHEN n=9 THEN 2 ELSE 1 END,1,1 FROM generate_series(1,9000) n;
 INSERT INTO osu_rmp.instructor_identity(name_dot_number,display_name,osu_email)
 SELECT 'demo.'||n,'Sample '||n,'fixture@example.invalid' FROM generate_series(1,6000) n;
 INSERT INTO osu_rmp.professor_identity_map(professor_id,name_dot_number,state,method,score,evidence)
 SELECT n,'demo.'||n,'accepted','manual',100,'{}' FROM generate_series(1,6000) n;
 INSERT INTO osu_rmp.instructor_course(name_dot_number,source,source_record_key,campus_code,course_key,subject,catalog_number,latest_term)
 SELECT 'demo.'||n,'official_catalog','fixture','COL','MATH1151','MATH','1151','1268' FROM generate_series(1,15) n;
 INSERT INTO osu_rmp.review(legacy_id,graphql_id,professor_id,class_name,date_text,helpful_rating,clarity_rating,difficulty_rating,comment,rating_tags,active,last_seen_run_id,teacher_note,would_take_again)
 SELECT n*1000+k,'r'||n||'-'||k,n,
 CASE WHEN n IN (2,3,4) THEN 'short' WHEN n BETWEEN 5 AND 60 OR n=9000 OR n=1 THEN 'MATH 1151' ELSE 'OTHER'||(1000+n%1000) END,
 CASE k%7 WHEN 0 THEN NULL WHEN 1 THEN 'not a date' WHEN 2 THEN '2099-12-01' ELSE '2025-10-12' END,
 CASE WHEN k%4=0 THEN NULL ELSE k%6 END,CASE WHEN k%2=0 THEN 4 END,k%6,
 repeat('Synthetic ',10)||k,'["One","Two"]',n<>8 AND k<>11,1,'{"comment":"Response"}',false
 FROM generate_series(1,9000) n CROSS JOIN LATERAL generate_series(1,CASE WHEN n<=5 THEN 300 ELSE 12 END) k;
 INSERT INTO osu_rmp.course_identity_match(professor_id,campus_code,raw_course_token,course_key,state,reason,candidates,evidence)
 SELECT n,'COL','SHORT','MATH1151','accepted','fixture','[]','{}' FROM generate_series(2,4) n;
 INSERT INTO osu_rmp.course_decision(professor_id,campus_code,raw_course_token,action,course_key,reason,decided_by) VALUES
 (3,'COL','SHORT','unbind',NULL,'fixture','fixture'),(4,'COL','SHORT','bind','MATH1151','fixture','fixture'),
 (5,'COL','MATH1151','reject',NULL,'fixture','fixture');
 `);
  const indexes = await readFile("db/schemas/search-indexes.sql", "utf8");
  for (const line of indexes.split("\n"))
    if (
      line.startsWith("CREATE EXTENSION") ||
      line.startsWith("CREATE INDEX CONCURRENTLY IF NOT EXISTS rmp_")
    )
      await db.query(line);
  await db.query("ANALYZE");
}

async function sample(db, sql, args) {
  const measured = [];
  for (let i = 0; i < 6; i++) {
    const { rows } = await db.query(
      "EXPLAIN (ANALYZE,BUFFERS,TIMING OFF,FORMAT JSON) " + sql,
      args,
    );
    if (i) measured.push(rows[0]["QUERY PLAN"][0]);
  }
  const entry = measured.sort(
    (a, b) => a["Execution Time"] - b["Execution Time"],
  )[2];
  const plan = entry.Plan;
  let scans = 0;
  const visit = (n) => {
    if (n["Relation Name"] === "review") scans += n["Actual Loops"];
    n.Plans?.forEach(visit);
  };
  visit(plan);
  return {
    ms: entry["Execution Time"],
    blocks: plan["Shared Hit Blocks"] + plan["Shared Read Blocks"],
    scans,
    spill: plan["Temp Written Blocks"],
  };
}
const names = [
  "demo.1",
  "demo.2",
  "demo.3",
  "demo.4",
  "demo.5",
  "demo.6",
  "demo.7",
  "demo.8",
  "demo.9",
];
const params = [names, "COL", "MATH1151", "2024-01-01", true, false];
async function compare(db, t) {
  // Inlining replays the previous independent reads while keeping rating
  // and display expressions identical on both sides.
  const reference = COURSE_SQL.replace(
    "scoped_reviews AS MATERIALIZED",
    "scoped_reviews AS NOT MATERIALIZED",
  );
  for (const [label, args] of [
    ["roster", params],
    ["preview", [...params.slice(0, 4), false, false]],
    ["history", [[], ...params.slice(1, 5), true]],
    ["single", [["demo.1"], ...params.slice(1)]],
    ["missing", [["demo.6"], "COL", "ABSENT999", ...params.slice(3)]],
  ]) {
    const result = await db.query(COURSE_SQL, args);
    assert.deepEqual(result.rows, (await db.query(reference, args)).rows);
    const before = await sample(db, reference, args),
      after = await sample(db, COURSE_SQL, args);
    t.diagnostic(JSON.stringify({ label, before, after }));
    if (label === "roster") {
      assert.deepEqual(
        result.rows.map((r) => r.review_count),
        [299, 299, 0, 299, 0, 11, 0],
      );
      assert.equal(result.rows[0].reviews[0].wouldTakeAgain, false);
      assert.equal(result.rows[0].reviews[0].teacherReply.comment, "Response");
      assert.equal(result.rows[0].top_tags[0].count, 299);
      assert.ok(
        after.scans < before.scans,
        "the three aggregates should share the physical scans",
      );
    }
    if (label === "preview")
      assert.ok(result.rows.every((r) => !r.reviews.length));
    if (label === "history")
      assert.equal(
        result.rows.find((r) => r.professor_id === "9000").association,
        "unconfirmed",
      );
    if (label === "missing") assert.equal(result.rows[0].review_count, 0);
  }
}
async function concurrent(db, peer) {
  const page = [names, "COL", "MATH1151", 3, "1", 0, false];
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    const snapshot = (await db.query(COURSE_SQL, params)).rows;
    const old = snapshot[0];
    await peer.query(
      `BEGIN;
      UPDATE osu_rmp.review SET active=false WHERE professor_id=1;
      UPDATE osu_rmp.course_decision SET action='reject',course_key=NULL
       WHERE professor_id=4 AND campus_code='COL' AND raw_course_token='SHORT';
      COMMIT`,
    );
    assert.deepEqual((await db.query(COURSE_SQL, params)).rows, snapshot);
    const mapped = [[], ...page.slice(1, 4), "4", 0, true];
    assert.equal(
      (await db.query(courseReviewPageSql(false), mapped)).rows[0].total,
      299,
    );
    assert.deepEqual(
      (await db.query(courseReviewPageSql(false), page)).rows[0].reviews,
      old.reviews,
    );
  } finally {
    await db.query("ROLLBACK");
  }
  const refreshed = (await db.query(COURSE_SQL, params)).rows;
  assert.equal(refreshed[0].review_count, 0);
  assert.equal(refreshed.find((r) => r.professor_id === "4").review_count, 0);
  assert.equal(
    (
      await db.query(courseReviewPageSql(false), [
        [],
        ...page.slice(1, 4),
        "4",
        0,
        true,
      ])
    ).rows[0].total,
    0,
  );
  assert.equal(
    (await db.query(courseReviewPageSql(false), page)).rows[0].total,
    0,
  );
}

async function pages(db, t) {
  const scoped = courseReviewPageSql(false);
  for (const [name, history, expected] of [
    ["1", false, 299],
    ["2", false, 299],
    ["3", true, 0],
    ["4", false, 299],
    ["5", true, 0],
    ["6", true, 11],
    ["7", true, 0],
    ["8", false, 0],
    ["9", true, 0],
    ["9000", true, 11],
    ["9000", false, 0],
  ]) {
    const args = [names, "COL", "MATH1151", 6, name, 0, history];
    const first = (await db.query(scoped, args)).rows[0];
    assert.equal(first.total, expected);
    assert.equal(first.reviews.length, Math.min(6, expected));
    const next = (await db.query(scoped, [...args.slice(0, 5), 6, history]))
      .rows[0];
    assert.equal(next.total, expected);
    assert.equal(
      new Set([...first.reviews, ...next.reviews].map((r) => r.id)).size,
      Math.min(expected, 12),
    );
    const recent = (
      await db.query(courseReviewPageSql(true), [...args, "2024-01-01"])
    ).rows[0];
    assert.ok(
      recent.reviews.every(
        (row) =>
          row.date && row.date >= "2024-01-01" && row.date <= "2025-10-12",
      ),
    );
    if (expected) assert.ok(recent.total > 0 && recent.total < expected);
    else assert.equal(recent.total, 0);
  }
  const lookup = [[], "COL", "MATH1151", 6, "9000", 0, true];
  const plan = await sample(db, scoped, lookup);
  t.diagnostic(JSON.stringify({ label: "history-page", plan }));
  assert.equal(
    plan.scans,
    1,
    "course history should not re-read reviews merely to prove existence",
  );
  assert.equal(
    (await db.query(scoped, [[], "MNS", "MATH1151", 6, "9", 0, true])).rows[0]
      .total,
    11,
  );
  assert.equal(
    (await db.query(scoped, [["demo.2"], "COL", "MATH1151", 6, "1", 0, false]))
      .rows[0].total,
    0,
  );
}
