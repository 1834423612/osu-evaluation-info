import { campusRecords, syntheticCampusRows } from "./planning-mansfield.mjs";
import { validateSandbox } from "./environment.mjs";

// Keep the original class-number slots stable in existing local drafts.
export const campusFixtures = {
  COL: { name: "Columbus", slot: 0 },
  LMA: { name: "Lima", slot: 3 },
  MNS: { name: "Mansfield", slot: 2 },
  MRN: { name: "Marion", slot: 4 },
  NWK: { name: "Newark", slot: 5 },
  WST: { name: "Wooster", slot: 6 },
};

// Independently checked against the release02 local archive. Only exact
// campus rows are eligible, including the gaps for Wooster in autumn.
async function regionalArchive(db) {
  const {
    rows: [batch],
  } = await db.query(`
 WITH matched AS (
  SELECT o.term_code,o.campus_code,d.title,d.description,d.code,o.course_id,o.offering_number,
    d.credits_min::text lo,d.credits_max::text hi,d.attributes,d.definition_id
  FROM osu_planning_reference_20261212.course_definition d
  JOIN osu_planning_reference_20261212.course_offering o USING(definition_id)
  WHERE o.term_code IN ('1268','1272') AND d.status='A' AND d.career='Undergraduate' AND o.verification='exact_match'
    AND o.campus_code IN ('LMA','MRN','NWK','WST')
    AND d.code IN ('MATH 1151','ENGLISH 1110.01','PSYCH 1100','GENED 1201','CSE 1223','ECON 2001.01','CHEM 1210')
 ), evidence AS (
  SELECT jsonb_agg(to_jsonb(q) ORDER BY q.term_code,q.campus_code COLLATE "C",q.code COLLATE "C",q.course_id,q.offering_number) items FROM matched q
 )
 SELECT items,encode(sha256(convert_to(items::text,'UTF8')),'hex') digest FROM evidence`);
  if (
    batch?.digest !==
      "a188bf985d245524ca96e387fd9f6e0bc270940f007e4ff701dd33bbe12d2d17" ||
    batch.items.length !== 46
  )
    throw Error("Unverified development regional offerings");
  return batch.items;
}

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
  const records = [
    ...result.items.map((item) => ({ ...item, campus_code: "COL" })),
    ...(await campusRecords(db)),
    ...(await regionalArchive(db)),
  ];
  for (const item of records) {
    if (!terms.has(item.term_code)) terms.set(item.term_code, []);
    const term = terms.get(item.term_code);
    if (
      term.some(
        (row) => row.campus_code === item.campus_code && row.code === item.code,
      )
    )
      throw Error("Ambiguous DEV campus offering");
    term.push(item);
  }
  console.log(
    "[dev] release02 · 135 Columbus records and 137 additional checked records across six campuses in 1268 and 1272 · synthetic meetings, seats and student histories",
  );
  return terms;
}

const tags = {
  F1: ["Writing and information literacy", "ENGLISH 1110.01"],
  F2: [
    "Mathematical and quantitative reasoning",
    "MATH 1131",
    "MATH 1150",
    "CSE 2111",
    "MATH 1151",
    "MATH 1152",
    "MATH 1172",
    "STAT 3470",
  ],
  F3: [
    "Literary, visual and performing arts",
    "MUSIC 2252",
    "ART 2100",
    "COMPSTD 1100",
  ],
  F4: ["Historical and cultural studies", "HISTORY 1151", "CIVICLL 2120"],
  F5: [
    "Natural science",
    "CHEM 1210",
    "BIOLOGY 1113",
    "PHYSICS 1250",
    "ANTHROP 2200",
  ],
  F6: [
    "Social and behavioral sciences",
    "PSYCH 1100",
    "ECON 2001.01",
    "ECON 2002.01",
    "CIVICLL 2110",
  ],
  F7: ["Race, ethnicity and gender diversity", "COMPSTD 1100"],
  S1: ["Launch or connection", "GENED 1201", "GENED 2601.01"],
  S2: ["Reflection", "GENED 4001"],
  T1: ["Citizenship", "HISTORY 3676", "INTSTDS 3450", "CIVICLL 2000"],
  T3: ["Health and well-being", "KNHES 2995"],
  H2: ["High-impact practice", "KNHES 2995"],
  CIV: ["Civic literacy", "CIVICLL 2110", "CIVICLL 2120"],
};
export function demoAttributes(code) {
  return Object.entries(tags)
    .filter(([, [, ...codes]]) => codes.includes(code))
    .map(([value, [label]]) => ({
      name: value === "CIV" ? "CIV" : "GE2",
      value,
      description: "DEV · " + label,
    }));
}

// Keep existing Columbus positions (including ids derived from them).
// The first three 1268 links predate the archive and are intentionally
// synthetic. A regional offering never shares its course data by default.
export function catalogRows(offerings, archive, term) {
  const rows = new Map();
  const add = (campus, row) => {
    const key = row[0] + " " + row[1];
    if (!rows.has(key)) rows.set(key, new Map());
    rows.get(key).set(campus, row);
  };
  for (const row of offerings) add("COL", row);
  if (term !== "1268" && term !== "1272") {
    for (const index of [2, 16]) add("MNS", offerings[index]);
    return [...rows.values()];
  }

  const departments = new Map(offerings.map((row) => [row[0], row[4]]));
  if (!archive.size) {
    for (const [campus, row] of syntheticCampusRows(
      offerings,
      term,
      departments,
    ))
      add(campus, row);
    for (const campus of ["LMA", "MRN", "NWK", "WST"]) {
      const labels = ["PSYCH 1100", "CHEM 1210", "ENGLISH 1110.01"];
      if (campus !== "WST" || term === "1272")
        labels.push("MATH 1151", "GENED 1201");
      if (campus !== "WST") labels.push("ECON 2001.01");
      if (campus === "NWK") labels.push("CSE 1223");
      for (const code of labels) {
        const source = rows.get(code)?.get("COL");
        if (!source) throw Error("Missing synthetic course template " + code);
        const row = source.slice(0, 6);
        row[5] = "DEV · " + campus + " · " + row[2];
        add(campus, row);
      }
    }
  } else {
    const legacy = new Set(
      offerings.slice(0, 3).map((row) => row[0] + " " + row[1]),
    );
    for (const r of archive.get(term)) {
      if (r.campus_code === "COL" && term === "1268" && legacy.has(r.code))
        continue;
      const [subject, number] = r.code.split(" ");
      add(r.campus_code, [
        subject,
        number,
        r.title,
        Number(r.lo),
        departments.get(subject) ?? "DEV · " + subject,
        r.description,
        r,
      ]);
    }
  }
  return [...rows.values()];
}
