import { saveSearchChunks } from "./artifact-chunks.mjs";
import { pathToFileURL } from "node:url";
import {
  CATALOG_LOCK,
  createCatalogClient,
  loadCatalogEnvironment,
  withPageTransaction,
} from "../catalog/database.mjs";
import {
  FIND_CATALOG_SNAPSHOT_SQL,
  FIND_PREVIOUS_CATALOG_SNAPSHOT_SQL,
  LIST_CATALOG_TERMS_SQL,
} from "../../src/lib/catalog/snapshot-policy.ts";
import { loadCatalogCorpus } from "../../src/lib/search/catalog-source.ts";
import {
  encodePreparedCorpus,
  serializePreparedCorpus,
  loadPreparedCorpus,
  SEARCH_ARTIFACT_VERSION,
} from "../../src/lib/search/prepared-corpus.ts";

const LAYOUT_SQL = `SELECT to_regclass('osu_catalog.search_artifacts') IS NOT NULL AS installed,
  to_regclass('osu_catalog.search_artifact_payloads') IS NOT NULL AS compact,
  to_regprocedure('osu_catalog.valid_search_manifest(uuid,text,integer)') IS NOT NULL AS sealed`;

async function validArtifact(client, snapshot, layout) {
  if (!layout.sealed)
    return Boolean(await loadPreparedCorpus(client, snapshot));
  const {
    rows: [row],
  } = await client.query(
    "SELECT osu_catalog.valid_search_manifest($1,$2,$3) AS valid",
    [snapshot.run, snapshot.term, SEARCH_ARTIFACT_VERSION],
  );
  return row.valid === true;
}

// Readers and routine integrity checks need no advisory lock. One writer at a
// time may replace a manifest or collect chunks, including older CLI versions.
async function withCatalogWriteLock(client, work) {
  const {
    rows: [row],
  } = await client.query("SELECT pg_try_advisory_lock($1) AS locked", [
    CATALOG_LOCK,
  ]);
  if (!row.locked)
    throw Object.assign(
      Error("Another catalog maintenance operation is running."),
      { code: "CATALOG_LOCK_BUSY" },
    );
  try {
    return await work();
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [CATALOG_LOCK]);
  }
}

