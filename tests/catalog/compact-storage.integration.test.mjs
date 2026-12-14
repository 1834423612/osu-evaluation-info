import assert from "node:assert/strict";
import { catalogTestUrl } from "./test-database.mjs";
import { randomInt, randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import pg from "pg";
import {
  compactSnapshotChunk,
  packColdSnapshotChunk,
} from "../../scripts/catalog/compact_snapshots.mjs";

test(
  "legacy payload compaction preserves every observation, dependent view and archive guard across restarts",
  { skip: process.env.CATALOG_DATABASE_TEST !== "1" },
  async () => {
    const client = new pg.Client({
      connectionString: catalogTestUrl(),
    });
    const schema = "catalog_compact_test_" + randomUUID().replaceAll("-", "");
    const lockKey = randomInt(1_000_000_000, 2_000_000_000);
    const query = (sql, values) =>
      client.query(
        sql.replaceAll("osu_catalog", schema),
        sql.includes("pg_try_advisory_xact_lock") ? [lockKey] : values,
      );
    const apply = async (path) =>
      query(await readFile(new URL("../../" + path, import.meta.url), "utf8"));
    await client.connect();
    try {
      await apply("db/schemas/catalog.sql");
      for (const file of [
        "002-versioned-snapshots",
        "003-permanent-archive",
        "004-term-archives",
        "005-course-changes",
      ])
        await apply("db/migrations/catalog/" + file + ".sql");
      for (const day of [1, 2]) {
        const run = randomUUID();
        await query(
          "INSERT INTO osu_catalog.sync_runs(id,status,terms,completed_at) VALUES($1,'complete','[\"1268\"]',now())",
          [run],
        );
        await query(
          "INSERT INTO osu_catalog.snapshot_versions VALUES($1,now())",
          [run],
        );
        await query(
          `INSERT INTO osu_catalog.course_snapshots VALUES('1268','1','1','COL','MATH','1100','Algebra','Description','{"term":"Autumn 2026"}',now(),$1)`,
          [run],
        );
        await query(
          `INSERT INTO osu_catalog.section_snapshots
        SELECT '1268',n::text,'1','1','COL','MATH','1100',jsonb_build_object('classNumber',n,'room',CASE WHEN n=2 THEN $2 ELSE 101 END),now(),$1
        FROM generate_series(1,3) n`,
          [run, day],
        );
      }
      await query(
        "CREATE VIEW osu_catalog.section_rooms AS SELECT last_seen_run,class_number,data->'room' room FROM osu_catalog.section_snapshots",
      );
      const read = async () => {
        const result = [];
        for (const table of [
          "course_snapshots",
          "section_snapshots",
          "section_rooms",
          "term_archives",
        ])
          result.push(
            (
              await query(
                `SELECT to_jsonb(r) AS row FROM osu_catalog.${table} r ORDER BY to_jsonb(r)::text`,
              )
            ).rows,
          );
        return result;
      };
      const before = await read();
      await apply("db/migrations/catalog/008-shared-snapshot-payloads.sql");
      for (let i = 0; i < 2; i++) await compactSnapshotChunk({ query }, 1);
      assert.deepEqual(await read(), before);
      while (await compactSnapshotChunk({ query }, 2)) {}
      assert.deepEqual(await read(), before);
      assert.equal(
        (
          await query(
            "SELECT count(*)::int n FROM osu_catalog.snapshot_payloads",
          )
        ).rows[0].n,
        5,
      );
      await assert.rejects(
        query(
          "UPDATE osu_catalog.section_snapshot_rows SET class_number='999'",
        ),
        /PERMANENT_ARCHIVE/,
      );
      await assert.rejects(
        query("DELETE FROM osu_catalog.course_snapshot_rows"),
        /PERMANENT_ARCHIVE/,
      );
      await assert.rejects(
        query("UPDATE osu_catalog.snapshot_payloads SET data='{}'"),
        /append-only/,
      );
    } finally {
      await client.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
      await client.end();
    }
  },
);

test(
  "interleaved terms retain three accepted hot generations and promote a packed fallback after quarantine",
  { skip: process.env.CATALOG_DATABASE_TEST !== "1" },
  async () => {
    const connectionString = catalogTestUrl();
    const client = new pg.Client({ connectionString });
    const observer = new pg.Client({
      connectionString,
      statement_timeout: 2000,
    });
    const schema = "catalog_tiers_test_" + randomUUID().replaceAll("-", "");
    const lockKey = randomInt(1_000_000_000, 2_000_000_000);
    const query = (sql, args) =>
      client.query(
        sql.replaceAll("osu_catalog", schema),
        sql.includes("pg_try_advisory_xact_lock") ? [lockKey] : args,
      );
    await Promise.all([client.connect(), observer.connect()]);
    try {
      const folder = new URL("../../db/migrations/catalog/", import.meta.url);
      await query(
        await readFile(
          new URL("../../db/schemas/catalog.sql", import.meta.url),
          "utf8",
        ),
      );
      for (const file of (await readdir(folder))
        .filter((f) => f.endsWith(".sql"))
        .sort())
        await query(await readFile(new URL(file, folder), "utf8"));

      const runs = [];
      for (const [i, [status, terms]] of [
        ["complete", ["1262", "1268"]],
        ["complete", ["1262", "1268"]],
        ["failed", ["1268"]],
        ["complete", ["1268"]],
        ["complete", ["1268"]],
        ["complete", ["1262"]],
        ["complete", ["1268"]],
      ].entries()) {
        const id = randomUUID(),
          stamp = `2025-01-0${i + 1}T12:00:00.123456Z`;
        runs.push(id);
        await query(
          "INSERT INTO osu_catalog.sync_runs(id,status,terms,started_at,completed_at) VALUES($1,$2,$3,$4,$4)",
          [id, status, JSON.stringify(terms), stamp],
        );
        await query("INSERT INTO osu_catalog.snapshot_versions VALUES($1,$2)", [
          id,
          stamp,
        ]);
        for (const term of terms) {
          await query(
            `INSERT INTO osu_catalog.course_snapshot_rows VALUES($1,'1','1','COL','MATH','1100','Title','Description',NULL,$2,$3,osu_catalog.intern_snapshot_payload('{"k":[1,null]}'))`,
            [term, stamp, id],
          );
          await query(
            `INSERT INTO osu_catalog.section_snapshot_rows SELECT $1,n::text,'1','1','COL','MATH','1100',NULL,$2::timestamptz + n * interval '0.000001 second',$3,osu_catalog.intern_snapshot_payload(jsonb_build_object('classNumber',n)) FROM generate_series(1,3) n`,
            [term, stamp, id],
          );
        }
      }
      // PostgreSQL serializes timestamps at full precision before node-postgres sees them.
      const logicalRows = async () =>
        (
          await observer.query(
            ["course", "section"]
              .map(
                (source) =>
                  `SELECT to_jsonb(r)::text AS row FROM ${schema}.${source}_snapshots r`,
              )
              .join(" UNION ALL ") + " ORDER BY row",
          )
        ).rows;
      const before = await logicalRows();
      const hot = async (source, term) =>
        (
          await query(
            `SELECT DISTINCT last_seen_run FROM osu_catalog.${source}_snapshot_rows WHERE term_code=$1 ORDER BY 1`,
            [term],
          )
        ).rows.map((r) => r.last_seen_run);
      let sampledInFlight = false;
      const worker = {
        query: async (sql, args) => {
          if (sql === "COMMIT" && !sampledInFlight) {
            // This connection has moved a page but has not committed. A reader
            // must still see every row once, and a competing writer must yield.
            assert.deepEqual(await logicalRows(), before);
            const lock = await observer.query(
              "SELECT pg_try_advisory_xact_lock($1) locked",
              [lockKey],
            );
            assert.equal(lock.rows[0].locked, false);
            sampledInFlight = true;
          }
          return query(sql, args);
        },
      };
      const maintain = async () => {
        let hint;
        do {
          hint = await packColdSnapshotChunk(worker, 2, hint);
          assert.deepEqual(await logicalRows(), before);
        } while (hint);
      };
      await maintain();
      assert.ok(sampledInFlight);
      for (const source of ["course", "section"]) {
        assert.deepEqual(
          await hot(source, "1262"),
          [runs[0], runs[1], runs[5]].sort(),
        );
        assert.deepEqual(
          await hot(source, "1268"),
          [runs[3], runs[4], runs[6]].sort(),
        );
      }
      await assert.rejects(
        query("DELETE FROM osu_catalog.archive_observations"),
        /PERMANENT_ARCHIVE|append-only/,
      );
      await query(
        "UPDATE osu_catalog.sync_runs SET status='failed' WHERE id=$1",
        [runs[6]],
      );
      await maintain();
      for (const source of ["course", "section"])
        assert.deepEqual(
          await hot(source, "1268"),
          [runs[1], runs[3], runs[4]].sort(),
        );

      // A competing writer can enter between chunks and excludes both kinds of maintenance.
      await observer.query("SELECT pg_advisory_lock($1)", [lockKey]);
      try {
        for (const work of [compactSnapshotChunk, packColdSnapshotChunk])
          await assert.rejects(
            work({ query }),
            (error) => error.code === "CATALOG_LOCK_BUSY",
          );
      } finally {
        await observer.query("SELECT pg_advisory_unlock($1)", [lockKey]);
      }
    } finally {
      await observer.end();
      await client.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
      await client.end();
    }
  },
);
