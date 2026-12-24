import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { materializeWorkload } from "../../../scripts/planning/knowledge/workload.mjs";
import { saveDocument } from "../../../scripts/syllabus/store.mjs";

export async function syntheticArchive(db) {
  const sql = await readFile(
    new URL(
      "../../../db/migrations/syllabus/001-syllabus.sql",
      import.meta.url,
    ),
    "utf8",
  );
  if (db.exec) await db.exec(sql);
  else await db.query(sql);
  const canonical = await readFile(
    new URL(
      "../../../db/migrations/syllabus/004-canonical-archives.sql",
      import.meta.url,
    ),
    "utf8",
  );
  if (db.exec) await db.exec(canonical);
  else await db.query(canonical);
  const entry = {
    code: "SYNTHETIC1",
    termCode: "1272",
    termId: "50000000-1111-4111-8111-000000000001",
    entityId: "50000000-1111-4111-8111-000000000002",
    classNumber: "9001",
    subject: "TEST",
    catalogNumber: "1002.01",
  };
  const snapshotId = "50000000-1111-4111-8111-000000000003";
  const run = "50000000-1111-4111-8111-000000000004";
  await db.query(
    "INSERT INTO osu_syllabus.terms(id,code,name,data) VALUES ($1,$2,'Test','{}')",
    [entry.termId, entry.termCode],
  );
  await db.query(
    "INSERT INTO osu_syllabus.sync_runs(id,status,terms) VALUES ($1,'complete','[]')",
    [run],
  );
  await db.query(
    "INSERT INTO osu_syllabus.entries(code,term_id,entity_id,term_code,subject,catalog_number,class_number,data,fetched_at,last_seen_run) VALUES($1,$2,$3,$4,$5,$6,$7,'{}',now(),$8)",
    [
      entry.code,
      entry.termId,
      entry.entityId,
      entry.termCode,
      entry.subject,
      entry.catalogNumber,
      entry.classNumber,
      run,
    ],
  );
  await saveDocument(db, {
    entry,
    snapshotId,
    components: [{ id: "hours", html: "<p>3 hours per week</p>" }],
  });
  const { content_hash: contentHash } = (
    await db.query(
      "SELECT content_hash FROM osu_syllabus.document_versions WHERE code=$1",
      [entry.code],
    )
  ).rows[0];
  const key = { ...entry, snapshotId, contentHash };
  await assert.rejects(
    materializeWorkload(db, { ...key, classNumber: "9002" }),
    /exact/,
  );
  for (let i = 0; i < 2; i++)
    assert.equal((await materializeWorkload(db, key)).features[0].value, 3);
  return key;
}
