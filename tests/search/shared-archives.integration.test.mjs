import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import pg from "pg";
import {
  prepareSearchGeneration,
  prepareSearchArtifacts,
} from "../../scripts/search/prepare.mjs";
import { loadPreparedCorpus } from "../../src/lib/search/prepared-corpus.ts";
import { packColdSnapshotChunk } from "../../scripts/catalog/compact_snapshots.mjs";

test(
  "unchanged publications share indexed blocks and prepared search while all historical cursors stay restorable",
  { skip: process.env.CATALOG_DATABASE_TEST !== "1" },
  async () => {
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL }),
      schema = "catalog_manifest_test_" + randomUUID().replaceAll("-", "");
    const query = (sql, args) =>
      c.query(sql.replaceAll("osu_catalog", schema), args);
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
      for (const file of (await readdir(folder))
        .filter((name) => /^\d+.*\.sql$/.test(name))
        .sort())
        await query(await readFile(new URL(file, folder), "utf8"));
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
                /FROM osu_catalog\.(?:course|section)_snapshots WHERE last_seen_run/,
              );
            return query(sql, args);
          },
        };
        await prepareSearchGeneration(worker, snapshot);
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
        10,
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
    } finally {
      await c.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
      await c.end();
    }
  },
);
