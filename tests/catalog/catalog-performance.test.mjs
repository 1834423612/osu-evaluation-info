import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import * as changes from "../../scripts/catalog/changes.mjs";
import * as catalog from "../../scripts/catalog/database.mjs";
import { writePage } from "../../scripts/catalog/writer.mjs";

// Never connect to a supplied URL. This cluster owns only its temporary directory.
test(
  "catalog pagination, publication statistics and lock isolation on PostgreSQL 18",
  {
    skip: process.env.CATALOG_LOCAL_BENCHMARK !== "1",
    timeout: 120000,
  },
  async (t) => {
    const { cluster } = await import("../../scripts/dev-db/cluster.mjs");
    const root = await mkdtemp(join(tmpdir(), "catalog-perf-"));
    const server = await cluster(root);
    t.after(async () => {
      await server.stop();
      await rm(root, { recursive: true, force: true });
    });
    const { db, env } = await server.database();
    const peer = new pg.Client({ connectionString: env.DATABASE_URL });
    await peer.connect();
    try {
      assert.match(
        (await db.query("SHOW server_version")).rows[0].server_version,
        /^18\./,
      );
      await db.query(await readFile("db/schemas/catalog.sql", "utf8"));
      for (const file of (await readdir("db/migrations/catalog")).sort()) {
        if (file.endsWith(".sql"))
          await db.query(
            await readFile("db/migrations/catalog/" + file, "utf8"),
          );
      }
      await t.test("batch cursors agree across both storage layers", () =>
        checkIds(db, t),
      );
      await t.test(
        "stale estimates refresh without blocking a concurrent writer",
        () => checkStats(db, peer, t),
      );
      await t.test("concurrent writers preserve the checkpoint", () =>
        checkWrites(db, peer),
      );
      await t.test("each batch yields its lock even on failure", () =>
        checkLock(db, peer),
      );
      await t.test(
        "view-only role keeps backfill rights without physical reads or maintenance",
        () => checkRole(db),
      );
    } finally {
      await peer.end();
      await db.end();
    }
  },
);
async function newRun(db) {
  const id = randomUUID();
  await db.query(
    `INSERT INTO osu_catalog.sync_runs(id,status,terms) VALUES($1,'running','["1268"]')`,
    [id],
  );
  await db.query(
    "INSERT INTO osu_catalog.snapshot_versions(run_id) VALUES($1)",
    [id],
  );
  return id;
}

async function sample(db, sql, args) {
  const plans = [];
  for (let i = 0; i < 6; i++) {
    const { rows } = await db.query(
      "EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON, TIMING OFF) " + sql,
      args,
    );
    if (i) plans.push(rows[0]["QUERY PLAN"][0]);
  }
  const plan = plans.sort(
    (a, b) => a["Execution Time"] - b["Execution Time"],
  )[2];
  const p = plan.Plan;
  const indexes = [];
  const visit = (node) => {
    if (node["Index Name"]) indexes.push(node["Index Name"]);
    node.Plans?.forEach(visit);
  };
  visit(p);
  return {
    ms: plan["Execution Time"],
    blocks: p["Shared Hit Blocks"] + p["Shared Read Blocks"],
    estimated: p["Plan Rows"],
    actual: p["Actual Rows"],
    indexes,
  };
}

