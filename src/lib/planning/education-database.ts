import type { Pool } from "pg";
import { referenceEdition } from "./reference-model.ts";
import { safeSource, syntheticEdition } from "./reference-samples.ts";
import {
  projectEducation,
  type EducationIndex,
  type EducationResults,
  type Selection,
  type Offering,
  type Listed,
} from "./education-model.ts";

const schema = "osu_planning_reference_20261212";
const publication = `SELECT v.run_id,v.published_at,s.terms,(s.expected_sections=s.fetched_hits AND s.fetched_hits>0) complete
 FROM osu_catalog.snapshot_versions v JOIN osu_catalog.sync_runs s ON s.id=v.run_id
 WHERE s.status='complete' AND s.completed_at IS NOT NULL AND v.published_at IS NOT NULL
 ORDER BY v.published_at DESC,v.run_id DESC LIMIT 1`;
function missingCatalog(error: unknown) {
  return ["42P01", "3F000"].includes((error as { code?: string }).code ?? "");
}
async function terms(db: Pool): Promise<string[]> {
  try {
    const {
      rows: [head],
    } = await db.query(publication);
    return head?.complete && Array.isArray(head.terms)
      ? head.terms
          .filter((t: string) => /^1\d\d[248]$/.test(t))
          .sort()
          .reverse()
      : [];
  } catch (error) {
    if (missingCatalog(error)) return [];
    throw error;
  }
}
function clean<T extends { url: string | null }>(x: T) {
  return { ...x, url: safeSource(x.url) };
}
async function documents(db: Pool): Promise<Omit<EducationIndex, "terms">> {
  const edition = await db.query(
    `SELECT id FROM ${schema}.edition WHERE id='osu-ref-20261212' AND assembled_at='2026-12-13T06:43:35.524504Z'::timestamptz`,
  );
  const synthetic = edition.rowCount !== 1 && (await syntheticEdition(db));
  if (edition.rowCount !== 1 && !synthetic) throw Error("unknown_edition");
  const categories = await db.query<
    EducationIndex["categories"][number]
  >(`SELECT DISTINCT attribute_value id,attribute_label label FROM ${schema}.catalog_attribute
 WHERE (attribute='GE2' AND attribute_value ~ '^[FTSH][1-8]$') OR (attribute='CIV' AND attribute_value='CIV') ORDER BY id`);
  const lists = await db.query<
    EducationIndex["lists"][number]
  >(`SELECT g.source_scope scope,g.printed_edition edition,g.audience,d.source_url url,array_agg(DISTINCT category ORDER BY category) categories
 FROM ${schema}.education_group g JOIN ${schema}.source_document d USING(document_id)
 WHERE g.source_scope IN ('BA','BS','PPA') AND g.printed_edition='AU2026'
 GROUP BY 1,2,3,4 ORDER BY 1`);
  const rules = await db.query<
    EducationIndex["rules"][number]
  >(`SELECT r.policy_id id,r.scope,r.topic,r.label,r.locator,d.source_url url,
 jsonb_strip_nulls(jsonb_build_object(
   'seminars', r.logic->'standard', 'transfer', r.logic->'verify_variant',
   'areas', r.logic->'all_categories', 'calculus', r.logic->'college_choose_one',
   'grade', r.logic->'ge_grade_min', 'gradingExceptions', r.logic->'review_mandatory_SU',
   'majorThemeLimit', r.logic->'theme_major_courses_max',
   'entry', r.logic->'regular_OSU_entry_from',
   'graduation', r.logic->'graduation_from', 'planningFrom', r.logic->'bdp_display_from_entry'
 )) criteria
 FROM ${schema}.education_rule r JOIN ${schema}.source_document d USING(document_id)
 WHERE r.scope IN ('UG','CIV','ASC') OR (r.scope IN ('BA','BS','PPA') AND r.published_for='AU2026')
UNION ALL SELECT p.document_id,'CIV',p.topic,p.label,p.locator,d.source_url,
 jsonb_strip_nulls(jsonb_build_object('graduation',p.value->'graduation_from','planningFrom',p.value->'automatic_bdp_for_entry_from'))
 FROM ${schema}.policy_evidence p JOIN ${schema}.source_document d USING(document_id)
 WHERE p.topic='civic_literacy' AND p.scope IN ('reference_only','verify_overlap_and_exception','cohort_review') ORDER BY 2,1`);
  if (
    lists.rowCount !== 3 ||
    categories.rowCount !== (synthetic ? 6 : 23) ||
    !rules.rows.some((r) => r.id === "GEN.foundations")
  )
    throw Error("incomplete_edition");
  return {
    edition: referenceEdition,
    categories: categories.rows,
    lists: lists.rows.map(clean),
    rules: rules.rows.map(clean),
  };
}
async function loadList(db: Pool, { scope, category }: Selection) {
  if (scope === "UG") return [];
  // education_evidence joins education_group and education_option to many
  // historical offerings. Keep each printed occurrence, never a historic tag or unit.
  const { rows } = await db.query<Listed>(
    `SELECT DISTINCT ON (position,ordinal)
 position||'.'||ordinal AS key,code,role,partner_code partner,partner_relation relation,review_flags flags,
 first_course_term AS first,last_course_term AS last,locator,qualifier,
 CASE WHEN code IS NULL THEN printed_line ELSE '' END AS line
 FROM ${schema}.education_evidence
 WHERE source_scope=$1 AND printed_edition='AU2026' AND category=$2 AND NOT grants_automatic_credit
 ORDER BY position,ordinal`,
    [scope, category],
  );
  return rows;
}
async function offerings(db: Pool, { campus, term }: Selection) {
  const empty = { live: null, publishedAt: null };
  if (!term) return empty;
  try {
    // Read the publication head and all candidates in the same SQL snapshot.
    // Keep duplicates for identity checks even when only one carries the tag.
    const { rows } = await db.query<Offering & { publishedAt: Date }>(
      `WITH head AS (${publication})
 SELECT s.subject||' '||s.catalog_number code,s.title,s.data->>'academicCareer' career,s.data->>'effectiveStatus' active,
 s.data->>'minUnits' lo,s.data->>'maxUnits' hi,h.published_at "publishedAt",
 CASE WHEN jsonb_typeof(s.data->'courseAttributes')='array' THEN
 ARRAY(SELECT a->>'value' FROM jsonb_array_elements(s.data->'courseAttributes') a
 WHERE a->>'name'='GE2' AND a->>'value' ~ '^[FTSH][1-8]$' OR a->>'name'='CIV' AND a->>'value'='CIV') END tags
 FROM head h JOIN osu_catalog.course_snapshots s ON s.last_seen_run=h.run_id
 WHERE h.complete AND to_jsonb(h.terms) ? $1::text AND s.term_code=$1 AND s.campus_code=$2
 AND s.data->>'academicCareer'='Undergraduate' ORDER BY s.subject,s.catalog_number`,
      [term, campus],
    );
    return rows.length
      ? { live: rows, publishedAt: new Date(rows[0].publishedAt).toISOString() }
      : empty;
  } catch (error) {
    if (missingCatalog(error)) return empty;
    throw error;
  }
}

