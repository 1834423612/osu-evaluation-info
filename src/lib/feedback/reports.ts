import {
  auditedWrite,
  requireRecorder,
  type PublicationRecorder,
} from "../user-data/publication.ts";
import { getTelemetryPool } from "../user-data/telemetry-pool.ts";
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { userDataTable } from "../user-data/namespace.ts";
import { privateDigest } from "../user-data/rate-limit.ts";
import { UserDataError } from "../user-data/http.ts";
import { requestNetwork } from "../user-data/network.ts";
import { readAdminCursor, adminCursor } from "../user-data/admin-cursor.ts";
import {
  feedbackSchema,
  feedbackLimit,
  feedbackStatus,
  statusChange,
} from "./protocol.ts";

const table = () => userDataTable("diagnostic_feedback");
const retained = "created_at>=now()-interval '30 days'";

export async function saveFeedback(
  input: unknown,
  actor: string,
  headers: Headers,
  pool: Pick<Pool, "connect"> = getTelemetryPool(),
  audit: PublicationRecorder = requireRecorder,
) {
  const write = (db: Pick<Pool, "query">) =>
    insertFeedback(input, actor, headers, db);
  const result = await auditedWrite(
    audit,
    "feedback.submit",
    (row) => (row.inserted ? row.receipt.id : null),
    write,
    pool,
  );
  return result.receipt;
}
async function insertFeedback(
  input: unknown,
  actor: string,
  headers: Headers,
  pool: Pick<Pool, "query">,
) {
  const report = feedbackSchema.parse(input);
  const payload = JSON.stringify(report);
  if (Buffer.byteLength(payload) > feedbackLimit)
    throw new UserDataError("too_large", 413);
  const network = requestNetwork(headers);
  const observed = report.diagnostics
    ? JSON.stringify({
        ip: network.address,
        source: network.source,
        userAgent: headers.get("user-agent")?.slice(0, 2048),
        language: headers.get("accept-language")?.slice(0, 256),
        platform: headers.get("sec-ch-ua-platform")?.slice(0, 128),
        browser: headers.get("sec-ch-ua")?.slice(0, 512),
      })
    : null;
  const identity = [
    report.id,
    privateDigest(actor, "feedback-actor"),
    createHash("sha256").update(payload).digest("hex"),
  ];
  const target = table();
  const result = await pool.query(
    "INSERT INTO " +
      target +
      " (id,actor_digest,payload_digest,payload,observed_context) VALUES($1,$2,$3,$4::jsonb,$5::jsonb) ON CONFLICT(id) DO NOTHING RETURNING created_at",
    [...identity, payload, observed],
  );
  // A competing insert may commit while ON CONFLICT waits. Read its receipt
  // with a fresh statement snapshot, without rewriting the original observation.
  const inserted = result.rows.length === 1;
  const row =
    result.rows[0] ??
    (
      await pool.query(
        "SELECT created_at FROM " +
          target +
          " WHERE id=$1 AND actor_digest=$2 AND payload_digest=$3",
        identity,
      )
    ).rows[0];
  if (!row) throw new UserDataError("conflict", 409);
  return {
    inserted,
    receipt: {
      id: report.id,
      receivedAt: row.created_at,
      retentionDays: 30,
    },
  };
}
export async function listFeedback(
  before: string | null,
  filter: string | null,
  pool: Pool = getTelemetryPool(),
) {
  const cursor = readAdminCursor(before),
    status = feedbackStatus.nullable().parse(filter);
  const { rows } = await pool.query(
    "SELECT id,status,revision,created_at,payload->>'category' AS category,left(payload->>'message',180) AS summary,payload->>'route' AS route,jsonb_array_length(payload->'annotations') AS marks,to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') AS cursor_time FROM " +
      table() +
      " WHERE " +
      retained +
      " AND ($1::timestamptz IS NULL OR (created_at,id)<($1::timestamptz,$2::uuid)) AND ($3::text IS NULL OR status=$3) ORDER BY created_at DESC,id DESC LIMIT 26",
    [cursor?.time ?? null, cursor?.id ?? null, status],
  );
  return {
    items: rows.slice(0, 25),
    next: rows.length > 25 ? adminCursor(rows[24]) : null,
  };
}
export async function feedbackDetail(
  id: string,
  pool: Pool = getTelemetryPool(),
) {
  const { rows } = await pool.query(
    "SELECT id,status,revision,payload,observed_context,created_at,updated_at FROM " +
      table() +
      " WHERE id=$1 AND " +
      retained,
    [id],
  );
  if (!rows.length) throw new UserDataError("not_found", 404);
  return rows[0];
}
export async function updateFeedback(
  input: unknown,
  pool: Pick<Pool, "query"> = getTelemetryPool(),
) {
  const { id, revision, status } = statusChange.parse(input);
  const { rows } = await pool.query(
    "UPDATE " +
      table() +
      " SET status=$2,revision=revision+1,updated_at=now() WHERE id=$1 AND revision=$3 AND " +
      retained +
      " RETURNING id,status,revision,updated_at",
    [id, status, revision],
  );
  if (!rows.length) throw new UserDataError("conflict", 409);
  return rows[0];
}