async function checkIds(db, t) {
  const hot = await newRun(db),
    mixed = await newRun(db),
    cold = await newRun(db),
    cold2 = await newRun(db),
    hot2 = await newRun(db);
  await db.query(
    `INSERT INTO osu_catalog.course_snapshot_rows
 SELECT '1268',n::text,v,'COL','MATH',n::text,'Title','Text','{}',now(),r,NULL
 FROM unnest($1::uuid[]) r CROSS JOIN generate_series(10000,20000) n CROSS JOIN unnest(ARRAY['1','2']) v
 WHERE (r<>$2 OR n%2=0) AND (r<>$3 OR n%5<>0)`,
    [[hot, mixed, hot2], mixed, hot2],
  );
  await db.query(`INSERT INTO osu_catalog.archive_blocks(kind,digest) VALUES('course',sha256('block'::bytea));
 INSERT INTO osu_catalog.course_block_members
 SELECT b.id,'1268',n::text,'1','MNS','MATH',n::text,'Title','Text',osu_catalog.intern_snapshot_payload('{}')
 FROM osu_catalog.archive_blocks b CROSS JOIN generate_series(11000,21000) n;`);
  await db.query(
    `INSERT INTO osu_catalog.archive_observations
 SELECT r,'1268',b.id,now() FROM unnest($1::uuid[]) r CROSS JOIN osu_catalog.archive_blocks b`,
    [[cold, cold2, mixed]],
  );
  for (const table of [
    "course_snapshot_rows",
    "course_block_members",
    "archive_observations",
  ])
    await db.query("VACUUM ANALYZE osu_catalog." + table);
  const baseline = `SELECT DISTINCT course_id FROM osu_catalog.course_observations
 WHERE last_seen_run=ANY($1::uuid[]) AND term_code=$2 AND course_id>$3 ORDER BY course_id LIMIT $4`;
  for (const [label, pair] of [
    ["hot", [hot, hot2]],
    ["cold", [cold, cold2]],
    ["mixed", [mixed, cold]],
  ]) {
    const expected = (await db.query(baseline, [pair, "1268", "", 30000])).rows;
    const actual = [];
    for (let i = 0; i < 80; i++) {
      const page = (
        await db.query(changes.courseIdPageSql, [
          pair,
          "1268",
          actual.at(-1)?.course_id ?? "",
          200,
        ])
      ).rows;
      actual.push(...page);
      if (page.length < 200) break;
    }
    assert.deepEqual(actual, expected);
    for (const [term, cursor, size] of [
      ["1268", "", 1],
      ["1268", "14999", 37],
      ["1268", "20999", 1000],
      ["1268", "zz", 2],
      ["1272", "", 200],
    ]) {
      const args = [pair, term, cursor, size];
      assert.deepEqual(
        (await db.query(changes.courseIdPageSql, args)).rows,
        (await db.query(baseline, args)).rows,
      );
    }
    for (const cursor of ["", "15000", "19950"]) {
      const args = [pair, "1268", cursor, 200];
      t.diagnostic(
        JSON.stringify({
          label,
          cursor,
          before: await sample(db, baseline, args),
          after: await sample(db, changes.courseIdPageSql, args),
        }),
      );
    }
  }
}

async function checkStats(db, peer, t) {
  const old = await newRun(db),
    fresh = await newRun(db);
  await db.query(
    "ALTER TABLE osu_catalog.section_snapshot_rows SET (autovacuum_enabled=false)",
  );
  const insert = `INSERT INTO osu_catalog.section_snapshot_rows
 SELECT '1268',n::text,n::text,'1','COL','MATH',n::text,'{}',now(),$1,NULL
 FROM generate_series(1,$2::int) n`;
  await db.query(insert, [old, 100000]);
  await db.query("ANALYZE osu_catalog.section_snapshot_rows");
  await db.query(insert, [fresh, 10000]);
  const countSql =
    "SELECT class_number FROM osu_catalog.section_snapshot_rows WHERE last_seen_run=$1";
  const pageSql = `SELECT (SELECT count(*) FROM osu_catalog.section_snapshot_rows
 WHERE last_seen_run=$1 AND term_code='1268' AND campus_code='COL' AND subject='MATH' AND catalog_number=n::text)
 FROM generate_series(1151,1162) n`;
  const before = await sample(db, countSql, [fresh]);
  const pageBefore = await sample(db, pageSql, [fresh]);
  assert.ok(before.estimated < 100);
  await peer.query("BEGIN");
  await peer.query(
    "LOCK TABLE osu_catalog.section_snapshot_rows IN SHARE UPDATE EXCLUSIVE MODE",
  );
  const start = performance.now();
  assert.equal(await catalog.refreshSectionStatistics(db), "55P03");
  const waiting = performance.now() - start;
  await peer.query("ROLLBACK");
  assert.equal((await db.query("SHOW lock_timeout")).rows[0].lock_timeout, "0");
  await peer.query("BEGIN");
  await peer.query(insert, [await newRun(db), 1]); // uncommitted row and RowExclusiveLock
  const analyze = performance.now();
  assert.equal(await catalog.refreshSectionStatistics(db), "refreshed");
  const refreshMs = performance.now() - analyze;
  await peer.query("ROLLBACK");
  const after = await sample(db, countSql, [fresh]);
  const pageAfter = await sample(db, pageSql, [fresh]);
  assert.ok(after.estimated > 8000 && after.estimated < 12000);
  assert.equal(after.actual, 10000);
  t.diagnostic(
    JSON.stringify({
      before,
      after,
      pageBefore,
      pageAfter,
      waiting,
      refreshMs,
    }),
  );
}

