import { validateSandbox } from "./environment.mjs";

// Matched 135/135 identities, titles, descriptions, attributes and min/max
// units against the isolated catalog release on 2026-12-12. Never import
// terms not present in that comparison or use a definition as a fallback.
const digest =
  "f55d93870cd62bcd806217e9c7716f5b9412bfd569946fe63efb2e6551201117";
export async function archiveCourses(db) {
  if (process.env.WAHO_DEV_REFERENCE_MODE !== "archive") return new Map();
  validateSandbox(process.env);
  const {
    rows: [result],
  } = await db.query(`
    WITH matched AS (
      with eligible as (select distinct catalog_code from osu_planning_reference_20261212.rule_course where tree_id='30392.7ec80753e965df562316' and role in ('leaf','explicit_option') and not excluded)
select o.term_code,d.title,d.description,d.code, o.course_id,o.offering_number,d.credits_min::text lo,d.credits_max::text hi, d.attributes, d.definition_id
from osu_planning_reference_20261212.course_definition d join osu_planning_reference_20261212.course_offering o using(definition_id)
where o.term_code in ('1268','1272') and o.campus_code='COL' and d.status='A' and d.career='Undergraduate' and o.verification='exact_match'
and (d.code in(select catalog_code from eligible) or d.code in ('CSE 2221','CSE 2231','CSE 2321','CSE 2421','MATH 1150','MATH 1152','MATH 1172','PSYCH 1100','CHEM 1210','ART 2100','HISTORY 1151','BIOLOGY 1113','STAT 3470','PHYSICS 1250','MUSIC 2252'))
order by o.term_code, d.code collate "C",o.course_id
    ), evidence AS (
      SELECT jsonb_agg(to_jsonb(q) order by q.term_code,q.code collate "C") items from matched q
    )
    SELECT items,encode(sha256(convert_to(items::text,'UTF8')),'hex') digest FROM evidence`);
  if (result?.digest !== digest || result.items.length !== 135)
    throw Error("Unverified development catalog batch");
  const terms = new Map();
  for (const item of result.items) {
    if (!terms.has(item.term_code)) terms.set(item.term_code, new Map());
    terms.get(item.term_code).set(item.code, item);
  }
  console.log(
    "[dev] release02 · 135 checked Columbus course records across 1268 and 1272 · synthetic meetings, seats and student histories",
  );
  return terms;
}

const tags = {
  F1: ["Writing and information literacy", "ENGLISH 1110.01"],
  F2: [
    "Mathematical and quantitative reasoning",
    "MATH 1151",
    "MATH 1152",
    "MATH 1172",
    "STAT 3470",
  ],
  F3: ["Literary, visual and performing arts", "MUSIC 2252", "ART 2100"],
  F4: ["Historical and cultural studies", "HISTORY 1151"],
  F5: ["Natural science", "CHEM 1210", "BIOLOGY 1113", "PHYSICS 1250"],
  F6: ["Social and behavioral sciences", "PSYCH 1100", "ECON 2001.01"],
};
export function demoAttributes(code) {
  return Object.entries(tags)
    .filter(([, [, ...codes]]) => codes.includes(code))
    .map(([value, [label]]) => ({
      name: "GE2",
      value,
      description: "DEV · " + label,
    }));
}

// Keep the first three legacy 1268 ids for existing deep links, seats and simulations.
// The current 1272 demo instead uses the exact scoped identity if available.
export function catalogRows(offerings, reference, term) {
  const local = new Set(
    offerings.map(([subject, number]) => subject + " " + number),
  );
  const departments = new Map(offerings.map((row) => [row[0], row[4]]));
  const additional = Array.from(reference?.values() ?? [])
    .filter((r) => !local.has(r.code))
    .map((r) => [
      ...r.code.split(" "),
      r.title,
      Number(r.lo),
      departments.get(r.code.split(" ")[0]) ?? "DEV · " + r.code.split(" ")[0],
      r.description,
      r,
    ]);
  return [
    ...offerings.map((row, index) => {
      const [subject, number, , , dept] = row;
      const r =
        term === "1272" || index >= 3
          ? reference?.get(subject + " " + number)
          : null;
      return r
        ? [subject, number, r.title, Number(r.lo), dept, r.description, r]
        : row;
    }),
    ...additional,
  ];
}
