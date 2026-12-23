import { readFile } from "node:fs/promises";
import {
  parseSyncOptions,
  syncSyllabus,
} from "../../scripts/syllabus/sync.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { saveDocument } from "../../scripts/syllabus/store.mjs";
import { normalizeDocument } from "../../src/lib/syllabus/normalize.ts";
import { documentFixture, state, rawEntry, envelope } from "./fixtures.mjs";

test("the archive rechecks random editor IDs without inserting a new version and retains real text updates", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`CREATE SCHEMA osu_syllabus;
    CREATE TABLE osu_syllabus.entries(code text,term_id uuid,entity_id uuid,term_code text,subject text,catalog_number text,class_number text);
    CREATE TABLE osu_syllabus.document_versions(code text,snapshot_id uuid,content_hash text,data jsonb,checked_at timestamptz DEFAULT now(),PRIMARY KEY(code,snapshot_id,content_hash));`);
  const document = normalizeDocument(documentFixture(), "example123");
  const entry = document.entry;
  await db.query(
    "INSERT INTO osu_syllabus.entries VALUES($1,$2,$3,$4,$5,$6,$7)",
    [
      entry.code,
      entry.termId,
      entry.entityId,
      entry.termCode,
      entry.subject,
      entry.catalogNumber,
      entry.classNumber,
    ],
  );
  const client = {
    query: async (sql, values) => {
      const result = await db.query(sql, values);
      return { ...result, rowCount: result.rows.length };
    },
  };
  const withEditor = (id, text = "Exam 40%") => ({
    ...document,
    components: [
      {
        ...document.components[0],
        html: `<div id="editor-0.${id}"><p>${text}</p></div>`,
        officialHtml: `<div id="editor-0.${id}"><p>${text}</p></div>`,
      },
    ],
  });
  await saveDocument(client, withEditor("123"));
  await saveDocument(client, withEditor("987"));
  assert.equal(
    (
      await db.query(
        "SELECT count(*)::int AS count FROM osu_syllabus.document_versions",
      )
    ).rows[0].count,
    1,
  );
  await saveDocument(client, withEditor("987", "Exam 50%"));
  const archived = (
    await db.query(
      "SELECT data FROM osu_syllabus.document_versions ORDER BY data->'components'->0->>'html'",
    )
  ).rows;
  assert.equal(archived.length, 2);
  assert.match(archived[0].data.components[0].html, /Exam 40%/);
  assert.match(archived[1].data.components[0].html, /Exam 50%/);
});

test("a moving syllabus index restarts once without mixing runs or replacing a complete publication on repeated drift", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  for (const name of [
    "001-syllabus.sql",
    "003-permanent-archive.sql",
    "004-canonical-archives.sql",
    "005-document-refresh.sql",
  ])
    await db.exec(
      await readFile(
        new URL("../../db/migrations/syllabus/" + name, import.meta.url),
        "utf8",
      ),
    );
  const createClient = () => ({
    connect: async () => {},
    end: async () => {},
    query: async (sql, args) => {
      const result = await db.query(sql, args);
      return { ...result, rowCount: result.rows.length || result.affectedRows };
    },
  });
  const pages = [];
  const checked = [];
  const second = {
    ...rawEntry,
    code: "example456",
    title: "ART 2000 15116",
    entity_id: crypto.randomUUID(),
  };
  let sweeps = 0;
  const fetcher = async (url) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith("app-state")) {
      sweeps++;
      return Response.json(state);
    }
    if (pathname.endsWith("doc-library-search")) {
      const page = Number(searchParams.get("page"));
      pages.push(page);
      return Response.json(
        envelope([page ? second : rawEntry], {
          total: page && sweeps !== 2 ? 3 : 2,
          returned: 1,
          page,
          page_size: 1,
        }),
      );
    }
    const code = searchParams.get("code");
    checked.push(code);
    return Response.json(
      documentFixture(code === second.code ? second : rawEntry),
    );
  };
  const run = (args) =>
    syncSyllabus(parseSyncOptions(args), { createClient, fetcher });
  const heads = async () =>
    (
      await db.query(
        "SELECT run_id,expected_count FROM osu_syllabus.index_heads",
      )
    ).rows;
  await run(["--new-run"]);
  assert.deepEqual(pages, [0, 1, 0, 1]);
  assert.deepEqual(checked.sort(), [rawEntry.code, second.code]);
  const published = await heads();
  assert.equal(published.length, 1);
  assert.equal(published[0].expected_count, 2);
  const evidence =
    await db.query(`SELECT status,count(*)::int n FROM osu_syllabus.sync_runs r
    JOIN osu_syllabus.entry_observations o ON o.run_id=r.id GROUP BY status ORDER BY status`);
  assert.deepEqual(evidence.rows, [
    { status: "complete", n: 2 },
    { status: "failed", n: 1 },
  ]);
  await assert.rejects(
    run(["--new-run", "--index-only"]),
    /Incomplete term indexes/,
  );
  assert.equal(sweeps, 4);
  assert.deepEqual(await heads(), published);
  await assert.rejects(
    run(["--resume", "--index-only"]),
    /Incomplete term indexes/,
  );
  assert.equal(sweeps, 5);
  assert.deepEqual(await heads(), published);
});
