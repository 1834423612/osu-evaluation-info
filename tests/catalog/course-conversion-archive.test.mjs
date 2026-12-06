import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

test("conversion archive preserves immutable editions, verifies every byte, and restores an exact backup", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const apiFile = new URL(
    "../../scripts/catalog/course-conversion-archive.mjs",
    import.meta.url,
  );
  assert.ok(
    await readFile(apiFile).catch(() => null),
    "isolated conversion archive utility exists",
  );
  const api = await import(apiFile);
  const config = {
    DATABASE_URL: "shared",
    COURSE_CONVERSION_DEV_DATABASE_URL: "isolated",
  };
  assert.equal(api.archiveDatabaseUrl("restore", false, config), "isolated");
  assert.equal(api.archiveDatabaseUrl("import", true, config), "shared");
  assert.equal(
    api.archiveDatabaseUrl("verify", false, { DATABASE_URL: "shared" }),
    "shared",
  );
  assert.throws(
    () => api.archiveDatabaseUrl("restore", false, { DATABASE_URL: "shared" }),
    /development write/,
  );
  const pdf = Buffer.from("%PDF-1.7\nexample\n%%EOF\n");
  const edition = (value) => {
    const jsonl = Buffer.from(
      JSON.stringify({ group: "p3-1", page: 3, relation: value }) + "\n",
    );
    const manifest = Buffer.from(
      JSON.stringify(
        {
          schemaVersion: 1,
          sourceSha256: hash(pdf),
          datasetSha256: hash(jsonl),
          pageCount: 3,
          rowCount: 1,
          groupCount: 1,
        },
        null,
        2,
      ) + "\n",
    );
    return { pdf, jsonl, manifest };
  };
  const pins = ({ pdf, jsonl, manifest }) => ({
    sourceSha256: hash(pdf),
    datasetSha256: hash(jsonl),
    manifestSha256: hash(manifest),
  });
  const first = edition("listed"),
    second = edition("partial");
  await assert.rejects(
    api.importEdition(
      db,
      { ...first, pdf: Buffer.from("invalid") },
      pins(first),
    ),
    /PDF|digest/,
  );
  assert.equal(
    (
      await db.query(
        "SELECT to_regclass('osu_catalog.course_conversion_edition')::text existing",
      )
    ).rows[0].existing,
    null,
  );
  assert.equal(
    (await api.importEdition(db, first, pins(first))).status,
    "inserted",
  );
  assert.equal(
    (await api.importEdition(db, first, pins(first))).status,
    "existing",
  );
  assert.equal(
    (await api.importEdition(db, second, pins(second))).status,
    "inserted",
  );
  const changed = {
    ...first,
    manifest: Buffer.from(first.manifest.toString() + "\n"),
  };
  await assert.rejects(
    api.importEdition(db, changed, pins(changed)),
    /manifest/i,
  );
  assert.equal(
    (
      await db.query(
        "SELECT count(*)::int n FROM osu_catalog.course_conversion_edition",
      )
    ).rows[0].n,
    2,
  );
  assert.deepEqual((await api.readEdition(db, pins(first))).jsonl, first.jsonl);
  assert.deepEqual(
    (await api.readEdition(db, pins(second))).manifest,
    second.manifest,
  );
  await assert.rejects(
    api.readEdition(db, { ...pins(first), datasetSha256: "f".repeat(64) }),
    /missing/,
  );
  await assert.rejects(
    db.query(
      "UPDATE osu_catalog.course_conversion_edition SET imported_at=now()",
    ),
    /immutable/i,
  );
  await assert.rejects(
    db.query("DELETE FROM osu_catalog.course_conversion_edition"),
    /immutable/i,
  );
  await assert.rejects(
    db.query("TRUNCATE osu_catalog.course_conversion_edition"),
    /immutable/i,
  );
  const directory = await mkdtemp(join(tmpdir(), "conversion-backup-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const backup = join(directory, "edition");
  await api.backupEdition(db, pins(first), backup);
  await assert.rejects(api.backupEdition(db, pins(first), backup), /exist/i);
  const restored = new PGlite();
  t.after(() => restored.close());
  assert.equal(
    (
      await api.importEdition(
        restored,
        await api.readBackup(backup),
        pins(first),
      )
    ).status,
    "inserted",
  );
  const roundtrip = await api.readEdition(restored, pins(first));
  for (const key of ["pdf", "jsonl", "manifest"])
    assert.deepEqual(roundtrip[key], first[key]);
});
