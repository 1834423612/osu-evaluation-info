import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { latest, projectOfferings } from "./reference-offerings.ts";
import {
  historyPageLimit,
  historyPageSize,
  referenceCampuses,
  referenceCareers,
  referenceEdition,
  refCodeParts,
  type HistoryPage,
  type HistoryRow,
  type Campus,
  type ReferenceCareer,
} from "./reference-model.ts";

type Publication = NonNullable<Awaited<ReturnType<typeof latest>>>;
type Run = {
  term: string;
  run_id: string | null;
  published_at: Date | null;
  complete: boolean;
};
type RecordRow = Parameters<typeof projectOfferings>[0][number] & {
  run_id: string;
  description: string | null;
  conflict: boolean;
  sections: number;
  documented_sections: number;
  active_sections: number;
  cancellations: number;
};
type Snapshot = Omit<HistoryPage, "page" | "nextPage">;
const limit = historyPageSize * historyPageLimit;
const algorithm = "history-4";

// The head can span two academic years. Work backwards in calendar years
// from its last term instead of compressing gaps in the publication list.
function seasons(terms: string[]) {
  if (
    !Array.isArray(terms) ||
    !terms.length ||
    terms.some((t) => !/^1\d{2}[248]$/.test(t))
  )
    throw Error("history_unavailable");
  const latest = Number([...terms].sort().at(-1));
  return [2, 4, 8]
    .flatMap((season) => {
      const last =
        latest - (latest % 10) + season - (season > latest % 10 ? 10 : 0);
      return [last - 20, last - 10, last].filter((t) => t >= 1000).map(String);
    })
    .sort();
}

// Anchor on the catalog's own publication in PostgreSQL, preserving
// microsecond precision that a round-trip through Date would lose.
// term_archives also considers pending future releases. Read each term at
// the same cutoff as latest() so that release cannot hide an approved run.
const vectorSql =
  "/* history-vector */ " +
  String.raw`
WITH anchor AS (
 SELECT published_at FROM osu_catalog.snapshot_versions WHERE run_id=$1 AND published_at<=transaction_timestamp()
)
SELECT requested.term, snapshot.run_id, snapshot.published_at,
 coalesce(snapshot.valid,false) AS complete
FROM unnest($2::text[]) AS requested(term)
CROSS JOIN anchor
LEFT JOIN LATERAL (
 SELECT r.id AS run_id,v.published_at,
  r.expected_sections=r.fetched_hits AND r.fetched_hits>0
  AND r.distinct_sections BETWEEN 1 AND r.fetched_hits
  AND r.completed_at<=v.published_at
  AND (SELECT bool_and(p.complete AND p.expected_sections=p.fetched_sections)
              AND sum(p.fetched_sections)=r.fetched_hits
       FROM osu_catalog.sync_partitions p WHERE p.run_id=r.id) AS valid
 FROM osu_catalog.sync_runs r JOIN osu_catalog.snapshot_versions v ON v.run_id=r.id
 WHERE r.status='complete' AND r.completed_at IS NOT NULL AND r.terms ? requested.term
   AND v.published_at IS NOT NULL AND v.published_at<=anchor.published_at
 ORDER BY v.published_at DESC,r.id DESC LIMIT 1
) snapshot ON true
ORDER BY requested.term`;

