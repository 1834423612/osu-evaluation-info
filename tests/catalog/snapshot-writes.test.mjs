import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import pg from "pg";
import {
  writePage,
  writeRecoveredRows,
} from "../../scripts/catalog/writer.mjs";

test(
  "catalog snapshot write cost, retries and recovery on PostgreSQL 18",
  {
    skip: process.env.CATALOG_LOCAL_BENCHMARK !== "1",
    timeout: 120000,
  },
  async (t) => {
    const { cluster } = await import("../../scripts/dev-db/cluster.mjs");
    const root = await mkdtemp(join(tmpdir(), "catalog-write-"));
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
      for (const file of (await readdir("db/migrations/catalog")).sort())
        if (file.endsWith(".sql"))
          await db.query(
            await readFile("db/migrations/catalog/" + file, "utf8"),
          );
      await db.query("SET lock_timeout='3s'");
      await peer.query("SET lock_timeout='3s'");
      await t.test(
        "row and WAL costs of initial writes and overlapping pages",
        () => cost(db, t),
      );
      await t.test(
        "conflicts, interrupted checkpoints, concurrent resume and publication",
        () => recovery(db, peer),
      );
      await t.test(
        "encode each array once before locking course rows on retry",
        () => serialization(db, peer, t),
      );
    } finally {
      await peer.end();
      await db.end();
    }
  },
);
const partition = { partition_key: "demo" };
async function run(db, count) {
  const id = randomUUID();
  await db.query(
    `INSERT INTO osu_catalog.sync_runs(id,status,terms) VALUES($1,'running','["1268"]')`,
    [id],
  );
  await db.query(
    "INSERT INTO osu_catalog.snapshot_versions(run_id) VALUES($1)",
    [id],
  );
  await db.query(
    "INSERT INTO osu_catalog.sync_partitions(run_id,partition_key,query,expected_sections) VALUES($1,'demo','{}',$2)",
    [id, count],
  );
  return id;
}
function sample(count, salt, totalPages = 1) {
  const courses = [],
    sections = [];
  for (let i = 0; i < count; i++) {
    const row = {
      term_code: "1268",
      course_id: String(i + 1),
      offering_number: "1",
      campus_code: "COL",
      subject: "MATH",
      catalog_number: String(1000 + i),
    };
    const title = "Demo " + i,
      description = "Synthetic course description. ".repeat(15);
    courses.push({
      ...row,
      title,
      description,
      data: { title, description, salt },
    });
    for (let j = 0; j < 4; j++) {
      const n = String(10000 + i * 4 + j);
      sections.push({
        ...row,
        class_number: n,
        data: {
          salt,
          n,
          meetings: [{ days: "MWF", start: "08:00", end: "09:00" }],
          notes: "Synthetic section. ".repeat(28),
        },
      });
    }
  }
  return { courses, sections, sectionCount: sections.length, totalPages };
}
// The second variant measures a tempting shortcut. It cannot ship because it
// changes the affected row count. Keep the real writer's count guard active.
const counters = `SELECT sum(n_tup_ins)::int ins,sum(n_tup_upd)::int upd
 FROM pg_stat_xact_user_tables WHERE schemaname='osu_catalog'
 AND relname IN ('course_snapshot_rows','section_snapshot_rows')`;
const start = "2026-01-01T00:00:00Z",
  later = "2026-01-02T00:00:00Z";
