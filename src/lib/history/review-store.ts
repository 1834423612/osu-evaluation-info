import { channel } from "node:diagnostics_channel";
import type { Pool, PoolClient } from "pg";
import { domainSchema, userDataTable } from "../user-data/namespace.ts";
import { UserDataError } from "../user-data/http.ts";
import {
  reviewCase,
  validateDecision,
  type Batch,
  type ReviewEvent,
  type Evidence,
} from "./review.ts";
import { reviewSql } from "./review-query.ts";

const degraded = channel("waho.history.review.degraded");
const table = () => userDataTable("course_conflict_review");

async function installed(client: PoolClient) {
  return (
    (
      await client.query("SELECT to_regclass($1) IS NOT NULL AS ready", [
        table(),
      ])
    ).rows[0].ready === true
  );
}
async function evidence(client: PoolClient, keys?: string[]) {
  return (
    await client.query<Evidence>(
      reviewSql(domainSchema("history_section"), !!keys),
      keys ? [keys] : [],
    )
  ).rows;
}
async function events(client: PoolClient, keys: string[]) {
  const history = new Map<string, ReviewEvent[]>();
  if (keys.length) {
    const { rows } = await client.query<ReviewEvent & { case_key: string }>(
      `
      SELECT k.case_key,v.id::text,decision,actor,note,digest,created_at AS created
      FROM unnest($1::text[]) k(case_key)
      CROSS JOIN LATERAL (SELECT * FROM ${table()} h WHERE h.case_key=k.case_key ORDER BY id DESC LIMIT 5) v
      ORDER BY v.id DESC`,
      [keys],
    );
    for (const { case_key, ...entry } of rows) {
      if (!history.has(case_key)) history.set(case_key, []);
      history.get(case_key)!.push(entry);
    }
  }
  return history;
}

async function transaction<T>(
  pool: Pool,
  read: boolean,
  fn: (c: PoolClient) => Promise<T>,
) {
  const client = await pool.connect();
  try {
    await client.query(
      read
        ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
        : "BEGIN ISOLATION LEVEL READ COMMITTED",
    );
    await client.query("SET LOCAL lock_timeout='2s'");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export function listHistoryReview(pool: Pool) {
  return transaction(pool, true, async (client) => {
    const ready = await installed(client);
    const rows = await evidence(client);
    const history = ready
      ? await events(
          client,
          rows.map((row) => row.key),
        )
      : new Map<string, ReviewEvent[]>();
    return {
      ready,
      items: rows.map((row) => {
        const log = history.get(row.key) ?? [];
        return { ...reviewCase(row, log[0]), events: log };
      }),
    };
  });
}

export function applyHistoryReview(pool: Pool, actor: string, batch: Batch) {
  return transaction(pool, false, async (client) => {
    // Read a fresh committed snapshot *after* waiting for other reviewers.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [table()]);
    // Coordinate with the importer's exclusive transaction lock.
    await client.query(
      "SELECT pg_advisory_xact_lock_shared(3742095192::bigint)",
    );
    if (!(await installed(client))) throw new UserDataError("read_only", 503);
    const keys = batch.items.map((item) => item.key);
    const rows = new Map(
      (await evidence(client, keys)).map((row) => [row.key, row]),
    );
    const log = await events(client, keys);
    for (const item of batch.items) {
      const row = rows.get(item.key);
      if (!row) throw new UserDataError("stale", 409);
      validateDecision(
        reviewCase(row, log.get(item.key)?.[0]),
        item,
        batch.decision,
      );
    }
    await client.query(
      `INSERT INTO ${table()}(case_key,digest,decision,note,actor)
      SELECT k,d,$3,$4,$5 FROM unnest($1::text[],$2::text[]) AS input(k,d)`,
      [
        keys,
        batch.items.map((i) => i.digest),
        batch.decision,
        batch.note,
        actor,
      ],
    );
    // Evaluation activation and catalog publication have their own writers.
    // Check the whole set again before committing any event.
    const current = new Map(
      (await evidence(client, keys)).map((row) => [
        row.key,
        reviewCase(row).digest,
      ]),
    );
    if (batch.items.some((item) => current.get(item.key) !== item.digest))
      throw new UserDataError("stale", 409);
  });
}

// Called only inside the reader's consistent snapshot, never for planning.
// A missing/private log leaves all original holds in force. Public reads
// never fetch administrators' names or notes.
export async function approvedHistorySections(
  client: PoolClient,
  keys: string[],
  signal?: AbortSignal,
) {
  // beginHistoryRead sets the savepoint. Read only the latest event for
  // each requested class, then recheck evidence for active releases only.
  try {
    const { rows } = await client.query<Evidence & { digest: string }>(
      `WITH released AS MATERIALIZED (
        SELECT k.key,v.digest FROM unnest($1::text[]) k(key)
        CROSS JOIN LATERAL (
          SELECT decision,digest FROM ${table()} WHERE case_key=k.key
          ORDER BY id DESC LIMIT 1
        ) v WHERE v.decision='release'
      )
      SELECT e.*,r.digest FROM (
        ${reviewSql(domainSchema("history_section"), "released")}
      ) e JOIN released r USING(key)`,
      [keys],
    );
    return rows
      .flatMap((row) => {
        const current = reviewCase(row);
        const evaluation = row.claims.find((c) => c.kind === "evaluation");
        if (!current.eligible || !evaluation || row.digest !== current.digest)
          return [];
        return [
          {
            key: row.key,
            term: row.term,
            code: current.change?.to ?? current.code,
            evaluation: evaluation.subject + " " + evaluation.catalog,
          },
        ];
      })
      .sort((a, b) => a.key.localeCompare(b.key));
  } catch (error) {
    // An explicitly cancelled request must not masquerade as a successful
    // held-only response. Other failures roll back the entire transaction.
    signal?.throwIfAborted();
    const code = (error as { code?: string }).code;
    if (!code || !["42501", "42P01", "3F000", "55P03", "57014"].includes(code))
      throw error;
    await client.query("ROLLBACK TO SAVEPOINT history_decisions");
    // Keep user identifiers, SQL parameters and review evidence private.
    degraded.publish({ code });
    return [];
  }
}
