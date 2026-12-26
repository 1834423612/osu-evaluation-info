import type { Pool } from "pg";
import { domainSchema } from "../user-data/namespace.ts";
import { referenceCampuses, refCodeParts } from "./reference-model.ts";

type Title = { code: string; title: string | null };
const history = domainSchema("history_title");
const limit = 15000;

// An unpublished future term may use the last published same season for
// display. Never borrow a later title for a past or missing semester.
const headSql = `
WITH published AS (
 SELECT DISTINCT ON (term_code) term_code,r.id run_id,
        r.expected_sections=r.fetched_hits AND r.fetched_hits>0 AS complete
 FROM osu_catalog.sync_runs r
 JOIN osu_catalog.snapshot_versions v ON v.run_id=r.id
 CROSS JOIN LATERAL jsonb_array_elements_text(r.terms) t(term_code)
 WHERE r.status='complete' AND r.completed_at IS NOT NULL
   AND v.published_at<=transaction_timestamp()
 ORDER BY term_code,v.published_at DESC,r.id DESC
)
SELECT term_code,run_id FROM published
 WHERE complete AND (term_code=$1 OR (
   $1>(SELECT max(term_code) FROM published)
   AND right(term_code,1)=right($1,1) AND term_code::int >= $1::int-60
 )) ORDER BY term_code DESC LIMIT 1`;
const catalogSql = `
 SELECT subject||' '||catalog_number code,min(title) title
 FROM osu_catalog.course_snapshots
 WHERE term_code=$1 AND campus_code=$2 AND last_seen_run=$3
 GROUP BY subject,catalog_number
 HAVING count(distinct course_id)=1 AND count(distinct title)=1
 AND count(distinct coalesce(data->>'academicCareer',''))=1 LIMIT 15001`;
const editionSql = `
 SELECT d.code,min(d.title) title
 FROM osu_planning_reference_20261212.course_offering o
 JOIN osu_planning_reference_20261212.course_definition d USING(definition_id)
 WHERE o.term_code=$1 AND o.campus_code=$2 AND o.verification='exact_match'
 GROUP BY d.code HAVING count(distinct o.course_id)=1 AND count(distinct d.title)=1
 AND count(distinct d.career)=1 LIMIT 15001`;

// This endpoint serves display labels only. It is never a source for credits,
// evidence of an offered class, seat counts, or degree completion.
export async function readExportTitles(request: Request, pool: () => Pool) {
  const q = new URL(request.url).searchParams,
    campus = q.get("campus"),
    term = q.get("term");
  const failure = (status: number) =>
    Response.json(
      { error: "titles_unavailable" },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  if (
    q.size !== 2 ||
    !campus ||
    !referenceCampuses.some((c) => c === campus) ||
    !term ||
    !/^1\d{2}[248]$/.test(term)
  )
    return failure(400);
  try {
    const db = pool();
    const head = (
      await db.query<{ term_code: string; run_id: string }>(headSql, [term])
    ).rows[0];
    request.signal.throwIfAborted();
    const observedTerm = head?.term_code ?? term;
    const rows = head
      ? (await db.query<Title>(catalogSql, [observedTerm, campus, head.run_id]))
          .rows
      : (await db.query<Title>(editionSql, [term, campus])).rows;
    if (!head && !rows.length) {
      try {
        const historic = await db.query<Title>(
          `
        SELECT t.subject||' '||t.catalog code,t.title FROM ${history}.title t
        JOIN ${history}.batch b ON b.id=t.batch_id
        WHERE t.strm=$1 AND t.campus=$2 AND b.rolled_back_at IS NULL
        AND b.published_at<=transaction_timestamp() LIMIT 15001`,
          [Number(term), campus],
        );
        rows.push(...historic.rows);
      } catch (error) {
        // Local sandboxes can lack the optional bulletin tables.
        if (
          !["42P01", "3F000"].includes((error as { code?: string }).code ?? "")
        )
          throw error;
      }
    }
    if (rows.length > limit) return failure(503);
    const titles = rows.flatMap(({ code, title }) =>
      refCodeParts(code) && title?.trim() && title.length <= 400
        ? [[code, title.trim()]]
        : [],
    );
    const body = JSON.stringify({ campus, term, observedTerm, titles });
    if (Buffer.byteLength(body) > 2_500_000) return failure(503);
    return new Response(body, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=120, s-maxage=300",
      },
    });
  } catch {
    return failure(503);
  }
}
