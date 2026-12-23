import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import {
  createCatalogClient,
  loadCatalogEnvironment,
} from "../catalog/database.mjs";
import { anonymousSyllabusFetch } from "../../src/lib/syllabus/anonymous-fetch.ts";
import { markFreshDocuments, recordDocumentCheck } from "./refresh.mjs";
import { SyllabusError } from "../../src/lib/syllabus/normalize.ts";
import { syllabusBudget } from "./budget.mjs";
import {
  discoverSyllabusTerms,
  readSyllabusDocument,
  readSyllabusPage,
} from "../../src/lib/syllabus/upstream.ts";
import {
  saveDocument,
  savePage,
  saveTerms,
  SyllabusIndexChangedError,
  SyllabusPaginationChangedError,
  termIsAvailableForSync,
  extendRunTerms,
} from "./store.mjs";

export function parseSyncOptions(args) {
  const options = {
    discoverOnly: false,
    indexOnly: false,
    newRun: true,
    delayMs: 350,
    maxDocuments: Infinity,
    itemTimeoutSeconds: 120,
    refreshHours: 0,
    archiveRefreshHours: 0,
    missingRefreshHours: 0,
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--discover-only") options.discoverOnly = true;
    else if (arg === "--index-only") options.indexOnly = true;
    else if (arg === "--new-run") options.newRun = true;
    else if (arg === "--resume") options.newRun = false;
    else if (
      [
        "--delay-ms",
        "--max-documents",
        "--item-timeout-seconds",
        "--refresh-hours",
        "--archive-refresh-hours",
        "--missing-refresh-hours",
      ].includes(arg)
    ) {
      const value = Number(args[++i]),
        key = {
          "--delay-ms": "delayMs",
          "--max-documents": "maxDocuments",
          "--item-timeout-seconds": "itemTimeoutSeconds",
          "--refresh-hours": "refreshHours",
          "--archive-refresh-hours": "archiveRefreshHours",
          "--missing-refresh-hours": "missingRefreshHours",
        }[arg];
      if (
        !Number.isSafeInteger(value) ||
        value <
          (arg === "--delay-ms" ? 200 : arg === "--max-documents" ? 1 : 0) ||
        (arg.endsWith("hours") && value > 87600) ||
        (arg === "--item-timeout-seconds" && (value < 1 || value > 86400))
      )
        throw Error("Invalid " + arg);
      options[key] = value;
    } else throw new Error(`Unknown argument ${arg}`);
  }
  return options;
}

/** Sequential, paced anonymous requests; only transient errors are retried. */
export function pacedFetch(
  delayMs,
  budget = syllabusBudget(),
  { sleep = delay, fetcher = anonymousSyllabusFetch } = {},
) {
  return async (url, init) => {
    for (let attempt = 0; ; attempt++) {
      await budget.wait(delayMs, sleep);
      let response;
      try {
        response = await fetcher(url, {
          ...init,
          signal: budget.signal(init?.signal),
        });
      } catch (error) {
        budget.check();
        if (init.signal?.aborted || attempt >= 2) throw error;
        await budget.wait(1000 * 2 ** attempt, sleep);
        continue;
      }
      if (![429, 500, 502, 503, 504].includes(response.status) || attempt >= 2)
        return response;
      const retry = Number(response.headers.get("retry-after"));
      await response.body?.cancel();
      await budget.wait(
        Math.min(
          60_000,
          Math.max(
            1000 * 2 ** attempt,
            Number.isFinite(retry) ? retry * 1000 : 0,
          ),
        ),
        sleep,
      );
    }
  };
}

export async function syncSyllabus(options, dependencies) {
  try {
    return await runSweep(options, dependencies, options.newRun);
  } catch (error) {
    if (!(error instanceof SyllabusPaginationChangedError) || !options.newRun)
      throw error;
    // Page observations are immutable. Start once from discovery with a new
    // run id, before document checks. A second drift follows normal failure handling.
    console.warn(error.message, "Restarting the syllabus index sweep once.");
    return runSweep(options, dependencies, false);
  }
}

