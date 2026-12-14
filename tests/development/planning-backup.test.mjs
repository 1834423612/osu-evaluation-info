import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { cluster } from "../../scripts/dev-db/cluster.mjs";
import { backupConnectionEnv } from "../../scripts/user-data/backup-config.mjs";

const available = ["pg_dump", "pg_restore"].every((name) =>
  /PostgreSQL\) 18\./.test(
    spawnSync(name, ["--version"], { encoding: "utf8" }).stdout ?? "",
  ),
);
test(
  "planning backup can be restored independently and never includes sibling schemas",
  { skip: !available || process.platform === "win32" },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), "waho-planning-copy-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const pg = await cluster(root, { reference: true });
    const source = await pg.database();
    const target = await pg.database();
    try {
      await source.db.query(
        "CREATE SCHEMA osu_planning_dev;CREATE TABLE osu_planning_dev.example AS SELECT 7 AS n;CREATE SCHEMA osu_planning_reference_20261212;CREATE TABLE osu_planning_reference_20261212.sibling AS SELECT 8 AS n",
      );
      const archive = join(root, "planning.dump");
      const run = (env) =>
        spawnSync(
          process.execPath,
          ["scripts/planning/database.mjs", "backup", archive, "--apply"],
          {
            env: {
              ...source.env,
              PGPORT: "1",
              PGOPTIONS: "-c bad_option=1",
              ...env,
            },
            encoding: "utf8",
          },
        );
      const failed = run({ PLANNING_SCHEMA: "osu_planning_absent" });
      assert.notEqual(failed.status, 0);
      assert.ok(!failed.stderr.includes(source.env.PGPASSWORD));
      assert.notEqual(
        run({ PLANNING_SCHEMA: "osu_planning_reference_20261212" }).status,
        0,
      );
      assert.ok(!(await readdir(root)).includes("planning.dump"));
      const result = run({});
      assert.equal(result.status, 0, result.stderr);
      assert.equal((await stat(archive)).mode & 0o777, 0o600);
      const original = await readFile(archive);
      assert.notEqual(run({}).status, 0);
      assert.deepEqual(await readFile(archive), original);
      assert.ok(
        !(await readdir(root)).some((name) => name.includes(".partial")),
      );
      const socket = (await target.db.query("SHOW unix_socket_directories"))
        .rows[0].unix_socket_directories;
      execFileSync(
        "pg_restore",
        [
          "--no-owner",
          "--no-privileges",
          "--single-transaction",
          "--exit-on-error",
          "--dbname=" + target.name,
          archive,
        ],
        {
          env: {
            PATH: process.env.PATH,
            LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH,
            ...backupConnectionEnv(target.env.DATABASE_URL),
            PGHOST: socket,
          },
        },
      );
      assert.deepEqual(
        (
          await target.db.query(
            "SELECT n, to_regnamespace('osu_planning_reference_20261212') IS NULL AS isolated FROM osu_planning_dev.example",
          )
        ).rows,
        [{ n: 7, isolated: true }],
      );
    } finally {
      await source.db.end();
      await target.db.end();
      await pg.stop();
    }
  },
);
