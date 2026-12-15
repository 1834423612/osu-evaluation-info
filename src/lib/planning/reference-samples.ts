import { validateSandbox } from "../development/validate.ts";
import type { Pool } from "pg";
import { oldSubjectNumber, publishedSemesterSample } from "./public-samples.ts";
import { sampleNumbers } from "./sample-numbers.ts";
import {
  referenceEdition,
  refCodeParts,
  type RefSample,
  type SampleDetail,
  type SampleIndex,
  type SampleCourseRef,
  type SamplePeriod,
} from "./reference-model.ts";

// OSU sources are provenance links. Do not pass query strings, credentials or
// fragments from a harvested document to the browser.
export function safeSource(raw: string | null) {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      /(^|\.)(osu|ohio-state)\.edu$/i.test(u.hostname)
    )
      return u.origin + u.pathname;
  } catch {
    return null;
  }
  return null;
}

/** A small local edition is only valid inside the managed loopback sandbox.
 * A public UI flag alone must never weaken a production completeness check. */
export async function syntheticEdition(db: Pool) {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.NEXT_PUBLIC_WAHO_SANDBOX !== "1"
  )
    return false;
  try {
    validateSandbox(process.env);
  } catch {
    return false;
  }
  const { rowCount } = await db.query(
    `
    SELECT 1 FROM osu_planning_reference_20261212.edition
    WHERE id='waho-dev-synthetic' AND current_user='waho_local'
    AND current_database()=$1 AND inet_server_addr()='127.0.0.1'::inet
    AND EXISTS (SELECT 1 FROM public.waho_sandbox WHERE generation ~ '^[a-f0-9]{16}$')`,
    [new URL(process.env.DATABASE_URL!).pathname.slice(1)],
  );
  return rowCount === 1;
}

export async function loadExampleIndex(db: Pool): Promise<SampleIndex> {
  const { rows } = await db.query<Omit<RefSample, "candidate">>(`
    WITH uses AS (
      SELECT plan_id, array_agg(DISTINCT usage_class ORDER BY usage_class) usage
      FROM osu_planning_reference_20261212.advisory_schedule GROUP BY plan_id
    ), programs AS (
      SELECT plan_id, array_agg(DISTINCT program_id::int ORDER BY program_id::int) ids
      FROM osu_planning_reference_20261212.plan_program GROUP BY plan_id
    )
    SELECT s.plan_id id, s.plan_title title, s.specialization focus, s.campus,
      s.academic_year AS year,s.plan_version AS version,s.plan_type AS type,
      to_jsonb(s)->>'ge_system' AS "geSystem",
      s.publication_status publication, s.review_state review, coalesce(p.ids,'{}') AS "programIds",
      s.semester_count semesters,s.period_count periods, d.source_url url,
      d.checked_at::text "checkedAt",s.verified_audit_version::int "verifiedVersion",
      coalesce(u.usage,'{}') AS usage
    FROM osu_planning_reference_20261212.study_plan s
      JOIN osu_planning_reference_20261212.source_document d USING(document_id)
      LEFT JOIN programs p USING(plan_id) LEFT JOIN uses u USING(plan_id)
    ORDER BY s.academic_year DESC NULLS LAST,s.plan_title,s.plan_id`);
  const synthetic = rows.length === 2 && (await syntheticEdition(db));
  if (!synthetic && rows.length !== 733) throw Error("incomplete_samples");
  const samples = rows.map((row) => {
    const url = synthetic
      ? "/api/planning/reference?view=sample&example=" +
        encodeURIComponent(row.id)
      : safeSource(row.url);
    if (!url) throw Error("untrusted_source");
    return {
      ...row,
      url,
      checkedAt: row.checkedAt ? new Date(row.checkedAt).toISOString() : null,
      candidate: publishedSemesterSample(row),
    };
  });
  return { edition: referenceEdition, samples };
}

// A number is an evidence-backed lookup key for this exact source, item and
// program. No PDF units, history or sample code is authoritative for enrollment.
export async function loadSample(
  db: Pool,
  sample: RefSample,
  programId: number | null,
): Promise<SampleDetail> {
  if (
    programId === null
      ? sample.programIds.length > 0
      : !sample.programIds.includes(programId)
  )
    throw Error("not_found");
  type Row = Omit<SamplePeriod, "items"> & {
    item: number | null;
    wording: string;
    type: string;
    locator: string | null;
    calendar: string | null;
    courses: SampleCourseRef[];
  };
  const { rows } = await db.query<Row>(
    `
    WITH codes AS (
      SELECT term_order,item_order,jsonb_agg(jsonb_build_object(
        'printed',source_code,'code',catalog_lookup_key,'status',number_status,
        'relation',relationship,'versionId',version_id,'route',route_key)
        ORDER BY source_code,version_id,route_key,relationship) courses
      FROM osu_planning_reference_20261212.resolved_plan_courses
      WHERE plan_id=$1 AND program_id IS NOT DISTINCT FROM $2::bigint
      GROUP BY term_order,item_order
    )
    SELECT t.term_order AS "order",t.label,t.year_index AS year,t.season,
      to_jsonb(t)->'metadata'->>'calendar' AS calendar,
      i.item_order item,i.wording,i.item_type AS type,i.locator,coalesce(c.courses,'[]') courses
    FROM osu_planning_reference_20261212.study_period t
      LEFT JOIN osu_planning_reference_20261212.plan_item i USING(plan_id,term_order)
      LEFT JOIN codes c USING(term_order,item_order)
    WHERE t.plan_id=$1 ORDER BY t.term_order,i.item_order`,
    [sample.id, programId],
  );
  const numbers = await sampleNumbers(
    db,
    sample,
    rows.filter((row) => row.item !== null),
  );
  const byTerm = new Map<number, SamplePeriod>();
  for (const row of rows) {
    let period = byTerm.get(row.order);
    if (!period) {
      period = {
        order: row.order,
        label: row.label,
        year: row.year,
        season: row.season,
        items: [],
      };
      byTerm.set(row.order, period);
    }
    if (row.item === null) continue;
    const courses = row.courses.map((c) => ({
      ...c,
      code:
        c.relation === "example_placement" &&
        (c.status === "confirmed" || c.status === "as_printed_number_only") &&
        c.code &&
        !oldSubjectNumber(c.code) &&
        refCodeParts(c.code)
          ? c.code
          : null,
    }));
    period.items.push({
      order: row.item,
      label: row.wording,
      type: row.type,
      locator: row.locator,
      courses,
      numbers: numbers.get(row),
    });
  }
  if (byTerm.size !== sample.periods) throw Error("incomplete_periods");
  return {
    edition: referenceEdition,
    sample,
    programId,
    periods: [...byTerm.values()],
  };
}
