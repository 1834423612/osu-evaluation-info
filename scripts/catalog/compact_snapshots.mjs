import { pathToFileURL } from "node:url";
import {
  CATALOG_LOCK,
  createCatalogClient,
  loadCatalogEnvironment,
  requireCatalogSchema,
  withPageTransaction,
} from "./database.mjs";

const keys = {
  course: ["term_code", "course_id", "offering_number", "campus_code"],
  section: ["term_code", "class_number"],
};

// Use the writer's lock for just one atomic page. Another session can publish,
// recover or migrate between pages; the next page rechecks the current tiers.
async function lockMaintenancePage(client) {
  const result = await client.query(
    "SELECT pg_try_advisory_xact_lock($1) AS locked",
    [CATALOG_LOCK],
  );
  if (!result.rows[0].locked)
    throw Object.assign(
      new Error("Catalog writer holds the maintenance lock."),
      { code: "CATALOG_LOCK_BUSY" },
    );
}

/** Keyset checkpoints commit with each inline rewrite. */
export async function compactSnapshotChunk(client, limit = 500) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 5000)
    throw Error("Compaction batch size must be 1..5000.");
  return withPageTransaction(client, async () => {
    await lockMaintenancePage(client);
    const {
      rows: [work],
    } = await client.query(
      "SELECT run_id,source,last_key FROM osu_catalog.compaction_queue ORDER BY run_id,source LIMIT 1 FOR UPDATE",
    );
    if (!work) return null;
    const fields = keys[work.source],
      table = "osu_catalog." + work.source + "_snapshot_rows";
    const after = work.last_key.length
      ? "AND (" +
        fields.join(",") +
        ") > (" +
        fields.map((_, i) => "$" + (i + 3)).join(",") +
        ")"
      : "";
    const { rows } = await client.query(
      `WITH chunk AS (
        SELECT ctid,${fields.join(",")} FROM ${table}
        WHERE last_seen_run=$1 AND payload_id IS NULL ${after}
        ORDER BY ${fields.join(",")} LIMIT $2
      ), moved AS (
        UPDATE ${table} r SET payload_id=osu_catalog.intern_snapshot_payload(r.data),data=NULL
        FROM chunk c WHERE r.ctid=c.ctid RETURNING ${fields.map((f) => "c." + f).join(",")}
      ) SELECT ARRAY[${fields.join(",")}] AS key,count(*) OVER()::int AS n FROM moved
        ORDER BY ${fields.map((field) => field + " DESC").join(",")} LIMIT 1`,
      [work.run_id, limit, ...work.last_key],
    );
    const count = rows[0]?.n ?? 0;
    if (count < limit)
      await client.query(
        "DELETE FROM osu_catalog.compaction_queue WHERE run_id=$1 AND source=$2",
        [work.run_id, work.source],
      );
    else
      await client.query(
        "UPDATE osu_catalog.compaction_queue SET last_key=$3 WHERE run_id=$1 AND source=$2",
        [work.run_id, work.source, rows[0].key],
      );
    return { run: work.run_id, source: work.source, rows: count };
  });
}

// Discover work on the physical indexes. A multi-term run can be hot for one
// term and archived for another. Failed or unpublished runs never consume slots.
const nextTermSql = `WITH publications AS (
  SELECT r.id AS run,t.term,r.started_at,r.status,v.published_at,
    r.status='complete' AND v.published_at IS NOT NULL AS accepted
  FROM osu_catalog.sync_runs r LEFT JOIN osu_catalog.snapshot_versions v ON v.run_id=r.id
  CROSS JOIN LATERAL jsonb_array_elements_text(r.terms) t(term)
), tiers AS (
  SELECT *,accepted AND count(*) FILTER (WHERE accepted) OVER (
    PARTITION BY term ORDER BY published_at DESC NULLS LAST,run DESC ROWS UNBOUNDED PRECEDING
  )<=3 AS hot FROM publications
)
SELECT run,term,hot FROM tiers t WHERE
  (hot AND EXISTS(SELECT FROM osu_catalog.archive_observations o WHERE o.last_seen_run=t.run AND o.term_code=t.term))
  OR (NOT hot AND status IN ('complete','failed') AND started_at<now()-interval '6 hours'
    AND NOT EXISTS(SELECT FROM osu_catalog.compaction_queue q WHERE q.run_id=t.run)
    AND (EXISTS(SELECT FROM osu_catalog.course_snapshot_rows c WHERE c.last_seen_run=t.run AND c.term_code=t.term)
      OR EXISTS(SELECT FROM osu_catalog.section_snapshot_rows s WHERE s.last_seen_run=t.run AND s.term_code=t.term)))
ORDER BY hot DESC,started_at,run,term LIMIT 1`;

