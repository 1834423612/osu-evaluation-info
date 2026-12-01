import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomInt } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import pg from "pg";
import {
  prepareSearchGeneration,
  prepareSearchArtifacts,
} from "../../scripts/search/prepare.mjs";
import { readSearchPublication } from "../../src/lib/search/publication.ts";
import { loadPreparedCorpus } from "../../src/lib/search/prepared-corpus.ts";
import { packColdSnapshotChunk } from "../../scripts/catalog/compact_snapshots.mjs";

test(
  "unchanged publications share indexed blocks and prepared search while all historical cursors stay restorable",
  { skip: process.env.CATALOG_DATABASE_TEST !== "1" },
  async () => {
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL }),
      schema = "catalog_manifest_test_" + randomUUID().replaceAll("-", "");
    const lockKey = randomInt(1000000000, 2000000000);
    const query = (sql, args) =>
      c.query(
        sql.replaceAll("osu_catalog", schema),
        sql.includes("advisory_") ? [lockKey] : args,
      );

    const db = { query };
    await c.connect();
    try {
      await query(
        await readFile(
          new URL("../../db/schemas/catalog.sql", import.meta.url),
          "utf8",
        ),
      );
      const folder = new URL("../../db/migrations/catalog/", import.meta.url);
      const migrations = (await readdir(folder))
        .filter((name) => /^\d+.*\.sql$/.test(name))
        .sort();
      const apply = async (file) =>
        query(await readFile(new URL(file, folder), "utf8"));
      for (const file of migrations.filter((file) => parseInt(file, 10) <= 11))
        await apply(file);
      const snapshots = [];
      for (let i = 0; i < 7; i++) {
        const run = randomUUID(),
          snapshotAt = new Date(Date.UTC(2026, 0, i + 1)).toISOString(),
          term = "1268";
        const title = i === 6 ? "Geometry" : "Algebra";
        const snapshot = {
          run,
          term,
          terms: [{ code: term, label: "Autumn" }],
          snapshotAt,
        };
        snapshots.push(snapshot);
        await query(
          "INSERT INTO osu_catalog.sync_runs(id,status,terms,started_at,completed_at) VALUES($1,'complete','[\"1268\"]',$2,$2)",
          [run, snapshotAt],
        );
        await query("INSERT INTO osu_catalog.snapshot_versions VALUES($1,$2)", [
          run,
          snapshotAt,
        ]);
        await query(
          `INSERT INTO osu_catalog.course_snapshot_rows VALUES('1268','1','1','COL','MATH','1151',$3,'',NULL,$2,$1,
        osu_catalog.intern_snapshot_payload(jsonb_build_object('subject','MATH','title',$3::text,'courseId','1','catalogNumber','1151','campusCode','COL')))`,
          [run, snapshotAt, title],
        );
        await query(
          `INSERT INTO osu_catalog.section_snapshot_rows VALUES('1268','100','1','1','COL','MATH','1151',NULL,$2,$1,
        osu_catalog.intern_snapshot_payload('{"courseId":"1","classNumber":"100","termCode":"1268","section":"001","meetings":[]}'))`,
          [run, snapshotAt],
        );
        // On identical input the maintenance worker must reuse the existing manifest.
        const worker = {
          query: (sql, args) => {
            if (i > 0 && i < 6)
              assert.doesNotMatch(
                sql,
                /FROM osu_catalog\.(?:course|section)_snapshots WHERE last_seen_run|SELECT payload,digest/,
              );
            return query(sql, args);
          },
        };
        await prepareSearchGeneration(worker, snapshot);
        if (i === 0) {
          assert.equal((await loadPreparedCorpus(db, snapshot)).run, run);
          const before = (
            await query("SELECT digest,parts FROM osu_catalog.search_artifacts")
          ).rows;
          for (const file of migrations.filter(
            (file) => parseInt(file, 10) > 11,
          ))
            await apply(file);
          const upgrade = {
            query(sql, args) {
              assert.doesNotMatch(
                sql,
                /FROM osu_catalog\.(?:course|section)_snapshots WHERE last_seen_run/,
              );
              return query(sql, args);
            },
          };
          assert.equal((await prepareSearchArtifacts(upgrade)).built, 1);
          assert.deepEqual(
            (
              await query(
                "SELECT digest,parts FROM osu_catalog.search_artifacts",
              )
            ).rows,
            before,
          );
        }
        while (await packColdSnapshotChunk(db)) {}
      }
      assert.equal(
        (await query("SELECT count(*)::int n FROM osu_catalog.archive_blocks"))
          .rows[0].n,
        2,
      );
      assert.equal(
        (
          await query(
            "SELECT count(*)::int n FROM osu_catalog.archive_observations",
          )
        ).rows[0].n,
        8,
      );
      assert.equal(
        (
          await query(
            "SELECT count(DISTINCT digest)::int n FROM osu_catalog.search_artifacts",
          )
        ).rows[0].n,
        2,
      );
      for (const [i, snapshot] of snapshots.entries()) {
        const restored = await loadPreparedCorpus(db, snapshot);
        assert.equal(restored.run, snapshot.run);
        assert.equal(
          restored.engine.search(i === 6 ? "Geometry" : "Algebra").hits.length,
          1,
        );
        assert.equal(
          (
            await query(
              "SELECT fetched_at FROM osu_catalog.section_snapshots WHERE last_seen_run=$1",
              [snapshot.run],
            )
          ).rows[0].fetched_at.toISOString(),
          snapshot.snapshotAt,
        );
      }
      assert.equal((await readSearchPublication(db)).run, snapshots.at(-1).run);
      const pinned = await readSearchPublication(db, "1268", snapshots[0].run);
      assert.equal(pinned.run, snapshots[0].run);
      assert.equal(pinned.snapshotAt, snapshots[0].snapshotAt);
      assert.equal(pinned.terms[0].code, "1268");
      await assert.rejects(
        readSearchPublication(db, "1264", snapshots[0].run),
        /unavailable/,
      );
      // Routine checks and unchanged publication reuse never restore a corpus.
      const checks = [];
      const maintenance = {
        query(sql, args) {
          checks.push(sql);
          return query(sql, args);
        },
      };
      assert.deepEqual(await prepareSearchArtifacts(maintenance), {
        built: 0,
        reused: 3,
        pendingHistory: 0,
      });
      assert.ok(
        !checks.some(
          (sql) =>
            sql.includes("pg_try_advisory_lock") ||
            sql.includes("SELECT payload,digest") ||
            sql.startsWith("DELETE"),
        ),
      );
      // Corrupting any part of the manifest or its compressed bytes invalidates
      // the seal. Repair only the selected generation, preserving older pins.
      const latest = snapshots.at(-1);
      const writer = new pg.Client({
        connectionString: process.env.DATABASE_URL,
      });
      await writer.connect();
      try {
        await writer.query("SELECT pg_advisory_lock($1)", [lockKey]);
        assert.equal((await prepareSearchArtifacts(db)).reused, 3);
        await query(
          "UPDATE osu_catalog.search_artifacts SET manifest_seal=NULL WHERE run_id=$1",
          [latest.run],
        );
        await assert.rejects(
          prepareSearchArtifacts(db),
          /maintenance operation/,
        );
        assert.ok(await loadPreparedCorpus(db, latest));
      } finally {
        await writer.end();
      }
      assert.equal((await prepareSearchArtifacts(db)).built, 1);
      const valid = async () =>
        (
          await query("SELECT osu_catalog.valid_search_manifest($1,$2,1) ok", [
            latest.run,
            latest.term,
          ])
        ).rows[0].ok;
      for (const damage of [
        "UPDATE osu_catalog.search_artifacts SET digest=repeat('0',64) WHERE run_id=$1",
        "UPDATE osu_catalog.search_artifacts SET payload_run=gen_random_uuid() WHERE run_id=$1",
        "UPDATE osu_catalog.search_artifacts SET source_signature=sha256('broken'::bytea) WHERE run_id=$1",
        "UPDATE osu_catalog.search_artifacts SET parts=parts||parts WHERE run_id=$1",
        "UPDATE osu_catalog.search_chunks SET payload='broken'::bytea WHERE digest=(SELECT parts[1] FROM osu_catalog.search_artifacts WHERE run_id=$1)",
        "DELETE FROM osu_catalog.search_chunks WHERE digest=(SELECT parts[1] FROM osu_catalog.search_artifacts WHERE run_id=$1)",
      ]) {
        await query(damage, [latest.run]);
        assert.equal(await valid(), false);
        assert.equal((await prepareSearchArtifacts(db)).built, 1);
        assert.equal(await valid(), true);
        assert.equal(
          (await loadPreparedCorpus(db, latest)).engine.search("Geometry").hits
            .length,
          1,
        );
      }
      const signatures = await query(
        "SELECT DISTINCT osu_catalog.search_input_signature(id,'1268') AS signature FROM osu_catalog.sync_runs",
      );
      assert.equal(signatures.rows.length, 2);
      await query("DELETE FROM osu_catalog.search_artifacts WHERE run_id=$1", [
        snapshots[0].run,
      ]);
      assert.equal(await loadPreparedCorpus(db, snapshots[0]), null);
      assert.equal((await prepareSearchArtifacts(db)).pendingHistory, 0);
      assert.equal(
        (await loadPreparedCorpus(db, snapshots[0])).run,
        snapshots[0].run,
      );
      await assert.rejects(
        query(
          "DELETE FROM osu_catalog.section_snapshot_rows WHERE last_seen_run=$1",
          [snapshots.at(-1).run],
        ),
        /PERMANENT_ARCHIVE/,
      );
      // If cleanup is interrupted, the failed manifest must still schedule
      // its unreferenced chunks for collection on the next routine run.
      const failedRun = randomUUID();
      await query(
        "INSERT INTO osu_catalog.sync_runs(id,status,terms) VALUES($1,'failed','[]')",
        [failedRun],
      );
      await query(
        `WITH block AS (INSERT INTO osu_catalog.search_chunks VALUES
         (sha256('unused'::bytea),'unused'::bytea) RETURNING digest)
         INSERT INTO osu_catalog.search_artifacts(run_id,term_code,format_version,parts,digest,payload_run)
         SELECT $1,'1268',1,ARRAY[digest],encode(digest,'hex'),$1 FROM block`,
        [failedRun],
      );
      await query(`CREATE FUNCTION osu_catalog.interrupt_gc() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'test interruption during chunk cleanup'; END $$;
        CREATE TRIGGER interrupt_gc BEFORE DELETE ON osu_catalog.search_chunks
        FOR EACH ROW EXECUTE FUNCTION osu_catalog.interrupt_gc()`);
      await assert.rejects(
        prepareSearchArtifacts(db),
        /interruption during chunk cleanup/,
      );
      await query("DROP TRIGGER interrupt_gc ON osu_catalog.search_chunks");
      await prepareSearchArtifacts(db);
      assert.equal(
        (
          await query(
            "SELECT FROM osu_catalog.search_artifacts WHERE run_id=$1",
            [failedRun],
          )
        ).rowCount,
        0,
      );
      assert.equal(
        (
          await query(
            "SELECT FROM osu_catalog.search_chunks WHERE digest=sha256('unused'::bytea)",
          )
        ).rowCount,
        0,
      );
      assert.ok(await loadPreparedCorpus(db, latest));
    } finally {
      await c.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
      await c.end();
    }
  },
);
