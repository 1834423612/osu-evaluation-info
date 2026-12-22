// Offline only. Use the reviewed public BDP export consumed by gallery-publish
// and the matching public planning reference, never accounts or student plans.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { pathwaySource } from "./pathway-fixture.mjs";

// Reviewed OSU first-year/transfer surveys. No general '1100' or title match.
// The half-hour CFAES exploration component must travel with FAES 1100(H).
const survey =
  /^(?:EXP 1100\.0(?:1[EH]?|2)|BUSADM 1100H?|ARTSSCI 1100\.(?:01H?|04|06|07|09|10|11|14|15)|ENGR 1100\.(?:01|02|15)|HTHRHSC 1100\.0(?:1H?|2)|(?:NRO|ENR|EHE|PUBHLTH) 1100H?|(?:NURSING|BIOMSCI|DENTHYG|KNOW|PHR|PUBAFRS|SOCWORK) 1100)$/;
const half =
  /^(?:AEDECON|AGSYSMT|ANIMSCI|COMLDR|CONSYSM|ENTMLGY|FDSCTE|HCS|PLNTPTH) 1100$/;
const ge = /^(?:CIV|F[1-7]|T[1-8])$/;

function loadTrees(dir, source) {
  const hashes = new Map(
    readFileSync(join(dir, "SHA256SUMS"), "utf8")
      .trim()
      .split("\n")
      .map((l) => l.split(/\s+/).reverse()),
  );
  return Object.fromEntries(
    Object.values(source.programs).map((p) => {
      const name = "tree-" + p.id + "-" + p.version + ".json";
      const bytes = readFileSync(join(dir, name));
      assert.equal(
        createHash("sha256").update(bytes).digest("hex"),
        hashes.get(name),
        name,
      );
      const tree = JSON.parse(bytes);
      assert.equal(tree.edition, source.meta.edition);
      assert.equal(tree.program.id, p.id);
      assert.equal(tree.version.treeId, p.treeId);
      const groups = [];
      for (const node of tree.nodes) {
        if (node.options.length < 2) continue;
        const membership = node.rules.filter(
          (r) =>
            r.kind === "xfromcourseset" &&
            r.family === "membership" &&
            ["at_least", "exactly"].includes(r.comparison),
        );
        if (membership.length !== 1) continue;
        const r = membership[0];
        const grade = node.rules.find((x) => x.kind === "mingrade")?.grade;
        // Explicit one-of choices only. Nested, manual, concentration and
        // cumulative pools remain provisional even with the same course title.
        const official =
          r.metric === "courses" &&
          r.threshold === 1 &&
          !node.check &&
          !node.review &&
          !node.concentration &&
          !node.unresolved.length &&
          !node.excluded.length &&
          node.rules.every(
            (x) =>
              (x === r || x.kind === "mingrade") &&
              !x.variable &&
              !x.manual &&
              x.review === "observed",
          );
        groups.push({
          title: node.title,
          codes: node.options,
          official,
          cumulative: r.metric === "credits" && r.comparison === "at_least",
          ...(grade && { grade }),
        });
      }
      return [p.code, { tree: p.treeId, groups }];
    }),
  );
}