async function runSweep(
  options,
  {
    createClient = createCatalogClient,
    fetcher: providedFetcher,
    createBudget = syllabusBudget,
  } = {},
  restartOnDrift,
) {
  async function readItem(read) {
    const budget = createBudget(options.itemTimeoutSeconds);
    const result = await read(
      providedFetcher ?? pacedFetch(options.delayMs, budget),
      budget.signal(),
    );
    budget.check();
    return result;
  }
  const discovered = await readItem(discoverSyllabusTerms);
  if (options.discoverOnly) {
    console.log(JSON.stringify(discovered, null, 2));
    return;
  }
  if (createClient === createCatalogClient) loadCatalogEnvironment();
  const client = createClient("osu-syllabus-sync");
  let locked = false,
    runId,
    processed = 0,
    reused = 0,
    failures = 0;
  try {
    await client.connect();
    locked = (
      await client.query("SELECT pg_try_advisory_lock(674120205) AS locked")
    ).rows[0].locked;
    if (!locked)
      throw new Error("Another syllabus maintenance task is running.");
    const installed = await client.query(
      "SELECT to_regclass('osu_syllabus.schema_versions') AS installed",
    );
    if (
      !installed.rows[0].installed ||
      !(
        await client.query(
          "SELECT 1 FROM osu_syllabus.schema_versions WHERE version=5",
        )
      ).rowCount
    )
      throw new Error("Run pnpm syllabus:migrate before synchronization.");
    await saveTerms(client, discovered);
    let run = options.newRun
      ? null
      : (
          await client.query(
            "SELECT r.id,r.terms FROM osu_syllabus.sync_runs r WHERE r.status IN ('running','partial') ORDER BY r.started_at DESC LIMIT 1",
          )
        ).rows[0];
    if (!run) {
      // Previously published terms remain eligible after current changes or upstream hides them.
      const previous = (
        await client.query(
          "SELECT data FROM osu_syllabus.terms WHERE ever_published AND code IS NOT NULL",
        )
      ).rows.map((row) => row.data);
      const eligible = [
        ...new Map(
          [
            ...previous,
            ...discovered.filter((term) => term.published && term.code),
          ].map((term) => [term.id, term]),
        ).values(),
      ];
      if (!eligible.length)
        throw new Error("No published syllabus terms were discovered.");
      run = { id: randomUUID(), terms: eligible };
      await client.query("BEGIN");
      try {
        await client.query(
          "INSERT INTO osu_syllabus.sync_runs(id,status,terms) VALUES($1,'running',$2)",
          [run.id, JSON.stringify(eligible)],
        );
        for (const term of eligible)
          await client.query(
            "INSERT INTO osu_syllabus.sync_partitions(run_id,term_id) VALUES($1,$2)",
            [run.id, term.id],
          );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
    run = await extendRunTerms(client, run, discovered);
    runId = run.id;
    await client.query(
      "UPDATE osu_syllabus.sync_runs SET status='running',error=NULL WHERE id=$1",
      [runId],
    );
    const failedIndexes = [];
    for (const term of run.terms) {
      let partition = (
        await client.query(
          "SELECT * FROM osu_syllabus.sync_partitions WHERE run_id=$1 AND term_id=$2",
          [runId, term.id],
        )
      ).rows[0];
      if (!termIsAvailableForSync(term, discovered)) {
        await client.query(
          "UPDATE osu_syllabus.sync_partitions SET unavailable_at=now() WHERE run_id=$1 AND term_id=$2",
          [runId, term.id],
        );
        console.log(
          `${term.name}: no longer published in official discovery; retained the last complete archive.`,
        );
        continue;
      }
      await client.query(
        "UPDATE osu_syllabus.sync_partitions SET unavailable_at=NULL WHERE run_id=$1 AND term_id=$2",
        [runId, term.id],
      );
      if (partition.published_at) continue;
      try {
        for (let page = partition.next_page; ; page++) {
          let result;
          try {
            result = await readItem((fetcher, signal) =>
              readSyllabusPage(term, page, undefined, fetcher, signal),
            );
          } catch (error) {
            if (
              error instanceof SyllabusError &&
              ["restricted", "missing"].includes(error.kind) &&
              page === 0
            )
              throw error;
            failedIndexes.push(term.id);
            console.error(
              JSON.stringify({
                runId,
                term: term.id,
                page,
                error: error.message,
              }),
            );
            break;
          }
          await savePage(client, runId, term, page, result);
          console.log(
            `${term.name}: page ${page + 1}, ${result.total} indexed syllabi expected.`,
          );
          if (!result.hasMore) break;
        }
      } catch (error) {
        // An expired historic term must not block discovery of a new current term.
        if (
          error instanceof SyllabusError &&
          ["restricted", "missing"].includes(error.kind)
        ) {
          await client.query(
            "UPDATE osu_syllabus.sync_partitions SET unavailable_at=now() WHERE run_id=$1 AND term_id=$2",
            [runId, term.id],
          );
          console.log(
            `${term.name}: official term unavailable; retained existing archive.`,
          );
          continue;
        }
        if (
          error instanceof SyllabusIndexChangedError ||
          error.code === "23505"
        ) {
          await client.query(
            "UPDATE osu_syllabus.sync_runs SET status='failed' WHERE id=$1",
            [runId],
          );
          if (restartOnDrift && error instanceof SyllabusPaginationChangedError)
            throw error;
          failedIndexes.push(term.id);
          console.error(
            JSON.stringify({ runId, term: term.id, error: error.message }),
          );
          continue;
        }
        throw error;
      }
    }
    if (options.indexOnly) {
      await client.query(
        "UPDATE osu_syllabus.sync_runs SET status='partial' WHERE id=$1 AND status='running'",
        [runId],
      );
      if (failedIndexes.length)
        throw Error("Incomplete term indexes: " + failedIndexes.join(", "));
      console.log("Index published. Document archival remains pending.");
      return;
    }
    if (
      options.refreshHours ||
      options.archiveRefreshHours ||
      options.missingRefreshHours
    )
      reused = await markFreshDocuments(
        client,
        runId,
        run.terms.filter((term) => termIsAvailableForSync(term, discovered)),
        options,
      );
    console.log(JSON.stringify({ runId, reusedChecks: reused }));

    await client.query(
      "UPDATE osu_syllabus.entry_observations SET document_status=NULL WHERE run_id=$1 AND document_status='failed'",
      [runId],
    );
    async function checkDocument(row) {
      if (processed >= options.maxDocuments) {
        await client.query(
          "UPDATE osu_syllabus.sync_runs SET status='partial' WHERE id=$1",
          [runId],
        );
        console.log(
          JSON.stringify({
            runId,
            status: "partial",
            reason: "document-budget",
            processed,
            reusedChecks: reused,
          }),
        );
        throw Error(
          "Document limit reached before the full archive was checked.",
        );
      }
      let status = "saved";
      let document;
      try {
        document = await readItem((fetcher, signal) =>
          readSyllabusDocument(row.code, fetcher, signal),
        );
        if (
          document.entry.entityId !== row.data.entityId ||
          document.entry.termId !== row.data.termId
        )
          throw Error("Syllabus document identity changed");
        if (!document.components.length && !document.entry.hasUploads)
          status = "missing";
        else if (document.entry.hasUploads) status = "uploaded";
      } catch (error) {
        status =
          error instanceof SyllabusError &&
          ["restricted", "missing"].includes(error.kind)
            ? error.kind
            : "failed";
        if (status === "failed") {
          failures++;
          console.error(
            JSON.stringify({ runId, code: row.code, error: error.message }),
          );
        }
      }
      if (status === "saved" || status === "uploaded")
        await saveDocument(client, document);
      if (status !== "failed")
        await recordDocumentCheck(client, row.data, status);
      processed++;
      if (processed % 50 === 0)
        console.log(
          `Archived/checked ${processed} documents; ${failures} transient failures.`,
        );
      return status;
    }
    // Keyset batches bound memory; saved checkpoints survive interruption.
    for (;;) {
      const batch = (
        await client.query(
          "SELECT o.code,o.data FROM osu_syllabus.entry_observations o JOIN osu_syllabus.sync_partitions p USING(run_id,term_id) JOIN osu_syllabus.terms t ON t.id=o.term_id LEFT JOIN osu_syllabus.document_checks c ON c.code=o.code WHERE o.run_id=$1 AND p.published_at IS NOT NULL AND p.unavailable_at IS NULL AND o.document_status IS NULL ORDER BY (c.code IS NULL) DESC,t.code DESC,c.checked_at ASC NULLS FIRST,o.code LIMIT 50",
          [runId],
        )
      ).rows;
      if (!batch.length) break;
      for (const row of batch) {
        const status = await checkDocument(row);
        await client.query(
          "UPDATE osu_syllabus.entry_observations SET document_status=$3 WHERE run_id=$1 AND code=$2",
          [runId, row.code, status],
        );
      }
    }
    // A missing index page cannot certify a new index. Its last published
    // inventory can still be used to check individual known documents.
    for (const termId of failedIndexes) {
      let after = "";
      for (;;) {
        const batch = (
          await client.query(
            `SELECT o.code,o.data FROM osu_syllabus.entry_observations o
           WHERE o.run_id=(SELECT run_id FROM osu_syllabus.sync_partitions
             WHERE term_id=$1 AND published_at IS NOT NULL ORDER BY published_at DESC LIMIT 1)
             AND o.term_id=$1 AND o.code>$2 ORDER BY o.code LIMIT 50`,
            [termId, after],
          )
        ).rows;
        if (!batch.length) break;
        for (const row of batch) await checkDocument(row);
        after = batch.at(-1).code;
      }
    }
    const counts = (
      await client.query(
        "SELECT o.document_status,count(*)::int AS count FROM osu_syllabus.entry_observations o JOIN osu_syllabus.sync_partitions p USING(run_id,term_id) WHERE o.run_id=$1 AND p.unavailable_at IS NULL GROUP BY o.document_status",
        [runId],
      )
    ).rows;
    if (
      failedIndexes.length ||
      counts.some(
        (row) => !row.document_status || row.document_status === "failed",
      )
    ) {
      throw new Error(
        `Some documents need retry: ${failures} failed documents, ${failedIndexes.length} incomplete term indexes.`,
      );
    }
    await client.query(
      "UPDATE osu_syllabus.sync_runs SET status='complete',completed_at=now() WHERE id=$1",
      [runId],
    );
    console.log(
      JSON.stringify({
        runId,
        status: "complete",
        counts,
        networkDocuments: processed,
        reusedChecks: reused,
      }),
    );
  } catch (error) {
    if (runId)
      await client
        .query(
          "UPDATE osu_syllabus.sync_runs SET status=CASE WHEN status='failed' THEN status ELSE 'partial' END,error=$2 WHERE id=$1",
          [runId, error.message.slice(0, 1000)],
        )
        .catch(() => {});
    throw error;
  } finally {
    if (locked)
      await client
        .query("SELECT pg_advisory_unlock(674120205)")
        .catch(() => {});
    await client.end().catch(() => {});
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.argv.includes("--help"))
    console.log(
      "Usage: pnpm syllabus:sync [--discover-only] [--index-only] [--new-run | --resume] [--delay-ms 350] [--max-documents N] [--item-timeout-seconds 120] [--refresh-hours 0] [--archive-refresh-hours 0] [--missing-refresh-hours 0]\nExplicit migration required. Sync archives anonymous official responses only; never reuses HAR credentials.",
    );
  else {
    try {
      await syncSyllabus(parseSyncOptions(process.argv.slice(2)));
    } catch (error) {
      console.error(`Syllabus sync failed: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
