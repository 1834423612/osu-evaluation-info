import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import {
  LIBRARY_NAME_SEARCH_SQL,
  LIBRARY_SEARCH_SQL,
  ROSTER_PROFILES_SQL,
} from "../../src/lib/rmp/library-queries.ts";
import {
  rmpServingSQL,
  rmpAdminSQL,
} from "../../src/lib/rmp/admin-namespace.ts";
import { writeCourseDecision } from "../../src/lib/rmp/admin-store.ts";
import {
  searchLibraryPage,
  searchPublicNames,
} from "../../src/lib/rmp/library-search.ts";
test("library course search retains profile-only mappings and applies campus-scoped manual decisions", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const previous = process.env.RMP_ADMIN_SCHEMA;
  process.env.RMP_ADMIN_SCHEMA = "rmp_library_test";
  t.after(() => {
    if (previous === undefined) delete process.env.RMP_ADMIN_SCHEMA;
    else process.env.RMP_ADMIN_SCHEMA = previous;
  });
  await db.exec(`CREATE SCHEMA osu_rmp;
 CREATE TABLE osu_rmp.professor(legacy_id bigint PRIMARY KEY,first_name text,last_name text,department text,active boolean DEFAULT true,avg_rating float8,avg_difficulty float8,would_take_again_percent float8,num_ratings integer DEFAULT 0,updated_at timestamptz DEFAULT now(),rating_tags jsonb,ratings_distribution jsonb,course_codes jsonb);
 INSERT INTO osu_rmp.professor(legacy_id,first_name,last_name,department,course_codes) VALUES(1,'Sam','Field','Mathematics','[{"courseName":"1131"}]');
 CREATE TABLE osu_rmp.school(legacy_id bigint,campus_code text);INSERT INTO osu_rmp.school VALUES(1,'COL'),(2,'MNS');
 CREATE TABLE osu_rmp.professor_school(professor_id bigint,school_id bigint);INSERT INTO osu_rmp.professor_school VALUES(1,1),(1,2);
 CREATE TABLE osu_rmp.professor_identity_map(professor_id bigint,name_dot_number text,state text);
 CREATE TABLE osu_rmp.instructor_identity(name_dot_number text,display_name text);
 CREATE TABLE osu_rmp.review(legacy_id bigint,professor_id bigint,class_name text,course_key text,active boolean);
 CREATE VIEW osu_rmp.review_query AS SELECT * FROM osu_rmp.review;
 CREATE TABLE osu_rmp.course_identity_match(professor_id bigint,campus_code text,raw_course_token text,course_key text,state text);
 INSERT INTO osu_rmp.course_identity_match VALUES(1,'COL','1131','MATH1131','accepted'),(1,'MNS','1131','STAT1131','accepted');
 CREATE FUNCTION osu_rmp.review_course_token(value text) RETURNS text LANGUAGE sql IMMUTABLE AS $$SELECT regexp_replace(upper(value),'[^A-Z0-9.]','','g')$$;`);
  await db.exec(rmpAdminSQL(readFileSync("db/schemas/rmp-admin.sql", "utf8")));
  const search = async (key, campus = "COL") =>
      (
        await db.query(rmpServingSQL(LIBRARY_SEARCH_SQL), [
          campus,
          "all",
          [key],
          24,
          0,
        ])
      ).rows.map((row) => row.id),
    query = (sql, values) => db.query(sql, values),
    base = {
      professorId: "1",
      campus: "COL",
      token: "1131",
      action: "reject",
      courseKey: null,
      reason: "Reviewed original source",
      evidenceUrls: [],
      expectedVersion: 0,
    };
  assert.deepEqual(
    await search("MATH1131"),
    ["1"],
    "zero-review numeric profile labels remain discoverable by their accepted full course",
  );
  assert.deepEqual(
    await search("MATH1131", "MNS"),
    [],
    "derived mappings use the requested campus",
  );
  assert.deepEqual(await search("STAT1131", "MNS"), ["1"]);
  await writeCourseDecision(query, base, "account:admin");
  assert.deepEqual(
    await search("MATH1131"),
    [],
    "manual reject suppresses the derived association",
  );
  assert.deepEqual(
    await search("1131"),
    ["1"],
    "the original source label remains searchable",
  );
  assert.deepEqual(
    await search("STAT1131", "MNS"),
    ["1"],
    "a decision in COL does not affect MNS",
  );
  await writeCourseDecision(
    query,
    { ...base, action: "bind", courseKey: "CSE1131", expectedVersion: 1 },
    "account:admin",
  );
  assert.deepEqual(await search("MATH1131"), []);
  assert.deepEqual(
    await search("CSE1131"),
    ["1"],
    "a manual target is searchable without any reviews",
  );
  await writeCourseDecision(
    query,
    { ...base, action: "unbind", expectedVersion: 2 },
    "account:admin",
  );
  assert.deepEqual(await search("CSE1131"), []);
  assert.deepEqual(await search("MATH1131"), []);
  await db.exec(
    "INSERT INTO osu_rmp.review VALUES(10,1,'1151','MATH1151',true)",
  );
  assert.deepEqual(
    await search("MATH1151"),
    ["1"],
    "review-only exact fallback remains searchable",
  );
  await db.exec(`INSERT INTO osu_rmp.professor(legacy_id,first_name,last_name,department,num_ratings) VALUES
    (2,'Sam','Fieldwork','Mathematics',500),(3,'Other','Teacher','Sam Field',1000);
    INSERT INTO osu_rmp.professor_school VALUES(2,1),(3,1);`);
  const names = (campus, tokens) =>
    db.query(LIBRARY_NAME_SEARCH_SQL, [campus, tokens]);
  assert.deepEqual(
    (await names("COL", ["field", "sam"])).rows.map((profile) => profile.id),
    ["1", "2"],
    "exact name words precede prefixes, independently of course or department text",
  );
  assert.deepEqual(
    (await names("MNS", ["field"])).rows.map((profile) => profile.id),
    ["1"],
  );
  const ranked = await db.query(rmpServingSQL(LIBRARY_SEARCH_SQL), [
    "COL",
    "all",
    ["sam", "field"],
    24,
    0,
  ]);
  assert.equal(
    ranked.rows[0].id,
    "1",
    "an exact person name outranks popular substring or department matches",
  );
  assert.equal(
    ranked.rows.length,
    3,
    "all matching source profiles remain reachable",
  );
  await db.exec(`INSERT INTO osu_rmp.professor_identity_map VALUES
    (1,'field.1','accepted'),(2,'field.1','accepted'),(3,'field.1','candidate');
    UPDATE osu_rmp.professor SET avg_rating=3.75, num_ratings=21 WHERE legacy_id=1;
    UPDATE osu_rmp.professor SET active=false WHERE legacy_id=2;
    INSERT INTO osu_rmp.review VALUES(11,1,' 1151 ','MATH1151',false),(12,1,'OTHER COURSE',NULL,true);`);
  await db.exec(`ALTER TABLE osu_rmp.review ADD COLUMN helpful_rating numeric, ADD COLUMN clarity_rating numeric,
    ADD COLUMN difficulty_rating numeric;
    UPDATE osu_rmp.review SET helpful_rating=4, clarity_rating=5, difficulty_rating=2 WHERE legacy_id=10;
    UPDATE osu_rmp.review SET helpful_rating=1, clarity_rating=1, difficulty_rating=5 WHERE legacy_id=11;`);
  const roster = (
    await db.query(ROSTER_PROFILES_SQL, [["field.1", "missing.1"]])
  ).rows;
  assert.deepEqual(
    roster.map((profile) => profile.id),
    ["1", "2"],
    "only accepted identities are linked, including separate archived profiles",
  );
  assert.equal(roster[0].quality, 3.75);
  assert.equal(roster[0].sourceReviewCount, 21);
  assert.deepEqual(roster[0].campuses, ["COL", "MNS"]);
  assert.deepEqual(roster[0].courses, [
    { code: "1151", count: 2, quality: 4.5, difficulty: 2 },
    { code: "OTHER COURSE", count: 1, quality: null, difficulty: null },
  ]);
  assert.deepEqual(roster[1].courses, []);
  await db.exec(`INSERT INTO osu_rmp.professor(legacy_id,first_name,last_name,num_ratings)
    SELECT i,'Alex','Riverstone',i FROM generate_series(10,36) i;
    INSERT INTO osu_rmp.professor_school SELECT i,1 FROM generate_series(10,36) i;
    INSERT INTO osu_rmp.professor(legacy_id,first_name,last_name,course_codes)
    VALUES (4,'Juan','Fielx','[{"courseName":"MATH 1151H"}]'),(5,'Kim','Fielding','[{"courseName":"MATH 1151.01"}]');
    INSERT INTO osu_rmp.professor_school VALUES (4,1),(5,1);
    INSERT INTO osu_rmp.professor_identity_map VALUES (4,'juan.4','candidate');`);
  const page = (text, campus = "COL", identity = "all", offset = 0) =>
    searchLibraryPage(query, { query: text, campus, identity, offset });
  const library = async (...args) => (await page(...args)).profiles;
  const home = (text, campus = "COL", identity = "all") =>
    searchPublicNames(query, { query: text, campus, identity, offset: 0 });
  const ids = (rows) => rows.map((row) => row.id);
  assert.deepEqual(ids(await home("Sam Fielx")), ["1"]);
  assert.deepEqual(ids(await library("Sam Fielx")), ["1"]);
  assert.deepEqual(ids(await library("Sam Fielx", "COL", "unverified")), []);
  assert.deepEqual(ids(await library("Fielx Sam", "MNS", "verified")), ["1"]);
  assert.deepEqual(ids(await home("Sam Fieldwrok", "MNS")), []);
  assert.deepEqual(ids(await library("MTAH 1151")), ["1"]);
  assert.deepEqual(ids(await library("1151 MATH")), ["1"]);
  assert.deepEqual(
    ids(await library("Sam 1151")),
    ["1"],
    "ordinary mixed name and number queries keep both terms",
  );
  assert.deepEqual(
    ids(await library("MATH 1131")),
    [],
    "manual rejection survives correction",
  );
  assert.deepEqual(ids(await library("MATH 1151.02")), []);
  assert.deepEqual(ids(await home("MTAH 1151")), []);
  assert.deepEqual(
    ids(await home("Fielx")),
    ["4"],
    "exact results suppress fuzzy alternatives",
  );
  assert.deepEqual(ids(await home("Fielx", "COL", "verified")), ["1"]);
  assert.deepEqual(ids(await home("Sam Fielx", "COL", "unverified")), []);
  assert.deepEqual(
    ids(await library("Sam Techer")),
    [],
    "never combine two people's tokens",
  );
  assert.deepEqual(ids(await library("MATH 1151.01")), ["5"]);
  assert.deepEqual(ids(await library("MATH 1151H")), ["4"]);
  const first = await page("Alex Riverstne");
  assert.equal(first.total, 27);
  assert.equal(first.profiles.length, 24);
  assert.equal(first.nextOffset, 24);
  const last = await page("Alex Riverstne", "COL", "all", first.nextOffset);
  assert.deepEqual(ids(last.profiles), ["12", "11", "10"]);
  assert.equal(last.nextOffset, null);
  assert.deepEqual(await page("Fielx", "COL", "all", 1), {
    profiles: [],
    total: 1,
    nextOffset: null,
  });
  const preview = await home("Alex Riverstne");
  assert.deepEqual(ids(preview), ["36", "35", "34", "33"]);
  assert.deepEqual(Object.keys(preview[0]).sort(), [
    "department",
    "id",
    "name",
    "username",
  ]);
  await db.exec(
    "UPDATE osu_rmp.professor_identity_map SET state='candidate' WHERE professor_id=1",
  );
  assert.deepEqual(ids(await home("Sam Fielx", "COL", "verified")), []);
  assert.equal((await home("Sam Fielx"))[0].username, null);
  await db.exec(
    "UPDATE osu_rmp.professor SET last_name='Reed' WHERE legacy_id=1",
  );
  assert.deepEqual(
    ids(await home("Sam Fielx")),
    [],
    "cached names cannot match a renamed profile",
  );
});
