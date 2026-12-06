import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { rmpAdminSQL } from "../../src/lib/rmp/admin-namespace.ts";
import { adminListSQL } from "../../src/lib/rmp/admin-queries.ts";
import {
  adminFiltersSchema,
  courseDecisionInput,
} from "../../src/lib/rmp/admin-input.ts";
test("admin filters combine course, professor, keyword, status and campus with stable pages", async (t) => {
  const previous = process.env.RMP_ADMIN_SCHEMA;
  process.env.RMP_ADMIN_SCHEMA = "rmp_admin_test";
  const db = new PGlite();
  t.after(async () => {
    await db.close();
    if (previous === undefined) delete process.env.RMP_ADMIN_SCHEMA;
    else process.env.RMP_ADMIN_SCHEMA = previous;
  });
  await db.exec(`CREATE SCHEMA osu_rmp;
    CREATE SCHEMA osu_catalog;
    CREATE TABLE osu_catalog.course_snapshots(subject text,catalog_number text,data jsonb,last_seen_run text,term_code text,campus_code text,title text);
    INSERT INTO osu_catalog.course_snapshots VALUES('MATH','1131','{}','run','1268','COL','Business Calculus');
    CREATE TABLE osu_catalog.snapshot_versions(run_id text,published_at timestamptz); INSERT INTO osu_catalog.snapshot_versions VALUES('run',now());
    CREATE TABLE osu_catalog.sync_runs(id text,status text,terms jsonb); INSERT INTO osu_catalog.sync_runs VALUES('run','complete','["1268"]');
    CREATE TABLE osu_rmp.professor(legacy_id bigint PRIMARY KEY,first_name text,last_name text,department text,course_codes jsonb DEFAULT '[]',active boolean DEFAULT true,updated_at timestamptz DEFAULT now());
    INSERT INTO osu_rmp.professor(legacy_id,first_name,last_name,department) VALUES(1,'Sam','Field','Mathematics'),(2,'Nia','Tide','Biology');
    CREATE TABLE osu_rmp.school(legacy_id bigint,campus_code text); INSERT INTO osu_rmp.school VALUES(1,'COL'),(2,'MNS');
    CREATE TABLE osu_rmp.professor_school(professor_id bigint,school_id bigint); INSERT INTO osu_rmp.professor_school VALUES(1,1),(2,2);
    CREATE TABLE osu_rmp.professor_identity_map(professor_id bigint,name_dot_number text,state text); INSERT INTO osu_rmp.professor_identity_map VALUES(1,'field.1','accepted');
    CREATE TABLE osu_rmp.instructor_course(name_dot_number text,source text,source_record_key text,campus_code text,course_key text,subject text,catalog_number text,latest_term text,active boolean,last_seen_at timestamptz);
    CREATE TABLE osu_rmp.review(legacy_id bigint,professor_id bigint,class_name text,course_key text,comment text,active boolean,updated_at timestamptz DEFAULT now());
    INSERT INTO osu_rmp.review(legacy_id,professor_id,class_name,course_key,comment,active) VALUES(10,1,'1131',NULL,'Clear proofs',true),(11,2,'BIO1100','BIOLOGY1100','Field work',true);
    CREATE VIEW osu_rmp.review_query AS SELECT * FROM osu_rmp.review;
    CREATE TABLE osu_rmp.course_identity_match(professor_id bigint,campus_code text,raw_course_token text,course_key text,state text,reason text,candidates jsonb,evidence jsonb,updated_at timestamptz);
    INSERT INTO osu_rmp.course_identity_match VALUES(1,'COL','1131',NULL,'ambiguous','ambiguous_subject','["MATH1131","STAT1131"]','{}',now()),(2,'MNS','BIO1100','BIOLOGY1100','accepted','subject_alias','["BIOLOGY1100"]','{}',now());
    CREATE FUNCTION osu_rmp.review_course_token(value text) RETURNS text LANGUAGE sql IMMUTABLE AS $$SELECT regexp_replace(upper(value),'[^A-Z0-9.]','','g')$$;`);
  await db.exec(rmpAdminSQL(readFileSync("db/schemas/rmp-admin.sql", "utf8")));
  const search = (args, { q = "", sort, direction, review = "all" } = {}) =>
    db
      .query(adminListSQL(sort, direction), [...args, q, review])
      .then((result) => result.rows[0]);
  let result = await search([
    "MATH1131",
    "field.1",
    "ambiguous",
    "COL",
    "proofs",
    30,
    0,
  ]);
  assert.equal(result.total, 1);
  assert.equal(result.items[0].professorId, "1");
  assert.equal(result.items[0].reviewCount, 1);
  assert.equal(
    (await search(["Business Calculus", "", "all", "ALL", "", 30, 0])).total,
    1,
  );
  assert.equal(
    (await search(["MATH 1131", "", "all", "ALL", "", 30, 0])).total,
    1,
  );
  assert.equal(
    (await search(["", "", "all", "MNS", "proofs", 30, 0])).total,
    0,
  );
  result = await search(["", "", "all", "ALL", "", 1, 1]);
  assert.equal(result.total, 2);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].professorId, "2");
  const all = ["", "", "all", "ALL", "", 30, 0];
  for (const q of ["Field", "field.1", "MATH 1131", "Sam Field"]) {
    const page = await search(all, { q });
    assert.deepEqual(
      page.items.map((row) => row.professorId),
      ["1"],
      q,
    );
  }
  assert.equal((await search(all, { q: "Business Calculus" })).total, 1);
  assert.equal((await search(all, { q: "nonexistent" })).total, 0);
  assert.deepEqual(
    (await search(all, { sort: "professor", direction: "asc" })).items.map(
      (row) => row.name,
    ),
    ["Nia Tide", "Sam Field"],
  );
  assert.deepEqual(
    (await search(all, { sort: "token", direction: "desc" })).items.map(
      (row) => row.token,
    ),
    ["BIO1100", "1131"],
  );
  assert.equal(result.items[0].sourcePresent, true);
  assert.equal(result.items[0].mappingSource, "automatic");
  assert.equal(result.items[0].automaticCourseKey, "BIOLOGY1100");
  result = await search(["", "", "all", "ALL", "", 30, 30]);
  assert.equal(result.total, 2);
  assert.deepEqual(result.items, []);
  await db.exec(`UPDATE osu_rmp.course_identity_match SET state='accepted',course_key='MATH1131' WHERE professor_id=1;
    UPDATE osu_rmp.course_identity_match SET state='unresolved',course_key=NULL WHERE professor_id=2;`);
  result = await search(["", "", "all", "ALL", "", 1, 0]);
  assert.equal(
    result.items[0].professorId,
    "2",
    "pending work precedes bound profiles across page boundaries",
  );
  result = await search(["", "", "all", "ALL", "", 1, 1]);
  assert.equal(result.items[0].professorId, "1");
  await db.exec(`INSERT INTO rmp_admin_test.course_decision(professor_id,campus_code,raw_course_token,action,course_key,reason,decided_by)
    VALUES(1,'COL','1131','bind','STAT1131','reviewed both targets','tester'),
          (1,'COL','001','reject',NULL,'source removed','tester')`);
  result = await search(all, { sort: "token", direction: "asc" });
  assert.deepEqual(
    result.items.map((r) => [
      r.token,
      r.sourcePresent,
      r.mappingSource,
      r.automaticState,
      r.automaticCourseKey,
      r.courseKey,
    ]),
    [
      ["001", false, "manual", "stale", null, null],
      ["1131", true, "manual", "accepted", "MATH1131", "STAT1131"],
      ["BIO1100", true, "automatic", "unresolved", null, null],
    ],
  );
  await db.exec(`INSERT INTO osu_rmp.course_identity_match VALUES
    (1,'COL','A',NULL,'ambiguous','ambiguous_subject','[]','{}',now()),
    (1,'COL','S',NULL,'stale','invalid_course','[]','{}',now()),
    (1,'COL','Y','MATH1131','accepted','exact','[]','{}',now()),
    (1,'COL','U',NULL,'unresolved','invalid_course','[]','{}',now());
    INSERT INTO rmp_admin_test.course_decision(professor_id,campus_code,raw_course_token,action,course_key,reason,decided_by)
    VALUES(1,'COL','U','unbind',NULL,'reviewed unbind','ai:9178607a-6907-4e64-b325-6ef1d239302b')`);
  for (const [status, expected] of Object.entries({
    unresolved: ["BIO1100"],
    ambiguous: ["A"],
    stale: ["S"],
    accepted: ["Y"],
    bound: ["1131"],
    unbound: ["U"],
    rejected: ["001"],
    pending: ["A", "BIO1100", "S"],
  })) {
    const page = await search(["", "", status, "ALL", "", 30, 0], {
      sort: "token",
    });
    assert.deepEqual(
      page.items.map((r) => r.token),
      expected,
      status,
    );
    assert.equal(page.total, expected.length);
  }
  for (const [review, expected] of [
    ["reviewed", ["001", "1131"]],
    ["ai", ["U"]],
    ["unreviewed", ["A", "BIO1100", "S", "Y"]],
  ]) {
    const page = await search(all, { sort: "token", review });
    assert.ok(page.items.every((row) => row.reviewState === review));
    assert.deepEqual(
      page.items.map((r) => r.token),
      expected,
    );
    assert.equal(page.total, expected.length);
  }
  assert.deepEqual(
    (
      await search(["", "", "unresolved", "ALL", "", 30, 0], {
        review: "reviewed",
      })
    ).items,
    [],
  );
  const pendingPage = await search(["", "", "pending", "ALL", "", 1, 1], {
    sort: "token",
    review: "unreviewed",
  });
  assert.equal(pendingPage.total, 3);
  assert.deepEqual(
    pendingPage.items.map((r) => r.token),
    ["BIO1100"],
  );
});
test("administration input rejects unbounded, injected and inconsistent decisions", () => {
  for (const input of [
    { page: 0 },
    { review: "unknown" },
    { pageSize: 0 },
    { pageSize: 101 },
    { sort: "arbitrary" },
    { direction: "other" },
    { page: 1000000 },
    { status: "x' OR 1=1" },
    { keyword: "a".repeat(201) },
  ])
    assert.equal(adminFiltersSchema.safeParse(input).success, false);
  const base = {
    professorId: "1",
    campus: "COL",
    token: "1131",
    action: "bind",
    courseKey: "MATH1131",
    reason: "Reviewed syllabus",
    evidenceUrls: [],
    expectedVersion: 0,
  };
  for (const input of [
    { ...base, action: "unbind" },
    { ...base, expectedVersion: -1 },
    { ...base, evidenceUrls: ["javascript:alert(1)"] },
    { ...base, courseKey: "MATH1131;DELETE" },
  ])
    assert.equal(courseDecisionInput.safeParse(input).success, false);
});

