// Explicit operator step. Only summary statistics and public references leave PostgreSQL.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { getDatabasePool } from "../../src/lib/db.ts";
import {
  courseEvaluationSql,
  matchedReviewSql,
} from "../../src/lib/catalog/course-signals.ts";
import { buildMetrics } from "../../src/lib/evaluations/scoring.ts";
import { rmpServingSQL } from "../../src/lib/rmp/admin-namespace.ts";
import { examples, choices } from "./gallery-design.mjs";

const [, , file, output] = process.argv;
assert(file && output, "gallery-evidence.mjs PATHS.json OUTPUT.json");
const { cases, edition, publication } = JSON.parse(readFileSync(file));
assert.equal(edition, "20261212-r02");
const courses = new Set([
  ...cases.flatMap((c) => c.terms.flat()),
  ...choices.flatMap((c) => c.candidates),
]);
const pool = getDatabasePool();
const client = await pool.connect();
try {
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  const query = async (sql, args = []) => (await client.query(sql, args)).rows;
  const [clock] = await query("SELECT current_timestamp AS now");
  const evaluations = await query(courseEvaluationSql, ["COL"]);
  const reviews = await query(rmpServingSQL(matchedReviewSql), ["COL"]);
  const sections = [];
  for (const term of ["1264", "1268", "1272"])
    sections.push(
      ...(await query(
        `
  WITH syllabi AS MATERIALIZED (
    SELECT DISTINCT e.term_code,e.class_number,e.subject,e.catalog_number
    FROM osu_syllabus.index_heads h
    JOIN osu_syllabus.entry_observations o USING(run_id,term_id)
    JOIN osu_syllabus.entries e ON e.code=o.code WHERE e.term_code=$2
  )
  SELECT subject||' '||catalog_number AS code,term_code AS term,
    count(distinct s.class_number)::int AS classes,
    count(distinct s.class_number) filter(where s.data->>'instructionMode'='Distance Learning')::int AS distance,
    count(distinct y.class_number)::int AS syllabi
  FROM osu_catalog.section_snapshots s
  LEFT JOIN syllabi y USING(term_code,subject,catalog_number,class_number)
  WHERE s.last_seen_run=$1::uuid AND s.term_code=$2 AND s.campus_code='COL' AND subject||' '||catalog_number=ANY($3) AND s.data->>'career'='UGRD' AND s.data->>'status'='A'
  GROUP BY 1,2 ORDER BY 1,2`,
        [publication, term, Array.from(courses)],
      )),
    );
  assert(sections.length, "No matching sections for publication");
  const samples = await query(
    `
   SELECT m.program_id, p.plan_id, p.plan_title, p.specialization, s.source_url
   FROM osu_planning_reference_20261212.plan_program m
   JOIN osu_planning_reference_20261212.study_plan p USING(plan_id)
   JOIN osu_planning_reference_20261212.source_document s USING(document_id)
   WHERE p.publication_status='published_example' AND m.program_id=ANY($1)
    AND (p.ge_system='GEN' OR p.ge_system IS NULL)`,
    [Array.from(new Set(cases.map((e) => e.id)))],
  );
  const plans = {};
  for (const e of cases.filter((e) => e.path.endsWith("/standard"))) {
    const ref = examples[e.code.split("-")[0]];
    if (!ref) continue;
    const sample = samples.find(
      (r) => Number(r.program_id) === e.id && r.plan_id.startsWith(ref),
    );
    assert(
      sample && /^https:\/\/([a-z0-9-]+\.)*osu\.edu\//i.test(sample.source_url),
      e.code,
    );
    plans[e.code] = {
      title: [sample.plan_title, sample.specialization]
        .filter(Boolean)
        .join(" · "),
      url: sample.source_url,
    };
  }
  const stats = {};
  for (const code of courses) {
    const rows = evaluations.filter(
      (r) => r.subject + " " + r.catalog === code,
    );
    const metrics = buildMetrics(rows, clock.now)
      .filter((m) => m.responseCount >= 30 && m.sectionCount >= 2)
      .map(({ instrument, score, responseCount, lastTerm, confidence }) => ({
        instrument,
        score,
        responseCount,
        lastTerm,
        confidence,
      }));
    const peer = reviews.find(
      (r) => r.code === code.replace(/[\s_-]/g, "") && r.reports >= 5,
    );
    stats[code] = {
      metrics,
      ...(peer && {
        peer: { difficulty: peer.difficulty, reports: peer.reports },
      }),
    };
  }
  const observed = sections.filter((s) => courses.has(s.code));
  writeFileSync(
    output,
    JSON.stringify({
      publication,
      asOf: clock.now,
      plans,
      stats,
      sections: observed,
    }) + "\n",
  );
  console.log({
    courses: courses.size,
    sections: observed.length,
    plans: Object.keys(plans).length,
    evaluated: Object.values(stats).filter((c) => c.metrics.length).length,
    peer: Object.values(stats).filter((c) => c.peer).length,
  });
} finally {
  await client.query("ROLLBACK");
  client.release();
  await pool.end();
}