export function educationReader(db: Pool) {
  let docs: ReturnType<typeof documents> | undefined;
  function release() {
    return (docs ??= documents(db).catch((err) => {
      docs = undefined;
      throw err;
    }));
  }
  const cache = new Map<
    string,
    { expires: number; value: ReturnType<typeof offerings> }
  >();
  function catalog(sel: Selection) {
    const key = sel.term + sel.campus;
    const hit = cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;
    if (cache.size >= 6) cache.delete(cache.keys().next().value!);
    const value = offerings(db, sel).catch((err) => {
      if (cache.get(key)?.value === value) cache.delete(key);
      throw err;
    });
    cache.set(key, { expires: Date.now() + 60000, value });
    return value;
  }
  return {
    async index(): Promise<EducationIndex> {
      return { ...(await release()), terms: await terms(db) };
    },
    async courses(sel: Selection): Promise<EducationResults> {
      const index = await release();
      if (
        !index.categories.some((c) => c.id === sel.category) ||
        (sel.scope !== "UG" &&
          !index.lists.some(
            (s) => s.scope === sel.scope && s.categories.includes(sel.category),
          ))
      )
        throw Error("invalid_context");
      const [listed, { live, publishedAt }] = await Promise.all([
        loadList(db, sel),
        catalog(sel),
      ]);
      return {
        ...sel,
        publishedAt,
        tagsAvailable: !!live?.some((row) => row.tags !== null),
        rows: projectEducation(listed, live, sel),
      };
    },
  };
}