async function observe(db, id, page, data, time, skip = false) {
  let before,
    rows,
    ms = 0,
    error;
  const stats = async () => (await db.query(counters)).rows[0];
  const client = {
    async query(sql, args) {
      if (sql.startsWith("INSERT INTO osu_catalog.")) {
        before ??= await stats();
        const begin = performance.now();
        const result = await db.query(
          skip
            ? sql + " AND old.fetched_at IS DISTINCT FROM EXCLUDED.fetched_at"
            : sql,
          [args[0], time, args[2]],
        );
        ms += performance.now() - begin;
        return result;
      }
      if (
        sql.startsWith("UPDATE osu_catalog.sync_partitions") ||
        (skip && sql === "ROLLBACK")
      ) {
        if (!rows && before) {
          const after = await stats();
          rows = { ins: after.ins - before.ins, upd: after.upd - before.upd };
        }
      }
      return db.query(sql, args);
    },
  };
  const lsn = (await db.query("SELECT pg_current_wal_insert_lsn() p")).rows[0]
    .p;
  try {
    await writePage(client, id, partition, page, data);
  } catch (e) {
    if (!skip) throw e;
    error = e.code;
  }
  const wal = (
    await db.query(
      "SELECT pg_wal_lsn_diff(pg_current_wal_insert_lsn(),$1)::int n",
      [lsn],
    )
  ).rows[0].n;
  if (skip) assert.equal(error, "CATALOG_IDENTITY_CONFLICT");
  return { ...rows, ms: Math.round(ms * 100) / 100, wal };
}
const median = (values) =>
  values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
async function cost(db, t) {
  const shared = sample(100, "shared", 3);
  const results = {};
  const record = (name, r, ins, upd) => {
    assert.deepEqual([r.ins, r.upd], [ins, upd]);
    (results[name] ??= []).push(r);
  };
  for (let i = 0; i < 9; i++) {
    const id = await run(db, 1200);
    record("first", await observe(db, id, 1, shared, start), 500, 0);
    record(
      "skip (rejected)",
      await observe(db, id, 2, shared, start, true),
      0,
      0,
    );
    assert.deepEqual(await state(db, id, start), [
      2,
      false,
      400,
      100,
      400,
      true,
    ]);
    record("same", await observe(db, id, 2, shared, start), 0, 500);
    assert.deepEqual(await state(db, id, start), [
      3,
      false,
      800,
      100,
      400,
      true,
    ]);
    record("later", await observe(db, id, 3, shared, later), 0, 500);
    assert.deepEqual(await state(db, id), [4, true, 1200, 100, 400, true]);
  }
  for (const [name, rows] of Object.entries(results)) {
    const stats = Object.fromEntries(
      Object.keys(rows[0]).map((k) => [k, median(rows.map((r) => r[k]))]),
    );
    t.diagnostic(name + " " + JSON.stringify(stats));
  }
}
async function state(db, id, expectedTime = later) {
  const {
    rows: [r],
  } = await db.query(
    `SELECT next_page,complete,fetched_sections,
 (SELECT count(*)::int FROM osu_catalog.course_snapshot_rows WHERE last_seen_run=$1) nc,
 (SELECT count(*)::int FROM osu_catalog.section_snapshot_rows WHERE last_seen_run=$1) ns,
 (SELECT bool_and(fetched_at=$2) FROM (SELECT fetched_at FROM osu_catalog.course_snapshot_rows WHERE last_seen_run=$1 UNION ALL SELECT fetched_at FROM osu_catalog.section_snapshot_rows WHERE last_seen_run=$1) times) fresh FROM osu_catalog.sync_partitions WHERE run_id=$1`,
    [id, expectedTime],
  );
  return [r.next_page, r.complete, r.fetched_sections, r.nc, r.ns, r.fresh];
}