export async function generateSubstitutions(db, dir) {
  const source = pathwaySource;
  const { publication, edition } = source.meta;
  assert.equal(edition, "20261212-r02");
  const programs = loadTrees(dir, source);
  await db.query(
    "SET LOCAL search_path=pg_catalog,osu_planning_reference_20261212",
  );
  // Only list a general GE approval where both BA and BS publish the option.
  // Other GE2 attributes can still be shown as planning leads.
  const { rows: education } =
    await db.query(`SELECT category, code, role, partner_code, partner_relation
 FROM education_option JOIN education_group USING(document_id,category,position)
 WHERE code IS NOT NULL AND code_status='catalog_exact' AND source_scope IN ('BA','BS')
 AND (first_course_term IS NULL OR first_course_term <= '1268') AND last_course_term IS NULL
 GROUP BY category,code,role,partner_code,partner_relation HAVING count(DISTINCT source_scope)=2
 ORDER BY category,code,role,partner_code,partner_relation`);
  const { rows: observations } = await db.query(`
 WITH teaching AS (
   SELECT term_code,campus_code,course_id,offering_number,
      sum(section_count)::int AS classes,
      coalesce(sum(section_count) FILTER(WHERE mode='Distance Learning'),0)::int AS distance
   FROM teaching_mode WHERE status='A'
   GROUP BY term_code,campus_code,course_id,offering_number
 ), rules AS (
   SELECT definition_id,array_agg(literal ORDER BY ordinal) AS rules FROM course_clause
   WHERE category NOT IN ('grading','repeat','ge') GROUP BY definition_id
 ), observed AS (
   SELECT d.code,d.title,d.credits_min::float8 AS credits,d.equivalent_id AS eq,d.academic_org AS department,
     o.campus_code AS campus,o.term_code AS observed,t.classes,t.distance,
     coalesce(r.rules,'{}') AS rules, ARRAY(SELECT DISTINCT a->>'value' FROM jsonb_array_elements(d.attributes) a WHERE a->>'name' IN ('GE2','CIV') ORDER BY 1) AS tags,
     count(*) OVER (PARTITION BY d.code,o.campus_code,o.term_code) AS occurrences
   FROM course_offering o JOIN course_definition d USING(definition_id)
   LEFT JOIN teaching t USING(term_code,campus_code,course_id,offering_number)
   LEFT JOIN rules r ON r.definition_id=d.definition_id
   WHERE d.career='Undergraduate' AND d.status='A' AND d.credits_min=d.credits_max AND d.credits_min>0
 ) SELECT code,title,credits,eq,department,campus,observed,classes,distance,rules,tags
   FROM observed WHERE occurrences=1 ORDER BY code COLLATE "C",campus,observed`);
  const candidates = new Set(Object.keys(source.catalog));
  const equiv = new Set(
    observations.filter((r) => r.eq && candidates.has(r.code)).map((r) => r.eq),
  );
  for (const p of Object.values(programs))
    for (const g of p.groups) for (const c of g.codes) candidates.add(c);
  const catalog = {};
  for (const { code, eq, classes, distance, ...offer } of observations) {
    if (
      !candidates.has(code) &&
      !survey.test(code) &&
      !half.test(code) &&
      !/^FAES 1100H?$/.test(code) &&
      !offer.tags.some((t) => ge.test(t)) &&
      !equiv.has(eq)
    )
      continue;
    const o = {
      ...offer,
      ...(eq && equiv.has(eq) && { eq }),
      ...(classes && { classes, distance }),
    };
    (catalog[code] ??= []).push(o);
  }
  const codes = Object.keys(catalog);
  for (const p of Object.values(programs))
    p.groups = p.groups
      .map((g) => ({ ...g, codes: g.codes.filter((c) => catalog[c]) }))
      .filter((g) => g.codes.length > 1);
  const surveys = codes.filter((c) => survey.test(c));
  const surveyPairs = codes
    .filter((c) => /^FAES 1100H?$/.test(c))
    .flatMap((c) => codes.filter((x) => half.test(x)).map((x) => [c, x]));
  const pairs = {},
    geCourses = {};
  for (const {
    category,
    code,
    role,
    partner_code: other,
    partner_relation: relation,
  } of education) {
    if (!ge.test(category) || !catalog[code]) continue;
    if (
      other &&
      catalog[other] &&
      (relation === "designated_lab_verify" || relation === "same_term_all")
    ) {
      (pairs[category] ??= []).push([code, other]);
    } else if (
      !other &&
      ["standard", "standalone_list", "one_course", "two_courses"].includes(
        role,
      )
    ) {
      (geCourses[category] ??= {})[code] = role;
    }
  }
  // Keep student-facing data independent of the local reference installation.
  return {
    format: 1,
    publication,
    edition,
    programs,
    surveys,
    surveyPairs,
    pairs,
    geCourses,
    catalog,
  };
}
export function serializeSubstitutions({ catalog, ...header }) {
  return (
    [
      JSON.stringify(header),
      ...Object.entries(catalog).map((row) => JSON.stringify(row)),
    ].join("\n") + "\n"
  );
}
if (import.meta.main) {
  const [directory, output] = process.argv.slice(2);
  if (!directory || !output || !process.env.PLANNING_DATABASE_URL)
    throw Error(
      "Set PLANNING_DATABASE_URL and supply snapshot directory and output path",
    );
  const db = new Client({
    connectionString: process.env.PLANNING_DATABASE_URL,
    connectionTimeoutMillis: 8000,
  });
  await db.connect();
  try {
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await db.query("SET LOCAL statement_timeout='30s'");
    const data = await generateSubstitutions(db, directory);
    writeFileSync(output, serializeSubstitutions(data));
  } finally {
    await db.query("ROLLBACK");
    await db.end();
  }
}
