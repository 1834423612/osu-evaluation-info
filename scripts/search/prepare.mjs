import { saveSearchChunks } from "./artifact-chunks.mjs";
import { pathToFileURL } from "node:url";
import {
  CATALOG_LOCK,
  createCatalogClient,
  loadCatalogEnvironment,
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

/** Used before publication; callers hold the catalog synchronization lock. */
export async function prepareSearchGeneration(client, snapshot) {
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
  try {
    const {
      rows: [layout],
    } = await client.query(
      "SELECT to_regclass('osu_catalog.search_artifact_payloads') IS NOT NULL AS compact",
    );
    if (layout?.compact) {
      const {
        rows: [source],
      } = await client.query(
        "SELECT osu_catalog.search_source_signature($1,$2) AS signature",
        [snapshot.run, snapshot.term],
      );
      if (source.signature) {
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
          (await loadPreparedCorpus(client, {
            ...snapshot,
            run: candidate.run_id,
          }))
        ) {
          await client.query(
            `INSERT INTO osu_catalog.search_artifacts(run_id,term_code,format_version,parts,digest,payload_run,source_signature)
            SELECT $1,term_code,format_version,parts,digest,payload_run,source_signature FROM osu_catalog.search_artifacts WHERE run_id=$2 AND term_code=$3 AND format_version=$4
            ON CONFLICT(run_id,term_code,format_version) DO UPDATE SET payload=NULL,parts=EXCLUDED.parts,digest=EXCLUDED.digest,payload_run=EXCLUDED.payload_run,source_signature=EXCLUDED.source_signature,prepared_at=now()`,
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
      const corpus = await loadCatalogCorpus(client, snapshot);
      await saveSearchChunks(
        client,
        snapshot,
        SEARCH_ARTIFACT_VERSION,
        serializePreparedCorpus(corpus),
        source.signature,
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
  const installed = await client.query(
    "SELECT to_regclass('osu_catalog.search_artifacts') IS NOT NULL AS installed, to_regclass('osu_catalog.search_artifact_payloads') IS NOT NULL AS compact",
  );
  if (!installed.rows[0]?.installed)
    throw new Error(
      "Search artifact schema missing. Run pnpm catalog:migrate first.",
    );
  const terms = (await client.query(LIST_CATALOG_TERMS_SQL)).rows;
  let built = 0,
    reused = 0;
  for (const term of terms) {
    let selected = (
      await client.query(FIND_CATALOG_SNAPSHOT_SQL, [term.code, null])
    ).rows[0];
    const seen = new Set();
    for (
      let generation = 0;
      generation < 2 && selected && !seen.has(selected.id);
      generation++
    ) {
      seen.add(selected.id);
      const snapshot = {
        run: selected.id,
        term: term.code,
        snapshotAt: new Date(selected.completed_at).toISOString(),
        terms,
      };
      const valid = await loadPreparedCorpus(client, snapshot);
      if (valid) reused++;
      if (!valid) {
        await prepareSearchGeneration(client, snapshot);
        built++;
      }
      selected =
        generation === 0
          ? (
              await client.query(FIND_PREVIOUS_CATALOG_SNAPSHOT_SQL, [
                term.code,
                selected.id,
              ])
            ).rows[0]
          : null;
    }
  }
  if (installed.rows[0].compact) {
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
      await prepareSearchGeneration(client, {
        run: row.id,
        term: row.term,
        terms,
        snapshotAt: new Date(row.completed_at).toISOString(),
      });
      built++;
    }
    // Failed candidates have no public cursor. Never remove a published manifest.
    await client.query(`DELETE FROM osu_catalog.search_artifacts a USING osu_catalog.sync_runs r
      WHERE a.run_id=r.id AND r.status='failed' AND NOT EXISTS(SELECT 1 FROM osu_catalog.snapshot_versions v
      WHERE v.run_id=r.id AND v.published_at IS NOT NULL)`);
    await client.query(`DELETE FROM osu_catalog.search_chunks c WHERE NOT EXISTS (
      SELECT 1 FROM (SELECT DISTINCT unnest(parts) digest FROM osu_catalog.search_artifacts WHERE parts IS NOT NULL) retained
      WHERE retained.digest=c.digest)`);
    return {
      built,
      reused,
      pendingHistory: (missing[0]?.total ?? 0) - missing.length,
    };
  }
  // Only disposable derived artifacts are pruned; original snapshots are never changed.
  await client.query(`DELETE FROM osu_catalog.search_artifacts WHERE (run_id,term_code,format_version) IN (
    SELECT run_id,term_code,format_version FROM (
      SELECT a.run_id,a.term_code,a.format_version,row_number() OVER (
        PARTITION BY a.term_code,a.format_version ORDER BY v.published_at DESC,a.run_id DESC) AS position
      FROM osu_catalog.search_artifacts a
      JOIN osu_catalog.snapshot_versions v ON v.run_id=a.run_id
      JOIN osu_catalog.sync_runs r ON r.id=a.run_id
      WHERE v.published_at IS NOT NULL AND r.status='complete'
    ) ranked WHERE position > 2)`);
  return { built, reused };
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
      // Share the synchronization lock; ordinary catalog readers remain unblocked.
      const lock = await client.query(
        "SELECT pg_try_advisory_lock($1) AS locked",
        [CATALOG_LOCK],
      );
      if (!lock.rows[0].locked)
        throw new Error("Search preparation is already running.");
      const args = process.argv.slice(2);
      if (
        args[0] === "--run" &&
        args.length === 4 &&
        args[2] === "--term" &&
        /^[0-9a-f-]{36}$/i.test(args[1]) &&
        /^\d{4}$/.test(args[3])
      ) {
        const {
          rows: [source],
        } = await client.query(FIND_CATALOG_SNAPSHOT_SQL, [args[3], args[1]]);
        if (!source)
          throw Error(
            "Requested generation is not a published, accepted term.",
          );
        const { rows: terms } = await client.query(LIST_CATALOG_TERMS_SQL);
        await prepareSearchGeneration(client, {
          run: source.id,
          term: args[3],
          terms,
          snapshotAt: new Date(source.completed_at).toISOString(),
        });
        console.log(JSON.stringify({ rebuiltRun: source.id, term: args[3] }));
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
    } finally {
      await client.end();
    }
  }
}
