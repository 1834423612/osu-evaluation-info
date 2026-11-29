import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";

test("translation schema upgrades old provider checks idempotently and preserves history", async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE SCHEMA osu_translation;
      CREATE TABLE osu_translation.daily_usage(day date NOT NULL, provider text NOT NULL CHECK(provider IN ('ollama','dict-chrome-ex','clients5','gtx','gateway')), target text NOT NULL, outcome text NOT NULL, requests bigint NOT NULL, input_characters bigint NOT NULL, total_duration_ms bigint NOT NULL, max_duration_ms integer NOT NULL, PRIMARY KEY(day,provider,target,outcome));
      INSERT INTO osu_translation.daily_usage VALUES(CURRENT_DATE,'ollama','en','success',17,34,99,9);`);
    const stateSQL = await readFile(
      new URL("../../db/schemas/translation-state.sql", import.meta.url),
      "utf8",
    );
    // Reproduce the incumbent restrictions before applying the shipped upgrade.
    await db.exec(stateSQL);
    await db.exec(`DELETE FROM osu_translation.provider_state WHERE provider_id LIKE 'bilibili-%';
      DELETE FROM osu_translation.provider_nodes WHERE id LIKE 'bilibili-%';
      ALTER TABLE osu_translation.provider_nodes DROP CONSTRAINT provider_nodes_id_check;
      ALTER TABLE osu_translation.provider_nodes ADD CHECK(id IN ('ollama','dict-chrome-ex','clients5','gtx'));
      ALTER TABLE osu_translation.usage_daily DROP CONSTRAINT usage_daily_provider_check;
      ALTER TABLE osu_translation.usage_daily ADD CHECK(provider IN ('ollama','dict-chrome-ex','clients5','gtx','gateway'));
      ALTER TABLE osu_translation.usage_daily DROP CONSTRAINT usage_daily_provider_source_check;
      ALTER TABLE osu_translation.usage_daily ADD CONSTRAINT usage_daily_check CHECK ((provider='ollama' AND source='server') OR (provider='gateway' AND source='application') OR (provider IN ('dict-chrome-ex','clients5','gtx') AND source='browser_reported'));`);
    for (let pass = 0; pass < 2; pass++)
      for (const file of ["translation.sql", "translation-state.sql"])
        await db.exec(
          await readFile(
            new URL(`../../db/schemas/${file}`, import.meta.url),
            "utf8",
          ),
        );
    const providers = (
      await db.query(
        "SELECT id FROM osu_translation.provider_nodes WHERE execution='server' ORDER BY priority",
      )
    ).rows;
    assert.deepEqual(
      providers.map(({ id }) => id),
      ["bilibili-35b", "bilibili-9b", "ollama"],
    );
    await db.exec(
      `INSERT INTO osu_translation.usage_daily VALUES(CURRENT_DATE,'bilibili-9b','server','zh-CN','success',1,20,15,15)`,
    );
    await db.exec(
      `INSERT INTO osu_translation.daily_usage VALUES(CURRENT_DATE,'bilibili-35b','en','success',1,20,15,15)`,
    );
    assert.equal(
      Number(
        (
          await db.query(
            "SELECT requests FROM osu_translation.daily_usage WHERE provider='ollama'",
          )
        ).rows[0].requests,
      ),
      17,
    );
  } finally {
    await db.close();
  }
});

test("operator updates are durable, versioned and reject stale overwrites before changing inference hints", async () => {
  const { createAcademicGlossaryStore } =
    await import("../../src/lib/translation/glossary-store.ts");
  const db = new PGlite();
  try {
    await db.exec(
      await readFile(
        new URL("../../db/schemas/translation-glossary.sql", import.meta.url),
        "utf8",
      ),
    );
    const store = createAcademicGlossaryStore(db);
    assert.equal((await store.read()).revision, 0);
    const first = await store.replace(
      [{ en: "extra credit", zh: "课程加分" }],
      0,
    );
    assert.equal(first.revision, 1);
    assert.equal(first.version, "academic-v1:1");
    assert.equal(
      (await createAcademicGlossaryStore(db).read()).entries[0].zh,
      "课程加分",
    );
    await assert.rejects(
      store.replace([{ en: "extra credit", zh: "错误覆写" }], 0),
      /changed|revision/i,
    );
    await assert.rejects(
      store.replace([{ en: "extra credit", zh: "<bad>" }], 1),
      /glossary/i,
    );
    assert.equal((await store.read()).revision, 1);
  } finally {
    await db.close();
  }
});
