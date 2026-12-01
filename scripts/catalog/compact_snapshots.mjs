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

/** The session owns the catalog lock. Keyset checkpoints commit with each rewrite. */
export async function compactSnapshotChunk(client, limit = 500) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 5000)
    throw Error("Compaction batch size must be 1..5000.");
  return withPageTransaction(client, async () => {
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
      `WITH chunk AS MATERIALIZED (
        SELECT ctid,${fields.join(",")} FROM ${table}
        WHERE last_seen_run=$1 AND payload_id IS NULL ${after}
        ORDER BY ${fields.join(",")} LIMIT $2
      ), moved AS (
        UPDATE ${table} r SET payload_id=osu_catalog.intern_snapshot_payload(r.data),data=NULL
        FROM chunk c WHERE r.ctid=c.ctid RETURNING ${fields.map((f) => "c." + f).join(",")}
      ) SELECT ARRAY[${fields.join(",")}] AS key FROM moved ORDER BY ${fields.join(",")}`,
      [work.run_id, limit, ...work.last_key],
    );
    if (rows.length < limit)
      await client.query(
        "DELETE FROM osu_catalog.compaction_queue WHERE run_id=$1 AND source=$2",
        [work.run_id, work.source],
      );
    else
      await client.query(
        "UPDATE osu_catalog.compaction_queue SET last_key=$3 WHERE run_id=$1 AND source=$2",
        [work.run_id, work.source, rows.at(-1).key],
      );
    return { run: work.run_id, source: work.source, rows: rows.length };
  });
}

/** Keep two accepted heads per term in their point-lookup tables. Cold history uses
 * shared indexed membership blocks, with the original fetch timestamp on every reference. */
export async function packColdSnapshotChunk(client, size = 256) {
  if (!Number.isInteger(size) || size < 1 || size > 1000)
    throw Error("Invalid archive page size");
  return withPageTransaction(client, async () => {
    const {
      rows: [candidate],
    } = await client.query(`WITH heads AS (
      SELECT r.id,row_number() OVER(PARTITION BY t.term ORDER BY v.published_at DESC,r.id DESC) position
      FROM osu_catalog.sync_runs r JOIN osu_catalog.snapshot_versions v ON v.run_id=r.id
      CROSS JOIN LATERAL jsonb_array_elements_text(r.terms) t(term)
      WHERE r.status='complete' AND v.published_at IS NOT NULL
    ) SELECT r.id FROM osu_catalog.sync_runs r
      WHERE r.status IN ('complete','failed') AND r.started_at<now()-interval '6 hours'
      AND NOT EXISTS(SELECT 1 FROM heads h WHERE h.id=r.id AND position<=2)
      AND NOT EXISTS(SELECT 1 FROM osu_catalog.compaction_queue q WHERE q.run_id=r.id)
      AND NOT EXISTS(SELECT 1 FROM osu_catalog.packed_snapshots p WHERE p.run_id=r.id)
      ORDER BY r.started_at,r.id LIMIT 1`);
    if (!candidate) return null;
    for (const source of ["course", "section"]) {
      const {
        rows: [moved],
      } = await client.query(
        "SELECT osu_catalog.pack_snapshot_page($1,$2,$3) AS n",
        [candidate.id, source, size],
      );
      if (moved.n) return { rows: moved.n };
    }
    await client.query("INSERT INTO osu_catalog.packed_snapshots VALUES($1)", [
      candidate.id,
    ]);
    return { rows: 0 };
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
      const lock = await client.query(
        "SELECT pg_try_advisory_lock($1) AS locked",
        [CATALOG_LOCK],
      );
      if (!lock.rows[0].locked)
        throw Error("Another catalog maintenance operation is running.");
      const deadline = performance.now() + seconds * 1000;
      let moved = 0,
        packedRows = 0,
        packedChunks = 0,
        chunks = 0,
        size = 500;
      while (performance.now() < deadline) {
        try {
          const part = await compactSnapshotChunk(client, size);
          if (part) {
            moved += part.rows;
            chunks++;
          } else {
            const packed = await packColdSnapshotChunk(
              client,
              Math.min(256, size),
            );
            if (!packed) break;
            packedRows += packed.rows;
            packedChunks++;
          }
        } catch (error) {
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
          remainingTasks: pending.tasks,
        }),
      );
    } finally {
      await client.end();
    }
  }
}
