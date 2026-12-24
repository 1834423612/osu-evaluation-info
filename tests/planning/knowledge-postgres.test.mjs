import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { cluster } from "../../scripts/dev-db/cluster.mjs";
import { backupConnectionEnv } from "../../scripts/user-data/backup-config.mjs";
import {
  initialize,
  exercise,
} from "../../scripts/planning/knowledge/rehearse.mjs";
import {
  publish,
  rollback,
  verifyRelease,
} from "../../scripts/planning/knowledge/release.mjs";
import { searchKnowledge } from "../../src/lib/planning/knowledge-http.ts";
import { planningTable as t } from "../../src/lib/planning/namespace.ts";
test(
  "K09 and K12 concurrent CAS and independent PostgreSQL 18 restore",
  { skip: process.env.KNOWLEDGE_PG18_TEST !== "1" },
  async (tcase) => {
    const root = await mkdtemp(join(tmpdir(), "waho-knowledge-"));
    let pg;
    tcase.after(async () => {
      await pg?.stop();
      await rm(root, { recursive: true, force: true });
    });
    pg = await cluster(root, { reference: true });
    const primary = await pg.database();
    const second = await pg.database(primary.name);
    const target = await pg.database();
    try {
      await initialize(primary.db);
      const { releaseId } = await exercise(primary.db);
      const binding = {
        previous: releaseId,
        referenceEdition: "TEST-edition",
        catalogPublication: "TEST-catalog",
        asOf: "2026-01-01T00:00:00Z",
      };
      const results = await Promise.allSettled([
        publish(primary.db, binding, 3),
        publish(second.db, { ...binding, catalogPublication: "catalog-v2" }, 3),
      ]);
      assert.equal(
        results.filter((row) => row.status === "fulfilled").length,
        1,
      );
      assert.match(
        results.find((row) => row.status === "rejected").reason.message,
        /Stale revision/,
      );
      const archive = join(root, "knowledge.dump");
      execFileSync(
        process.execPath,
        ["scripts/planning/database.mjs", "backup", archive, "--apply"],
        { env: primary.env, stdio: "ignore" },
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
          stdio: "ignore",
        },
      );
      await verifyRelease(target.db, releaseId);
      const { scope } = JSON.parse(
        await readFile(
          new URL("./knowledge/registry.json", import.meta.url),
          "utf8",
        ),
      );
      const query = { ...scope, term: "SP2027" };
      const live = await searchKnowledge(primary.db, query);
      const restored = await searchKnowledge(target.db, query);
      assert.ok(live.items.some((item) => item.kind === "workload"));
      assert.deepEqual(
        restored.items,
        live.items.filter((item) => item.kind !== "workload"),
      );
      await rollback(
        target.db,
        releaseId,
        4,
        { ...binding, referenceEdition: "changed" },
        "incompatible rollback",
      );
      assert.equal(
        (
          await target.db.query(
            "SELECT release_id FROM " + t("knowledge_active"),
          )
        ).rows[0].release_id,
        null,
      );
    } finally {
      await Promise.all([primary.db.end(), second.db.end(), target.db.end()]);
    }
  },
);