/** Used before publication; callers hold the catalog synchronization lock. */
export async function prepareSearchGeneration(
  client,
  snapshot,
  { force = false } = {},
) {
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
  try {
    const {
      rows: [layout],
    } = await client.query(LAYOUT_SQL);
    if (layout?.compact) {
      const {
        rows: [source],
      } = await client.query(
        `SELECT osu_catalog.${layout.sealed ? "search_input_signature" : "search_source_signature"}($1,$2) AS signature`,
        [snapshot.run, snapshot.term],
      );
      if (source.signature && !force) {
        const {
          rows: [candidate],
        } = await client.query(
          `SELECT run_id FROM osu_catalog.search_artifacts WHERE term_code=$1 AND format_version=$2
          AND source_signature=$3 AND parts IS NOT NULL AND run_id<>$4 ORDER BY prepared_at DESC LIMIT 1`,
          [
            snapshot.term,
            SEARCH_ARTIFACT_VERSION,
            source.signature,
            snapshot.run,
          ],
        );
        if (
          candidate &&
          (await validArtifact(
            client,
            { ...snapshot, run: candidate.run_id },
            layout,
          ))
        ) {
          await client.query(
            `INSERT INTO osu_catalog.search_artifacts(run_id,term_code,format_version,parts,digest,payload_run,source_signature${layout.sealed ? ",manifest_seal" : ""})
            SELECT $1,term_code,format_version,parts,digest,payload_run,source_signature${layout.sealed ? ",osu_catalog.search_manifest_seal($1,term_code,format_version,payload_run,digest,parts,source_signature)" : ""} FROM osu_catalog.search_artifacts WHERE run_id=$2 AND term_code=$3 AND format_version=$4
            ON CONFLICT(run_id,term_code,format_version) DO UPDATE SET payload=NULL,parts=EXCLUDED.parts,digest=EXCLUDED.digest,payload_run=EXCLUDED.payload_run,source_signature=EXCLUDED.source_signature${layout.sealed ? ",manifest_seal=EXCLUDED.manifest_seal" : ""},prepared_at=now()`,
            [
              snapshot.run,
              candidate.run_id,
              snapshot.term,
              SEARCH_ARTIFACT_VERSION,
            ],
          );
          await client.query("COMMIT");
          return;
        }
      }
      // Upgrade an existing v11 manifest in place after checking the original
      // wire format and, for an alias, matching its origin against today's inputs.
      if (layout.sealed && !force) {
        const args = [
          snapshot.run,
          snapshot.term,
          SEARCH_ARTIFACT_VERSION,
          source.signature,
        ];
        const existing = await client.query(
          `SELECT 1 FROM osu_catalog.search_artifacts WHERE run_id=$1 AND term_code=$2 AND format_version=$3
           AND manifest_seal IS NULL AND parts IS NOT NULL AND osu_catalog.valid_search_parts(parts)
           AND (payload_run=run_id OR osu_catalog.search_input_signature(payload_run,term_code)=$4)`,
          args,
        );
        if (
          existing.rows.length &&
          (await loadPreparedCorpus(client, snapshot))
        ) {
          await client.query(
            `UPDATE osu_catalog.search_artifacts SET source_signature=$4,
             manifest_seal=osu_catalog.search_manifest_seal(run_id,term_code,format_version,payload_run,digest,parts,$4)
             WHERE run_id=$1 AND term_code=$2 AND format_version=$3`,
            args,
          );
          await client.query("COMMIT");
          return;
        }
      }
      const corpus = await loadCatalogCorpus(client, snapshot);
      await saveSearchChunks(
        client,
        snapshot,
        SEARCH_ARTIFACT_VERSION,
        serializePreparedCorpus(corpus),
        source.signature,
        layout.sealed,
      );
      await client.query("COMMIT");
      return;
    }
    const corpus = await loadCatalogCorpus(client, snapshot);
    const artifact = encodePreparedCorpus(corpus);
    await client.query(
      `INSERT INTO osu_catalog.search_artifacts(run_id,term_code,format_version,payload,digest)
       VALUES($1,$2,$3,$4,$5) ON CONFLICT(run_id,term_code,format_version)
       DO UPDATE SET payload=EXCLUDED.payload,digest=EXCLUDED.digest,prepared_at=now()`,
      [
        snapshot.run,
        snapshot.term,
        SEARCH_ARTIFACT_VERSION,
        artifact.payload,
        artifact.digest,
      ],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  }
}
/** Build outside visitor requests. Publish each complete artifact atomically. */
export async function prepareSearchArtifacts(client, historyLimit = 3) {
  if (
    !Number.isSafeInteger(historyLimit) ||
    historyLimit < 1 ||
    historyLimit > 200
  )
    throw Error("History limit must be 1..200.");
  const {
    rows: [layout],
  } = await client.query(LAYOUT_SQL);
  if (!layout?.installed)
    throw new Error(
      "Search artifact schema missing. Run pnpm catalog:migrate first.",
    );
  const terms = (await client.query(LIST_CATALOG_TERMS_SQL)).rows;
  let built = 0,
    reused = 0;
  async function ensureReady(snapshot) {
    if (await validArtifact(client, snapshot, layout)) {
      reused++;
      return;
    }
    await withCatalogWriteLock(client, async () => {
      // Another worker may have finished between the read and lock acquisition.
      if (await validArtifact(client, snapshot, layout)) reused++;
      else {
        await prepareSearchGeneration(client, snapshot);
        built++;
      }
    });
  }
  for (const term of terms) {
    let selected = (
      await client.query(FIND_CATALOG_SNAPSHOT_SQL, [term.code, null])
    ).rows[0];
    const seen = new Set();
    while (selected && seen.size < 3 && !seen.has(selected.id)) {
      seen.add(selected.id);
      await ensureReady({
        run: selected.id,
        term: term.code,
        snapshotAt: new Date(selected.completed_at).toISOString(),
        terms,
      });
      if (seen.size < 3)
        selected = (
          await client.query(FIND_PREVIOUS_CATALOG_SNAPSHOT_SQL, [
            term.code,
            selected.id,
          ])
        ).rows[0];
    }
  }
  let pendingHistory;
  if (layout.compact) {
    // History predating migration 11 is prepared in bounded batches. Completed
    // manifests stay addressable by every previously issued pinned cursor.
    const { rows: missing } = await client.query(
      `SELECT r.id,t.term,r.completed_at,count(*) OVER()::int AS total FROM osu_catalog.snapshot_versions v
      JOIN osu_catalog.sync_runs r ON r.id=v.run_id CROSS JOIN LATERAL jsonb_array_elements_text(r.terms) t(term)
      WHERE v.published_at IS NOT NULL AND r.status='complete' AND NOT EXISTS(SELECT 1 FROM osu_catalog.search_artifacts a
        WHERE a.run_id=r.id AND a.term_code=t.term AND a.format_version=$1)
      ORDER BY v.published_at DESC,r.id,t.term LIMIT $2`,
      [SEARCH_ARTIFACT_VERSION, historyLimit],
    );
    for (const row of missing) {
      await ensureReady({
        run: row.id,
        term: row.term,
        terms,
        snapshotAt: new Date(row.completed_at).toISOString(),
      });
    }
    pendingHistory = (missing[0]?.total ?? 0) - missing.length;
  }
  // Legacy inline artifacts can still have live pinned cursors, regardless of
  // age. Remove only failed, never-published candidates on either layout.
  const failed = `EXISTS(SELECT 1 FROM osu_catalog.sync_runs r
    WHERE r.id=a.run_id AND r.status='failed' AND NOT EXISTS (
      SELECT 1 FROM osu_catalog.snapshot_versions v WHERE v.run_id=r.id AND v.published_at IS NOT NULL))`;
  const { rows } = await client.query(
    `SELECT 1 FROM osu_catalog.search_artifacts a WHERE ${failed} LIMIT 1`,
  );
  if (rows.length || (built && layout.compact)) {
    await withCatalogWriteLock(client, () =>
      withPageTransaction(client, async () => {
        if (rows.length)
          await client.query(
            `DELETE FROM osu_catalog.search_artifacts a WHERE ${failed}`,
          );
        if (layout.compact)
          await client.query(`DELETE FROM osu_catalog.search_chunks c WHERE NOT EXISTS (
          SELECT 1 FROM (SELECT DISTINCT unnest(parts) digest FROM osu_catalog.search_artifacts WHERE parts IS NOT NULL) retained
          WHERE retained.digest=c.digest)`);
      }),
    );
  }
  return layout.compact ? { built, reused, pendingHistory } : { built, reused };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.argv.includes("--help")) {
    console.log(
      "Usage: pnpm search:prepare [--history-limit 1..200 | --run UUID --term TERM]\nReads published catalog snapshots, writes derived search artifacts. Migration 11 shares compressed blocks and backfills older generations. No upstream calls.",
    );
  } else {
    loadCatalogEnvironment();
    const client = createCatalogClient("osu-search-prepare");
    try {
      await client.connect();
      const args = process.argv.slice(2);
      if (
        args[0] === "--run" &&
        args.length === 4 &&
        args[2] === "--term" &&
        /^[0-9a-f-]{36}$/i.test(args[1]) &&
        /^\d{4}$/.test(args[3])
      ) {
        const rebuiltRun = await withCatalogWriteLock(client, async () => {
          const {
            rows: [source],
          } = await client.query(FIND_CATALOG_SNAPSHOT_SQL, [args[3], args[1]]);
          if (!source)
            throw Error(
              "Requested generation is not a published, accepted term.",
            );
          const { rows: terms } = await client.query(LIST_CATALOG_TERMS_SQL);
          await prepareSearchGeneration(
            client,
            {
              run: source.id,
              term: args[3],
              terms,
              snapshotAt: new Date(source.completed_at).toISOString(),
            },
            { force: true },
          );
          return source.id;
        });
        console.log(JSON.stringify({ rebuiltRun, term: args[3] }));
      } else {
        if (
          args.length &&
          (args.length !== 2 ||
            args[0] !== "--history-limit" ||
            !/^\d+$/.test(args[1]))
        )
          throw Error("Expected --history-limit N or --run UUID --term TERM.");
        console.log(
          JSON.stringify(
            await prepareSearchArtifacts(client, Number(args[1] ?? 3)),
          ),
        );
      }
    } catch (error) {
      if (error.code !== "CATALOG_LOCK_BUSY" || process.argv.includes("--run"))
        throw error;
      console.log(JSON.stringify({ deferred: "catalog-writer-active" }));
    } finally {
      await client.end();
    }
  }
}
