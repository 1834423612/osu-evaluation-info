import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { rmpAdminSQL } from "../../src/lib/rmp/admin-namespace.ts";
export const env = { NODE_ENV: "test", RMP_ADMIN_SCHEMA: "rmp_batch_test" };
export async function fixture(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`CREATE SCHEMA osu_rmp; CREATE SCHEMA osu_catalog;
    CREATE TABLE osu_rmp.professor(legacy_id bigint PRIMARY KEY,first_name text,last_name text,department text,course_codes jsonb DEFAULT '[]',active boolean DEFAULT true,updated_at timestamptz DEFAULT now());
    INSERT INTO osu_rmp.professor(legacy_id,first_name,last_name,department) VALUES(1,'Sam','Field','Mathematics'),(2,'Nia','Tide','Biology');
    CREATE TABLE osu_rmp.professor_identity_map(professor_id bigint,name_dot_number text,state text);
    INSERT INTO osu_rmp.professor_identity_map VALUES(1,'field.1','accepted');
    CREATE TABLE osu_rmp.school(legacy_id bigint,campus_code text); INSERT INTO osu_rmp.school VALUES(1,'COL');
    CREATE TABLE osu_rmp.professor_school(professor_id bigint,school_id bigint); INSERT INTO osu_rmp.professor_school VALUES(1,1),(2,1);
    CREATE TABLE osu_rmp.review(legacy_id bigint,professor_id bigint,class_name text,course_key text,comment text,active boolean,updated_at timestamptz);
    INSERT INTO osu_rmp.review VALUES(10,1,'1131',NULL,'Proofs',true,now()),(11,2,'1100',NULL,'Field work',true,now());
    CREATE VIEW osu_rmp.review_query AS SELECT * FROM osu_rmp.review;
    CREATE TABLE osu_rmp.course_identity_match(professor_id bigint,campus_code text,raw_course_token text,course_key text,state text,reason text,candidates jsonb,evidence jsonb,updated_at timestamptz);
    INSERT INTO osu_rmp.course_identity_match VALUES(1,'COL','1131',NULL,'ambiguous','ambiguous_subject','["MATH1131","STAT1131"]','{}',now()),(2,'COL','1100','BIOLOGY1100','accepted','exact','["BIOLOGY1100"]','{}',now());
    CREATE FUNCTION osu_rmp.review_course_token(value text) RETURNS text LANGUAGE sql IMMUTABLE AS $$SELECT regexp_replace(upper(value),'[^A-Z0-9.]','','g')$$;
    CREATE TABLE osu_catalog.course_snapshots(last_seen_run text,campus_code text,subject text,catalog_number text,data jsonb,term_code text DEFAULT '1272',title text DEFAULT 'Course');
    CREATE TABLE osu_catalog.snapshot_versions(run_id text,published_at timestamptz); INSERT INTO osu_catalog.snapshot_versions VALUES('run',now());
    CREATE TABLE osu_catalog.sync_runs(id text,status text,terms jsonb); INSERT INTO osu_catalog.sync_runs VALUES('run','complete','["1272"]');
    INSERT INTO osu_catalog.course_snapshots(last_seen_run,campus_code,subject,catalog_number,data) VALUES('run','COL','MATH','1131','{}'),('run','COL','STAT','1131','{}'),('run','COL','BIOLOGY','1100','{}');
    CREATE TABLE osu_rmp.instructor_course(name_dot_number text,source text,source_record_key text,campus_code text,course_key text,subject text,catalog_number text,latest_term text,active boolean,last_seen_at timestamptz DEFAULT now());`);
  await db.exec(
    rmpAdminSQL(readFileSync("db/schemas/rmp-admin.sql", "utf8"), env),
  );
  return { db, query: (sql, values = []) => db.query(sql, values) };
}