// Both views include hot rows and dated archive blocks. Membership counts
// are checked for entire runs before narrowing to a public campus/career.
// Timetable activity survives removal of live seat data. Cancellation and
// inactive states take precedence over positive signals from either format.
const coursesSql =
  "/* history-courses */ " +
  String.raw`
WITH chosen AS MATERIALIZED (
 SELECT r.term,r.run_id FROM jsonb_to_recordset($1::jsonb) AS r(term text,run_id uuid)
), intact AS MATERIALIZED (
 SELECT r.id FROM osu_catalog.sync_runs r
 WHERE r.id IN (SELECT run_id FROM chosen)
 AND r.distinct_sections=(SELECT count(*) FROM osu_catalog.section_snapshots s WHERE s.last_seen_run=r.id)
), courses AS MATERIALIZED (
 SELECT c.term_code term,c.last_seen_run run_id,c.course_id,c.offering_number,c.subject,c.catalog_number,
   c.subject||' '||c.catalog_number code,c.title,c.fetched_at,c.data->>'description' description,
   c.data->>'academicCareer' career,c.data->>'effectiveStatus' active,
   c.data->>'minUnits' lo,c.data->>'maxUnits' hi
 FROM chosen r JOIN intact i ON i.id=r.run_id
 JOIN osu_catalog.course_snapshots c ON c.last_seen_run=r.run_id AND c.term_code=r.term
 WHERE c.campus_code=$2 AND c.data->>'academicCareer'=$3
), classes AS (
 SELECT s.last_seen_run run_id,s.term_code term,s.course_id,s.offering_number,s.subject,s.catalog_number,
   CASE
     WHEN coalesce(nullif(trim(s.data->>'status'),''),
                   nullif(trim(s.data->>'classStatus'),''),
                   nullif(trim(s.data->>'enrollmentStatus'),'')) IS NULL THEN 'missing'
     WHEN lower(trim(s.data->>'classStatus')) IN ('cancelled','canceled','c')
       OR lower(trim(s.data->>'status')) IN ('cancelled','canceled','c')
       OR lower(trim(s.data->>'enrollmentStatus')) IN ('cancelled','canceled') THEN 'cancelled'
     WHEN lower(trim(s.data->>'classStatus')) IN ('inactive','i')
       OR lower(trim(s.data->>'enrollmentStatus')) IN ('inactive','i')
       OR lower(trim(s.data->>'status')) IN ('inactive','i') THEN 'unknown'
     WHEN lower(trim(s.data->>'classStatus')) IN ('active','a')
       OR lower(trim(s.data->>'status')) IN ('active','a') THEN 'offered'
     WHEN lower(trim(s.data->>'enrollmentStatus')) IN
       ('open','closed','full','waitlist','waitlisted','wait list','wait list only') THEN 'offered'
     ELSE 'unknown'
   END AS state
 FROM chosen r JOIN intact i ON i.id=r.run_id
 JOIN osu_catalog.section_snapshots s ON s.last_seen_run=r.run_id AND s.term_code=r.term
 WHERE s.campus_code=$2
   AND coalesce(nullif(trim(s.data->>'academicCareer'),''),$3)=$3
   AND coalesce(nullif(trim(s.data->>'career'),''),$5)=$5
), counts AS (
 SELECT run_id,term,course_id,offering_number,subject,catalog_number,count(*)::int sections,
  count(*) FILTER (WHERE state<>'missing')::int documented_sections,
  count(*) FILTER (WHERE state='offered')::int active_sections,
  count(*) FILTER (WHERE state='cancelled')::int cancellations
 FROM classes GROUP BY run_id,term,course_id,offering_number,subject,catalog_number
)
SELECT c.run_id,c.term,c.code,c.course_id,c.offering_number,c.title,c.fetched_at,c.career,
 c.description,c.active,c.lo,c.hi,NULL::jsonb AS clauses,d.definition_id IS NOT NULL AS verified,
 (o.course_id IS NOT NULL AND d.definition_id IS NULL) AS conflict,
 coalesce(k.sections,0) sections,coalesce(k.documented_sections,0) documented_sections,
 coalesce(k.active_sections,0) active_sections,coalesce(k.cancellations,0) cancellations
FROM courses c LEFT JOIN counts k USING(run_id,term,course_id,offering_number,subject,catalog_number)
LEFT JOIN osu_planning_reference_20261212.course_offering o
 ON o.term_code=c.term AND o.campus_code=$2 AND o.course_id=c.course_id AND o.offering_number=c.offering_number
LEFT JOIN osu_planning_reference_20261212.course_definition d
 ON o.verification='exact_match' AND d.definition_id=o.definition_id AND d.code=c.code
 AND d.career=c.career AND d.title=c.title AND d.description=c.description AND d.status=c.active
ORDER BY c.term COLLATE "C",c.code COLLATE "C",c.course_id COLLATE "C",c.offering_number COLLATE "C"
LIMIT $4`;