async function checkWrites(db, peer) {
  const run = await newRun(db);
  await db.query(
    `INSERT INTO osu_catalog.sync_partitions(run_id,partition_key,query,expected_sections) VALUES($1,'p','{}',2)`,
    [run],
  );
  const row = {
    term_code: "1268",
    course_id: "10",
    offering_number: "1",
    campus_code: "COL",
    subject: "MATH",
    catalog_number: "1151",
    data: { a: 1 },
  };
  const page = {
    sectionCount: 1,
    totalPages: 2,
    courses: [{ ...row, title: "Title", description: "Text" }],
    sections: [{ ...row, class_number: "100" }],
  };
  const write = (client, index, data) =>
    writePage(client, run, { partition_key: "p" }, index, data);
  const outcomes = await Promise.allSettled([
    write(db, 1, page),
    write(peer, 1, page),
  ]);
  assert.deepEqual(outcomes.map((o) => o.reason?.code ?? "ok").sort(), [
    "CATALOG_INDEX_CHANGED",
    "ok",
  ]);
  await assert.rejects(
    write(db, 2, {
      ...page,
      sections: [{ ...page.sections[0], data: { a: 2 } }],
    }),
    { code: "CATALOG_IDENTITY_CONFLICT" },
  );
  const read = async () =>
    (
      await db.query(
        `SELECT next_page,complete,fetched_sections,(SELECT count(*)::int FROM osu_catalog.section_snapshot_rows WHERE last_seen_run=$1) AS n FROM osu_catalog.sync_partitions WHERE run_id=$1`,
        [run],
      )
    ).rows[0];
  assert.deepEqual(await read(), {
    next_page: 2,
    complete: false,
    fetched_sections: 1,
    n: 1,
  });
  await write(peer, 2, page);
  assert.deepEqual(await read(), {
    next_page: 3,
    complete: true,
    fetched_sections: 2,
    n: 1,
  });
}

async function checkLock(db, peer) {
  const attempt = (client) =>
    changes.withChangeBatchLock(client, async () => true);
  await assert.rejects(
    changes.withChangeBatchLock(db, async () => {
      await assert.rejects(attempt(peer), { code: "CATALOG_LOCK_BUSY" });
      throw Error("abort");
    }),
    /abort/,
  );
  assert.equal(await attempt(peer), true);
  assert.equal(await attempt(db), true);
}

async function checkRole(db) {
  // A view-only maintainer may write checkpoints but cannot query base rows.
  await db.query(`CREATE ROLE catalog_reader;
 GRANT USAGE ON SCHEMA osu_catalog TO catalog_reader;
 GRANT SELECT ON osu_catalog.sync_runs,osu_catalog.snapshot_versions,
   osu_catalog.course_observations,osu_catalog.section_observations,
   osu_catalog.course_snapshots,osu_catalog.section_snapshots TO catalog_reader;
 GRANT ALL ON osu_catalog.change_work,osu_catalog.change_batches,osu_catalog.course_changes,
    osu_catalog.pending_course_changes TO catalog_reader;`);
  let target;
  for (const day of [1, 2]) {
    target = await newRun(db);
    await db.query(
      `INSERT INTO osu_catalog.course_snapshot_rows
 SELECT '1268',n::text,'1','COL','MATH',n::text,'Title','Text','{}',now(),$1,NULL
 FROM generate_series(1,$2::int) n`,
      [target, day],
    );
    await db.query(
      "UPDATE osu_catalog.sync_runs SET status='complete' WHERE id=$1",
      [target],
    );
    await db.query(
      "UPDATE osu_catalog.snapshot_versions SET published_at=now() WHERE run_id=$1",
      [target],
    );
  }
  await db.query("SET ROLE catalog_reader");
  try {
    await assert.rejects(
      db.query("SELECT 1 FROM osu_catalog.course_snapshot_rows"),
      { code: "42501" },
    );
    await db.query("SET client_min_messages = 'error'");
    assert.equal(await catalog.refreshSectionStatistics(db), "skipped");
    assert.equal(
      (await db.query("SHOW client_min_messages")).rows[0].client_min_messages,
      "error",
    );
    const count = await changes.withChangeBatchLock(db, () =>
      changes.captureCourseChanges(db, target, "1268", { chunkSize: 1 }),
    );
    assert.equal(count, 1);
    assert.deepEqual(
      (
        await db.query(
          "SELECT kind,course_id FROM osu_catalog.course_changes WHERE run_id=$1",
          [target],
        )
      ).rows,
      [{ kind: "added", course_id: "2" }],
    );
  } finally {
    await db.query("RESET client_min_messages; RESET ROLE");
  }
}