async function recovery(db, peer) {
  const id = await run(db, 8);
  const data = sample(1, "resume", 2);
  await observe(db, id, 1, data, start);
  const before = [2, false, 4, 1, 4, true];
  await assert.rejects(writeRecoveredRows(db, id, data), {
    code: "CATALOG_CHECKPOINT_INVALID",
  });
  // A committed page cannot count twice, even when the observation is newer.
  for (const time of [start, later]) {
    await assert.rejects(observe(db, id, 1, data, time), {
      code: "CATALOG_INDEX_CHANGED",
    });
    assert.deepEqual(await state(db, id, start), before);
  }
  // Retain the legacy inline payload path as well as the modern shared path.
  await db.query(
    "UPDATE osu_catalog.section_snapshot_rows s SET data=p.data,payload_id=NULL FROM osu_catalog.snapshot_payloads p WHERE s.last_seen_run=$1 AND s.class_number='10000' AND p.id=s.payload_id",
    [id],
  );
  for (const row of ["courses", "sections"]) {
    for (const field of ["subject", "data"]) {
      const bad = structuredClone(data);
      bad[row][0][field] = field === "subject" ? "STAT" : { changed: id };
      await assert.rejects(observe(db, id, 2, bad, start), {
        code: "CATALOG_IDENTITY_CONFLICT",
      });
      assert.deepEqual(await state(db, id, start), before);
    }
  }
  const interrupted = {
    async query(sql, args) {
      if (sql.startsWith("UPDATE osu_catalog.sync_partitions"))
        throw Error("interrupt");
      return db.query(sql, args);
    },
  };
  await assert.rejects(
    writePage(interrupted, id, partition, 2, data),
    /interrupt/,
  );
  assert.deepEqual(await state(db, id, start), before);
  const seen = await peer.query(
    "SELECT 1 FROM osu_catalog.snapshot_payloads WHERE data->>'changed'=$1",
    [id],
  );
  assert.equal(seen.rowCount, 0);
  const outcomes = await Promise.allSettled(
    [db, peer].map((client) => observe(client, id, 2, data, later)),
  );
  assert.deepEqual(outcomes.map((o) => o.reason?.code ?? "ok").sort(), [
    "CATALOG_INDEX_CHANGED",
    "ok",
  ]);
  assert.deepEqual(await state(db, id), [3, true, 8, 1, 4, true]);
  await db.query(
    "UPDATE osu_catalog.snapshot_versions SET published_at=now() WHERE run_id=$1",
    [id],
  );
  await assert.rejects(writeRecoveredRows(db, id, data), {
    code: "CATALOG_CHECKPOINT_INVALID",
  });
  for (const time of [start, later]) {
    await assert.rejects(observe(db, id, 2, data, time), /PERMANENT_ARCHIVE/);
    assert.deepEqual(await state(db, id), [3, true, 8, 1, 4, true]);
  }
}

async function serialization(db, peer, t) {
  const id = await run(db, 800);
  const data = sample(100, "locked", 2);
  await writePage(db, id, partition, 1, data);
  // Keep the original arrays intact and observe when JSON visits each batch.
  const encodings = [],
    timestamps = [],
    byteCounts = {};
  let locked = false,
    fail = true,
    bytes = 0;
  for (const key of ["courses", "sections"]) {
    const original = data[key];
    Object.defineProperty(original, "toJSON", {
      value() {
        encodings.push([key, locked]);
        return original;
      },
    });
    byteCounts[key] = Buffer.byteLength(JSON.stringify([...original]));
    bytes += byteCounts[key];
  }
  const client = {
    async query(sql, args) {
      if (sql === "ROLLBACK") locked = false;
      if (sql.startsWith("INSERT INTO osu_catalog.course_snapshot_rows")) {
        timestamps.push(args[1]);
        const result = await db.query(sql, args);
        locked = true;
        return result;
      }
      if (sql.startsWith("UPDATE osu_catalog.sync_partitions") && fail) {
        fail = false;
        await assert.rejects(
          peer.query(
            "SELECT 1 FROM osu_catalog.course_snapshot_rows WHERE last_seen_run=$1 FOR UPDATE NOWAIT",
            [id],
          ),
          { code: "55P03" },
        );
        throw Object.assign(Error("retry"), { code: "40001" });
      }
      return db.query(sql, args);
    },
  };
  await writePage(client, id, partition, 2, data);
  t.diagnostic(JSON.stringify({ bytes, byteCounts, encodings }));
  assert.equal(timestamps.length, 2);
  assert.equal(timestamps[0], timestamps[1]);
  assert.deepEqual(encodings, [
    ["courses", false],
    ["sections", false],
  ]);
  assert.deepEqual((await state(db, id)).slice(0, 5), [3, true, 800, 100, 400]);
  await peer.query(
    "SELECT 1 FROM osu_catalog.course_snapshot_rows WHERE last_seen_run=$1 FOR UPDATE NOWAIT",
    [id],
  );
}