// A prior page is only a hint. Verify it under the writer lock using the
// publication-order index before touching more rows of the same term.
const currentTierSql = `SELECT r.id AS run,$2::text AS term,r.id IN (
    SELECT v.run_id FROM osu_catalog.snapshot_versions v JOIN osu_catalog.sync_runs a ON a.id=v.run_id
    WHERE v.published_at IS NOT NULL AND a.status='complete' AND a.terms ? $2
    ORDER BY v.published_at DESC,v.run_id DESC LIMIT 3
  ) AS hot FROM osu_catalog.sync_runs r WHERE r.id=$1 AND r.terms ? $2
  AND r.status IN ('complete','failed') AND r.started_at<now()-interval '6 hours'
  AND NOT EXISTS(SELECT FROM osu_catalog.compaction_queue q WHERE q.run_id=r.id)`;

async function moveTermPage(client, candidate, size, previousSource) {
  const { run, term, hot } = candidate;
  if (hot) {
    const {
      rows: [{ n }],
    } = await client.query(
      "SELECT osu_catalog.restore_snapshot_block($1,$2) AS n",
      [run, term],
    );
    return n ? { ...candidate, rows: n } : null;
  }
  for (const source of previousSource === "section"
    ? ["section"]
    : ["course", "section"]) {
    const {
      rows: [{ n }],
    } = await client.query(
      "SELECT osu_catalog.pack_snapshot_page($1,$2,$3,$4) AS n",
      [run, term, source, size],
    );
    if (n) return { ...candidate, source, rows: n };
  }
  return null;
}

export async function packColdSnapshotChunk(
  client,
  size = 256,
  previous = null,
) {
  if (!Number.isInteger(size) || size < 1 || size > 1000)
    throw Error("Invalid archive page size");
  return withPageTransaction(client, async () => {
    await lockMaintenancePage(client);
    if (previous) {
      const {
        rows: [candidate],
      } = await client.query(currentTierSql, [previous.run, previous.term]);
      if (candidate?.hot === previous.hot) {
        const result = await moveTermPage(
          client,
          candidate,
          size,
          previous.source,
        );
        if (result) return result;
      }
    }
    const {
      rows: [candidate],
    } = await client.query(nextTermSql);
    return candidate ? moveTermPage(client, candidate, size) : null;
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log(
      "Usage: node scripts/catalog/compact_snapshots.mjs [--max-seconds 300]. Rewrites legacy JSON into shared immutable payloads in committed batches; no upstream calls.",
    );
  } else {
    if (
      args.length &&
      (args.length !== 2 ||
        args[0] !== "--max-seconds" ||
        !/^\d+$/.test(args[1]))
    )
      throw Error("Expected --max-seconds 1..1800.");
    const seconds = Number(args[1] ?? 300);
    if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 1800)
      throw Error("Expected --max-seconds 1..1800.");
    loadCatalogEnvironment();
    const client = createCatalogClient("osu-catalog-compact");
    try {
      await client.connect();
      await requireCatalogSchema(client);
      const deadline = performance.now() + seconds * 1000;
      let moved = 0,
        packedRows = 0,
        packedChunks = 0,
        restoredRows = 0,
        chunks = 0,
        size = 500;
      let checkingInline = true,
        busy = false,
        previous = null;
      while (performance.now() < deadline) {
        try {
          const part = checkingInline
            ? await compactSnapshotChunk(client, size)
            : null;
          if (part) {
            moved += part.rows;
            chunks++;
          } else {
            checkingInline = false;
            const packed = await packColdSnapshotChunk(
              client,
              Math.min(256, size),
              previous,
            );
            if (!packed) break;
            previous = packed;
            if (packed.hot) restoredRows += packed.rows;
            else {
              packedRows += packed.rows;
              packedChunks++;
            }
          }
        } catch (error) {
          if (error.code === "CATALOG_LOCK_BUSY") {
            busy = true;
            break;
          }
          if (error.code !== "57014" || size === 1) throw error;
          size = Math.max(1, Math.floor(size / 2));
        }
      }
      const {
        rows: [pending],
      } = await client.query(
        "SELECT count(*)::int tasks FROM osu_catalog.compaction_queue",
      );
      console.log(
        JSON.stringify({
          event: "catalog.compaction_progress",
          moved,
          chunks,
          packedRows,
          packedChunks,
          restoredRows,
          busy,
          remainingTasks: pending.tasks,
        }),
      );
    } finally {
      await client.end();
    }
  }
}
