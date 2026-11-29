import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  LIBRARY_PROFILE_FIELDS,
  LIBRARY_REVIEWS_SQL,
} from "../../src/lib/rmp/library-queries.ts";

test("scoped source pages return every full review, including archived records, without private payloads", async (t) => {
  assert.ok(
    existsSync("src/lib/rmp/assistance-sources.ts"),
    "source reader exists",
  );
  const { readAssistanceSourcePage, parseAssistanceSourceInput } =
    await import("../../src/lib/rmp/assistance-sources.ts");
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`CREATE SCHEMA osu_rmp;
    CREATE TABLE osu_rmp.review(legacy_id bigint,professor_id bigint,class_name text,comment text,date_text text,active boolean,raw_payload jsonb);
    CREATE FUNCTION osu_rmp.review_course_token(value text) RETURNS text LANGUAGE sql IMMUTABLE AS $$SELECT regexp_replace(upper(value),'[^A-Z0-9.]','','g')$$;
    CREATE FUNCTION osu_rmp.review_day(value text) RETURNS date LANGUAGE sql IMMUTABLE AS $$SELECT value::date$$;
    INSERT INTO osu_rmp.review SELECT i,1,'1131',repeat('full comment ',300),'2026-11-01',i%2=0,'{"private_secret":"never export"}' FROM generate_series(1,121) i;
    INSERT INTO osu_rmp.review VALUES(1000,2,'1131','other professor',null,true,'{}'),(1001,1,'1151','other course',null,true,'{}');`);
  const query = (sql, values) => db.query(sql, values);
  const input = parseAssistanceSourceInput(
    new URLSearchParams({
      professorId: "1",
      campus: "COL",
      token: "1131",
      kind: "reviews",
      limit: "70",
    }),
  );
  const group = {
    professorId: "1",
    campus: "COL",
    token: "1131",
    username: null,
  };
  const a = await readAssistanceSourcePage(query, input, group);
  assert.equal(a.total, 121);
  assert.equal(a.items.length, 70);
  assert.equal(a.nextOffset, 70);
  const b = await readAssistanceSourcePage(
    query,
    { ...input, offset: a.nextOffset },
    group,
  );
  assert.equal(b.items.length, 51);
  assert.equal(b.nextOffset, null);
  assert.equal(
    new Set([...a.items, ...b.items].map((row) => row.id)).size,
    121,
  );
  assert.equal(a.items[0].comment.length, 3900);
  assert.ok([...a.items, ...b.items].some((row) => !row.active));
  assert.equal(JSON.stringify(a).includes("private_secret"), false);
  assert.deepEqual(
    Object.keys(a.items[0]).sort(),
    ["id", "course", "comment", "date", "active"].sort(),
  );
  await assert.rejects(
    readAssistanceSourcePage(query, { ...input, professorId: "2" }, group),
    /scope/,
  );
  assert.throws(() =>
    parseAssistanceSourceInput(
      new URLSearchParams({
        professorId: "1",
        campus: "COL",
        token: "1131",
        kind: "reviews",
        limit: "101",
      }),
    ),
  );
  for (const kind of [
    "identities",
    "teaching",
    "supplements",
    "audit",
    "accounts",
  ])
    assert.throws(() =>
      parseAssistanceSourceInput(
        new URLSearchParams({
          professorId: "1",
          campus: "COL",
          token: "1131",
          kind,
        }),
      ),
    );
});

test("public source fields share the serving serializers and course pages stay in the frozen campus/key scope", async (t) => {
  const { readAssistanceSourcePage, assistanceSourceFields } =
    await import("../../src/lib/rmp/assistance-sources.ts");
  for (const field of assistanceSourceFields.profile)
    assert.ok(LIBRARY_PROFILE_FIELDS.includes(`"${field}"`));
  for (const field of assistanceSourceFields.reviews)
    assert.ok(LIBRARY_REVIEWS_SQL.includes(`'${field}'`));
  assert.ok(
    !Object.values(assistanceSourceFields)
      .flat()
      .some((field) =>
        /email|username|session|account|audit|evidence/i.test(field),
      ),
  );
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`CREATE SCHEMA osu_catalog;
    CREATE TABLE osu_catalog.course_snapshots(subject text,catalog_number text,title text,description text,campus_code text,term_code text,last_seen_run text);
    CREATE TABLE osu_catalog.snapshot_versions(run_id text,published_at timestamptz);
    CREATE TABLE osu_catalog.sync_runs(id text,status text);
    INSERT INTO osu_catalog.snapshot_versions VALUES('published',now()),('private',null);
    INSERT INTO osu_catalog.sync_runs VALUES('published','complete'),('private','complete');
    INSERT INTO osu_catalog.course_snapshots VALUES
      ('MATH','1131','Business Calculus','Full published description','COL','1272','published'),
      ('MATH','1131','Other campus','Never in this group','MNS','1272','published'),
      ('MATH','1151','Other key','Never in this group','COL','1272','published'),
      ('MATH','1131','Unpublished','Never expose unpublished data','COL','1272','private');`);
  const group = {
    professorId: "1",
    campus: "COL",
    token: "1131",
    username: null,
    candidates: [{ key: "MATH1131" }],
  };
  const page = await readAssistanceSourcePage(
    (sql, values) => db.query(sql, values),
    {
      professorId: "1",
      campus: "COL",
      token: "1131",
      kind: "courses",
      limit: 50,
      offset: 0,
    },
    group,
  );
  assert.equal(page.total, 1);
  assert.equal(page.items[0].description, "Full published description");
  assert.deepEqual(
    Object.keys(page.items[0]).sort(),
    [...assistanceSourceFields.courses].sort(),
  );
});
