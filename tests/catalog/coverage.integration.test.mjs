import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { captureCourseChanges } from "../../scripts/catalog/changes.mjs";
import { publishCatalogSnapshot } from "../../scripts/catalog/snapshots.mjs";
import {
  FIND_CATALOG_SNAPSHOT_SQL,
  acceptedCatalogRunSql,
} from "../../src/lib/catalog/snapshot-policy.ts";
import { quarantinePublishedCatalog } from "../../scripts/catalog/recover_snapshot.mjs";

test("publication rejects official coverage collapse and preserves searchable immutable backups", async () => {
  const db = new PGlite();
  const directory = await mkdtemp(join(tmpdir(), "osu-coverage-test-"));
  try {
    await db.exec(
      await readFile(
        new URL("../../db/schemas/catalog.sql", import.meta.url),
        "utf8",
      ),
    );
    const folder = new URL("../../db/migrations/catalog/", import.meta.url);
    for (const file of (await readdir(folder))
      .filter((name) => /^\d+.*\.sql$/.test(name))
      .sort())
      await db.exec(await readFile(new URL(file, folder), "utf8"));
    async function stage(groups, term = "1272") {
      const run = randomUUID(),
        count = groups.reduce((n, group) => n + group[2], 0);
      await db.query(
        "INSERT INTO osu_catalog.sync_runs(id,status,terms,expected_sections) VALUES($1,'running',$2,$3)",
        [run, JSON.stringify([term]), count],
      );
      await db.query(
        "INSERT INTO osu_catalog.snapshot_versions(run_id) VALUES($1)",
        [run],
      );
      await db.query(
        "INSERT INTO osu_catalog.sync_partitions(run_id,partition_key,query,expected_sections,fetched_sections,complete) VALUES($1,'fixture','{}',$2,$2,true)",
        [run, count],
      );
      for (const [campus, subject, size] of groups) {
        if (!size) continue;
        const courseId = String(
          groups.findIndex((g) => g[0] === campus && g[1] === subject) + 1,
        );
        await db.query(
          "INSERT INTO osu_catalog.course_snapshot_rows VALUES($1,$2,'1',$3,$4,'1100','Introduction','','{}',now(),$5)",
          [term, courseId, campus, subject, run],
        );
        await db.query(
          "INSERT INTO osu_catalog.section_snapshot_rows SELECT $1,($2::int*1000+n)::text,$2,'1',$3,$4,'1100','{}',now(),$5 FROM generate_series(1,$6::int) n",
          [term, courseId, campus, subject, run, size],
        );
      }
      return { run, count, term };
    }
    const publish = async (value) => {
      await publishCatalogSnapshot(db, value.run, value.count, value.count);
      await captureCourseChanges(db, value.run, value.term);
    };
    const head = async (term) =>
      (await db.query(FIND_CATALOG_SNAPSHOT_SQL, [term, null])).rows[0]?.id;
    const good = await stage([
      ["COL", "PSYCH", 60],
      ["MNS", "PSYCH", 40],
      ["COL", "MATH", 60],
    ]);
    await publish(good);
    assert.equal(await head("1272"), good.run);
    const collapsed = await stage([
      ["COL", "PSYCH", 25],
      ["COL", "MATH", 60],
    ]);
    // Coverage needs indexed membership only, including sections already in archive blocks.
    await db.exec("BEGIN");
    try {
      const payload = (
        await db.query(
          'SELECT osu_catalog.intern_snapshot_payload(\'{"source":"archived"}\'::jsonb) id',
        )
      ).rows[0].id;
      const block = (
        await db.query(
          "INSERT INTO osu_catalog.archive_blocks(kind,digest) VALUES('section',sha256('archived sections'::bytea)) RETURNING id",
        )
      ).rows[0].id;
      await db.query(
        `INSERT INTO osu_catalog.section_block_members
         SELECT $1,'1272',('9'||n)::text,'2','1','LMA','CHEM','1100',$2
         FROM generate_series(1,24) n`,
        [block, payload],
      );
      await db.query(
        "INSERT INTO osu_catalog.archive_observations VALUES($1,'1272',$2,now())",
        [good.run, block],
      );
      // Existing readers have access to the logical snapshots, not the archive internals.
      await db.exec(`
        CREATE ROLE coverage_legacy_reader;
        GRANT USAGE ON SCHEMA osu_catalog TO coverage_legacy_reader;
        GRANT SELECT ON osu_catalog.sync_runs, osu_catalog.snapshot_versions,
          osu_catalog.section_snapshots TO coverage_legacy_reader;
        SET LOCAL ROLE coverage_legacy_reader;
      `);
      const archived = await db.query(
        `SELECT count(*)::int AS sections FROM osu_catalog.section_snapshots
         WHERE last_seen_run=$1 AND term_code='1272' AND campus_code='LMA'
         AND data='{"source":"archived"}'::jsonb`,
        [good.run],
      );
      assert.equal(archived.rows[0].sections, 24);
      // The fixture is tiny. Ask PostgreSQL for its index path and verify both
      // scope keys reach the hot table before aggregation.
      await db.exec("SET LOCAL enable_seqscan = off");
      const explained = await db.query(
        "EXPLAIN (FORMAT JSON) SELECT * FROM osu_catalog.coverage_regressions($1)",
        [collapsed.run],
      );
      function checkHotScan(plan) {
        assert.notEqual(plan["Relation Name"], "snapshot_payloads");
        if (plan["Relation Name"] === "section_snapshot_rows") {
          const condition = plan["Index Cond"] ?? plan["Recheck Cond"] ?? "";
          assert.match(condition, /last_seen_run/);
          assert.match(condition, /term_code/);
          return 1;
        }
        return (plan.Plans ?? []).reduce(
          (n, child) => n + checkHotScan(child),
          0,
        );
      }
      assert.ok(checkHotScan(explained.rows[0]["QUERY PLAN"][0].Plan) > 0);
      const { rows } = await db.query(
        `SELECT campus_code, subject, previous_sections::int AS prior, candidate_sections::int AS fresh
         FROM osu_catalog.coverage_regressions($1) ORDER BY campus_code, subject`,
        [collapsed.run],
      );
      assert.deepEqual(
        rows.map(({ campus_code, subject, prior, fresh }) => [
          campus_code,
          subject,
          prior,
          fresh,
        ]),
        [
          ["", "", 184, 85],
          ["COL", "", 120, 85],
          ["COL", "PSYCH", 60, 25],
          ["LMA", "", 24, 0],
          ["LMA", "CHEM", 24, 0],
          ["MNS", "", 40, 0],
          ["MNS", "PSYCH", 40, 0],
        ],
      );
    } finally {
      await db.exec("ROLLBACK");
    }
    await assert.rejects(publish(collapsed), /CATALOG_COVERAGE_REGRESSION/);
    assert.equal(await head("1272"), good.run);
    assert.equal(
      (
        await db.query("SELECT status FROM osu_catalog.sync_runs WHERE id=$1", [
          collapsed.run,
        ])
      ).rows[0].status,
      "running",
    );
    assert.equal(
      (
        await db.query(
          "SELECT published_at FROM osu_catalog.snapshot_versions WHERE run_id=$1",
          [collapsed.run],
        )
      ).rows[0].published_at,
      null,
    );
    // Legacy imports could contain an empty campus or subject. A total at the
    // next level must not absorb those values when sections move elsewhere.
    await db.exec("BEGIN");
    try {
      const shifted = await stage([
        ["COL", "PSYCH", 90],
        ["MNS", "PSYCH", 40],
        ["COL", "MATH", 90],
      ]);
      for (const [run, size] of [
        [good.run, 40],
        [shifted.run, 10],
      ]) {
        await db.query(
          `INSERT INTO osu_catalog.section_snapshot_rows
           SELECT '1272',(90000+n)::text,'9','1','','SUB'||(n%5),'1100','{}'::jsonb,now(),$1::uuid
           FROM generate_series(1,$2::int) n
           UNION ALL
           SELECT '1272',(80000+n)::text,'9','1','COL','','1100','{}'::jsonb,now(),$1::uuid
           FROM generate_series(1,$2::int) n`,
          [run, size],
        );
      }
      const losses = await db.query(
        `SELECT campus_code,subject,previous_sections::int prior,candidate_sections::int fresh
         FROM osu_catalog.coverage_regressions($1) ORDER BY campus_code,subject`,
        [shifted.run],
      );
      assert.deepEqual(losses.rows, [
        { campus_code: "", subject: "", prior: 40, fresh: 10 },
        { campus_code: "COL", subject: "", prior: 40, fresh: 10 },
      ]);
      await assert.rejects(
        db.query(
          "UPDATE osu_catalog.snapshot_versions SET published_at=now() WHERE run_id=$1",
          [shifted.run],
        ),
        /CATALOG_COVERAGE_REGRESSION/,
      );
    } finally {
      await db.exec("ROLLBACK");
    }
    await db.exec("BEGIN");
    try {
      const prior = await stage([["COL", "HIST", 100]], "1274");
      await db.query(
        "UPDATE osu_catalog.sync_runs SET status='complete' WHERE id=$1",
        [prior.run],
      );
      await db.query(
        "UPDATE osu_catalog.snapshot_versions SET published_at=now() WHERE run_id=$1",
        [prior.run],
      );
      const fresh = await stage([["COL", "HIST", 101]], "1274");
      const addBlank = (run, size, offset) =>
        db.query(
          `INSERT INTO osu_catalog.section_snapshot_rows
         SELECT '1274',($3::int+n)::text,'1','1','COL','','1100','{}',now(),$1
         FROM generate_series(1,$2::int) n`,
          [run, size, offset],
        );
      const compareBlank = () =>
        db.query(
          "SELECT previous_sections::int prior, candidate_sections::int fresh FROM osu_catalog.coverage_regressions($1)",
          [fresh.run],
        );
      await addBlank(prior.run, 1, 5000);
      assert.deepEqual((await compareBlank()).rows, []);
      await addBlank(prior.run, 17, 5100);
      await addBlank(fresh.run, 4, 5000);
      assert.deepEqual((await compareBlank()).rows, [{ prior: 18, fresh: 4 }]);
    } finally {
      await db.exec("ROLLBACK");
    }
    // Equal totals must not hide a single subject/campus disappearing.
    const replaced = await stage([
      ["COL", "PSYCH", 20],
      ["MNS", "PSYCH", 40],
      ["COL", "MATH", 100],
    ]);
    await assert.rejects(publish(replaced), /CATALOG_COVERAGE_REGRESSION/);
    const normal = await stage([
      ["COL", "PSYCH", 58],
      ["MNS", "PSYCH", 39],
      ["COL", "MATH", 59],
    ]);
    await publish(normal);
    assert.equal(await head("1272"), normal.run);
    const newTerm = await stage([["COL", "PSYCH", 2]], "1274");
    await publish(newTerm);
    assert.equal(await head("1274"), newTerm.run);
    // Simulate a degraded publication made before migration 7 was installed.
    const legacy = await stage([
      ["COL", "PSYCH", 25],
      ["COL", "MATH", 20],
    ]);
    await db.exec(
      "ALTER TABLE osu_catalog.snapshot_versions DISABLE TRIGGER catalog_publication_coverage",
    );
    await publish(legacy);
    await db.exec(
      "ALTER TABLE osu_catalog.snapshot_versions ENABLE TRIGGER catalog_publication_coverage",
    );
    const planned = await quarantinePublishedCatalog(db, legacy.run);
    assert.equal(planned.apply, false);
    assert.equal(await head("1272"), legacy.run);
    await assert.rejects(
      quarantinePublishedCatalog(db, legacy.run, { apply: true }),
      /backup/,
    );
    const backup = join(directory, "recovery.json");
    await quarantinePublishedCatalog(db, legacy.run, { apply: true, backup });
    assert.equal(
      JSON.parse(await readFile(backup, "utf8")).target.id,
      legacy.run,
    );
    assert.equal(await head("1272"), normal.run);
    await assert.rejects(quarantinePublishedCatalog(db, normal.run), /healthy/);
    assert.equal(
      (
        await db.query(
          `SELECT count(*)::int n FROM osu_catalog.change_batches b WHERE b.run_id=$1 AND ${acceptedCatalogRunSql("b.run_id")}`,
          [legacy.run],
        )
      ).rows[0].n,
      0,
    );
    assert.equal(
      (
        await db.query(
          `SELECT count(*)::int n FROM osu_catalog.course_changes e WHERE e.run_id=$1 AND ${acceptedCatalogRunSql("e.run_id")}`,
          [legacy.run],
        )
      ).rows[0].n,
      0,
    );
    assert.equal(
      (
        await db.query(
          `SELECT count(*)::int n FROM osu_catalog.change_batches b WHERE b.run_id=$1 AND ${acceptedCatalogRunSql("b.run_id")}`,
          [normal.run],
        )
      ).rows[0].n,
      1,
    );
    await assert.rejects(
      db.query(
        "UPDATE osu_catalog.section_snapshot_rows SET data='{}' WHERE last_seen_run=$1",
        [legacy.run],
      ),
      /PERMANENT_ARCHIVE/,
    );
    await assert.rejects(
      db.query(
        "DELETE FROM osu_catalog.course_snapshot_rows WHERE last_seen_run=$1",
        [legacy.run],
      ),
      /PERMANENT_ARCHIVE/,
    );
  } finally {
    await db.close();
    await rm(directory, { recursive: true, force: true });
  }
});