test("identity evidence is bounded, ordered and scoped to one RMP profile", async (t) => {
  const { listIdentityCandidates } =
    await import("../../src/lib/rmp/admin-service.ts");
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`CREATE SCHEMA osu_rmp;
    CREATE TABLE osu_rmp.professor_identity_map(professor_id bigint,name_dot_number text,state text,method text,score integer,evidence jsonb);
    CREATE TABLE osu_rmp.instructor_identity(name_dot_number text,display_name text,departments jsonb);
    INSERT INTO osu_rmp.instructor_identity SELECT 'field.'||n, 'Sam Field '||n, '["Math"]'::jsonb FROM generate_series(1,15) n;
    INSERT INTO osu_rmp.professor_identity_map SELECT 1,'field.'||n, CASE WHEN n=2 THEN 'accepted' ELSE 'candidate' END,'evidence-v1',100-n,
      jsonb_build_object('course_matches',(SELECT jsonb_agg('MATH'||k ORDER BY k) FROM generate_series(1001,1020) k),
      'campus_codes',jsonb_build_array('COL'),'official_sources',jsonb_build_array('official_catalog'),'private_raw','excluded')
      FROM generate_series(1,14) n;
    INSERT INTO osu_rmp.professor_identity_map VALUES (2,'field.15','accepted','manual',100,'{}');`);
  const rows = await listIdentityCandidates(
    (sql, values) => db.query(sql, values),
    "1",
  );
  assert.equal(rows.length, 12);
  assert.deepEqual(rows[0], {
    username: "field.2",
    name: "Sam Field 2",
    state: "accepted",
    method: "evidence-v1",
    score: 98,
    campuses: ["COL"],
    departments: ["Math"],
    sources: ["official_catalog"],
    courseMatches: Array.from(
      { length: 12 },
      (_, index) => "MATH" + (1001 + index),
    ),
  });
  assert.equal(rows[1].username, "field.1");
  assert.ok(rows.every((row) => row.username !== "field.15"));
  assert.deepEqual(
    await listIdentityCandidates((sql, values) => db.query(sql, values), "3"),
    [],
  );
});
