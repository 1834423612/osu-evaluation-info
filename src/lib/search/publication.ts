import type { PoolClient } from "pg";
import type { CatalogTerm } from "../catalog/types";

type PublicationRow = {
  run: string;
  term: string;
  completed_at: string | Date;
  terms: CatalogTerm[];
};

/** Resolve the pointer and term labels in the same database snapshot. */
export async function readSearchPublication(
  connection: Pick<PoolClient, "query">,
  term?: string,
  run?: string,
) {
  const {
    rows: [row],
  } = await connection.query<PublicationRow>(
    `WITH available AS MATERIALIZED (
       SELECT term_code,run_id,completed_at,label,source_status FROM osu_catalog.term_archives
     ), selected AS (
       SELECT term_code,run_id FROM available WHERE $1::text IS NULL OR term_code=$1
       ORDER BY (source_status='listed') DESC,term_code DESC LIMIT 1
     )
     SELECT s.term_code AS term,r.id AS run,r.completed_at,
       (SELECT jsonb_agg(jsonb_build_object('code',term_code,'label',label,
         'sourceStatus',source_status,'snapshotAt',completed_at::text) ORDER BY term_code DESC)
        FROM available) AS terms
     FROM selected s JOIN osu_catalog.sync_runs r ON r.id=coalesce($2::uuid,s.run_id)
       AND r.status='complete' AND r.completed_at IS NOT NULL AND r.terms ? s.term_code
     JOIN osu_catalog.snapshot_versions v ON v.run_id=r.id AND v.published_at IS NOT NULL`,
    [term ?? null, run ?? null],
  );
  if (!row) throw new Error("Published search generation unavailable");
  return {
    run: row.run,
    term: row.term,
    snapshotAt: new Date(row.completed_at).toISOString(),
    terms: row.terms,
  };
}
