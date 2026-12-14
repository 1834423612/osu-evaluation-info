import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

// The other RMP integration checks may use a read-only copy of a live dataset.
// This check executes DDL and destructive statements, so never connect to it.
test("RMP source retention preserves raw records", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const migration = await readFile(
    new URL("../../db/schemas/rmp-library.sql", import.meta.url),
    "utf8",
  );
  await db.exec(`
    CREATE SCHEMA osu_rmp;
    CREATE TABLE osu_rmp.professor(id bigint);
    CREATE TABLE osu_rmp.professor_school(id bigint);
    CREATE TABLE osu_rmp.review(professor_id bigint,class_name text,legacy_id bigint,active boolean);
    CREATE TABLE osu_rmp.app_migration(version text PRIMARY KEY);
    INSERT INTO osu_rmp.professor VALUES(1);
    INSERT INTO osu_rmp.professor_school VALUES(1);
    INSERT INTO osu_rmp.review VALUES(1,'MATH1151',1,true);
  `);
  // Existing source rows and safeguards survive both install and reapplication.
  await db.exec(migration);
  await db.exec(migration);
  assert.deepEqual(
    (await db.query("SELECT version FROM osu_rmp.app_migration")).rows,
    [{ version: "rmp-library-v1" }],
  );
  for (const table of ["professor", "professor_school", "review"]) {
    await t.test(`protect ${table} from row and bulk deletion`, async () => {
      for (const command of ["DELETE FROM", "TRUNCATE"]) {
        await assert.rejects(
          db.query(`${command} osu_rmp.${table}`),
          /PERMANENT_ARCHIVE/,
        );
      }
      assert.equal(
        (await db.query(`SELECT count(*)::int n FROM osu_rmp.${table}`)).rows[0]
          .n,
        1,
      );
    });
  }
  await db.query("UPDATE osu_rmp.review SET active=false WHERE legacy_id=1");
  assert.deepEqual(
    (await db.query("SELECT class_name,active FROM osu_rmp.review")).rows,
    [{ class_name: "MATH1151", active: false }],
  );
});