function project(rows: RecordRow[], head: Publication, campus: Campus) {
  const offerings = projectOfferings(rows, campus);
  const current = new Map<string, Set<string>>(),
    known = new Set<string>();
  const identity = (i: number) =>
    rows[i].course_id + "|" + rows[i].offering_number;
  const signature = (i: number) =>
    JSON.stringify([
      identity(i),
      rows[i].code,
      rows[i].title,
      rows[i].description,
      rows[i].career,
      rows[i].active,
      offerings[i].credits,
    ]);
  for (const [i, row] of rows.entries()) {
    if (row.run_id !== head.run_id) continue;
    const key = signature(i);
    for (const field of [row.code, identity(i)]) {
      const values = current.get(field) ?? new Set<string>();
      values.add(key);
      current.set(field, values);
    }
    if (
      row.verified &&
      offerings[i].status === "fixed" &&
      row.description?.trim()
    )
      known.add(key);
  }
  const supported = new Set<string>(),
    bad = new Set<string>(),
    seen = new Set<string>();
  for (const [i, row] of rows.entries()) {
    const key = row.term + "|" + identity(i);
    if (seen.has(key)) bad.add(row.term);
    seen.add(key);
    // A feed with no section states anywhere in this campus/career term
    // provides no history. Preserve per-course unknowns in supported terms.
    if (row.documented_sections > 0) supported.add(row.term);
  }
  const entries: HistoryRow[] = [];
  for (const [i, row] of rows.entries()) {
    const item = offerings[i];
    if (
      !supported.has(row.term) ||
      bad.has(row.term) ||
      !refCodeParts(row.code) ||
      !/^\d+$/.test(item.courseId) ||
      !/^\d+$/.test(item.offering) ||
      !row.title.trim()
    )
      continue;
    const key = signature(i);
    const mismatch = [row.code, identity(i)].some((field) => {
      const anchors = current.get(field);
      return anchors && (anchors.size > 1 || !anchors.has(key));
    });
    let state: HistoryRow["state"] = "unknown";
    if (item.status === "ambiguous" || mismatch || row.conflict)
      state = "ambiguous";
    else if (
      known.has(key) &&
      item.status === "fixed" &&
      item.credits !== null &&
      item.credits > 0
    ) {
      if (row.active_sections > 0) state = "offered";
      else if (row.sections > 0 && row.cancellations === row.sections)
        state = "absent";
    }
    entries.push({
      term: row.term,
      code: row.code,
      courseId: item.courseId,
      offering: item.offering,
      title: item.title,
      state,
      credits: state === "offered" ? item.credits : null,
    });
  }
  return { entries, supported, bad };
}
async function load(
  client: PoolClient,
  head: Publication,
  runs: Run[],
  campus: Campus,
  career: ReferenceCareer,
  version: string,
): Promise<Snapshot> {
  const valid = runs.filter((r) => r.complete && r.run_id);
  const { rows } = await client.query<RecordRow>(coursesSql, [
    JSON.stringify(valid),
    campus,
    referenceCareers[career],
    limit + 1,
    career,
  ]);
  if (rows.length > limit) throw Error("history_unavailable");
  const { entries, supported, bad } = project(rows, head, campus);
  const terms = runs.map((r) => ({
    term: r.term,
    complete: r.complete && supported.has(r.term) && !bad.has(r.term),
    publishedAt: r.published_at?.toISOString() ?? null,
  }));
  await client.query("COMMIT");
  return {
    campus,
    career,
    publication: head.run_id,
    asOf: head.published_at.toISOString(),
    version,
    terms,
    entries,
  };
}

export function historyReader(db: Pool) {
  // Page slices share one immutable cohort. A header read on every request
  // catches a quarantined older term even when the current head is unchanged.
  const cache = new Map<
    string,
    { expires: number; promise: Promise<Snapshot> }
  >();
  async function snapshot(campus: Campus, career: ReferenceCareer) {
    const client = await db.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const head = await latest(client);
      if (!head?.complete) throw Error("history_unavailable");
      const requested = seasons(head.terms);
      const { rows } = await client.query<Run>(vectorSql, [
        head.run_id,
        requested,
      ]);
      if (
        rows.length !== requested.length ||
        rows.some((r, i) => r.term !== requested[i])
      )
        throw Error("history_unavailable");
      const version = createHash("sha256")
        .update(
          JSON.stringify([
            algorithm,
            referenceEdition,
            historyPageSize,
            head.run_id,
            head.published_at,
            rows,
          ]),
        )
        .digest("hex");
      const key = [campus, career, version].join(":");
      const hit = cache.get(key);
      if (hit && hit.expires > Date.now()) {
        await client.query("COMMIT");
        return hit.promise;
      }
      if (cache.size >= 4) cache.delete(cache.keys().next().value!);
      const promise = load(client, head, rows, campus, career, version);
      cache.set(key, { expires: Date.now() + 60_000, promise });
      try {
        return await promise;
      } catch (error) {
        if (cache.get(key)?.promise === promise) cache.delete(key);
        throw error;
      }
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }
  return async (
    campus: Campus,
    career: ReferenceCareer,
    page: number,
  ): Promise<HistoryPage> => {
    if (
      !referenceCampuses.includes(campus) ||
      !Object.hasOwn(referenceCareers, career) ||
      !Number.isInteger(page) ||
      page < 0 ||
      page >= historyPageLimit
    )
      throw Error("not_found");
    const { entries, ...meta } = await snapshot(campus, career);
    const start = page * historyPageSize;
    if (page > 0 && start >= entries.length) throw Error("not_found");
    return structuredClone({
      ...meta,
      page,
      nextPage: start + historyPageSize < entries.length ? page + 1 : null,
      entries: entries.slice(start, start + historyPageSize),
    });
  };
}
