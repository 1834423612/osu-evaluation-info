import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { offeringSQL } from "../../src/lib/catalog/recommendation-offerings.ts";
const params = ["00000000-0000-4000-8000-000000000001", "1272", "COL"];
test(
  "one discovery entry per campus and number needs unanimous career evidence",
  { skip: process.env.CATALOG_LOCAL_BENCHMARK !== "1", timeout: 90000 },
  async (t) => {
    const { cluster } = await import("../../scripts/dev-db/cluster.mjs");
    const root = await mkdtemp(join(tmpdir(), "discovery-sql-"));
    const server = await cluster(root);
    t.after(async () => {
      await server.stop();
      await rm(root, { recursive: true, force: true });
    });
    const { db } = await server.database();
    try {
      await db.query(`CREATE SCHEMA osu_catalog;
 CREATE TABLE osu_catalog.course_snapshots(last_seen_run uuid,term_code text,campus_code text,course_id text,subject text,catalog_number text,data jsonb);
 CREATE TABLE osu_catalog.section_snapshots(last_seen_run uuid,term_code text,campus_code text,subject text,catalog_number text,class_number text,data jsonb);
 CREATE INDEX lookup ON osu_catalog.course_snapshots(last_seen_run,term_code,subject,catalog_number,campus_code);`);
      const add = async (rows) =>
        db.query(
          `INSERT INTO osu_catalog.course_snapshots SELECT $1,$2,campus,ordinality::text,'CSE',code,jsonb_strip_nulls(jsonb_build_object('academicCareer',career,'catalogNumber',code)) FROM jsonb_array_elements($3) WITH ORDINALITY, LATERAL jsonb_to_record(value) AS r(campus text,code text,career text)`,
          [...params.slice(0, 2), JSON.stringify(rows)],
        );
      const under = "Undergraduate",
        grad = "Graduate";
      const pairs = [
        ["1223", under],
        ["1223", under],
        ["1223", grad],
        ["2221", under],
        ["2221", under],
        ["2231", under],
        ["2231", null],
        ["2232", null],
        ["2232", under],
        ["3231", grad],
        ["3231", under, "MNS"],
        ["4241", null],
      ];
      await add(
        pairs.map(([code, career, campus = "COL"]) => ({
          code,
          career,
          campus,
        })),
      );
      const sections = () =>
        db.query(
          `INSERT INTO osu_catalog.section_snapshots SELECT last_seen_run,term_code,campus_code,subject,catalog_number,course_id,'{}' FROM osu_catalog.course_snapshots`,
        );
      await sections();
      const { rows } = await db.query(offeringSQL, params);
      assert.deepEqual(
        rows.map(({ data, classes }) => [
          data.catalogNumber,
          data.academicCareer ?? null,
          classes.length,
        ]),
        [
          ["1223", null, 3],
          ["2221", under, 2],
          ["2231", null, 2],
          ["2232", null, 2],
          ["3231", grad, 1],
          ["4241", null, 1],
        ],
      );
      await db.query("TRUNCATE osu_catalog.section_snapshots");
      await db.query(
        `INSERT INTO osu_catalog.course_snapshots SELECT $1,$2,$3,n::text,'SUB'||(n%100),n::text,jsonb_build_object('academicCareer','Undergraduate','description',repeat('Synthetic ',70)) FROM generate_series(1,10000) n`,
        params,
      );
      await sections();
      await db.query(
        "ANALYZE osu_catalog.course_snapshots;ANALYZE osu_catalog.section_snapshots",
      );
      // Before this change, DISTINCT ON kept the first career for a course code.
      const baseline = offeringSQL
        .replace(
          /WITH courses AS \([\s\S]*?\), roster AS/,
          "WITH courses AS (SELECT DISTINCT ON(subject,catalog_number) subject,catalog_number,data FROM osu_catalog.course_snapshots WHERE last_seen_run=$1::uuid AND term_code=$2 AND campus_code=$3 ORDER BY subject,catalog_number,course_id), roster AS",
        )
        .replace(
          /CASE WHEN courses.unanimous THEN courses.data ELSE courses.data - 'academicCareer' END AS data/i,
          "courses.data",
        );
      assert.notEqual(baseline, offeringSQL);
      const plans = [[], []];
      for (let i = 0; i < 8; i++)
        for (const k of [i % 2, 1 - (i % 2)]) {
          const sql = k ? offeringSQL : baseline;
          const plan = (
            await db.query(
              "EXPLAIN (ANALYZE,BUFFERS,TIMING OFF,FORMAT JSON) " + sql,
              params,
            )
          ).rows[0]["QUERY PLAN"][0];
          assert.equal(plan.Plan["Actual Rows"], 10006);
          if (i > 0)
            plans[k].push({
              ms: plan["Execution Time"],
              temp: plan.Plan["Temp Written Blocks"],
              buffers:
                plan.Plan["Shared Hit Blocks"] +
                plan.Plan["Shared Read Blocks"],
            });
        }
      t.diagnostic(
        JSON.stringify(
          plans.map((rows) => rows.sort((a, b) => a.ms - b.ms)[3]),
        ),
      );
    } finally {
      await db.end();
    }
  },
);
