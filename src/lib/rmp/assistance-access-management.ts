import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { z } from "zod";
import { privateDigest } from "../user-data/rate-limit.ts";
import { currentRmpAdminRows } from "./admin-batch.ts";
import { rmpAdminSchema, rmpAdminTable } from "./admin-namespace.ts";
import type { AdminQuery } from "./admin-store.ts";
import { accessGrantInput } from "./assistance-access-input.ts";
import { AssistanceError } from "./assistance-store.ts";

type Env = NodeJS.ProcessEnv;
type Issuer = { actor: string; userId?: string | null; development?: boolean };
const table = (env: Env) => rmpAdminTable("assistance_access", env);
const summaryFields = `id,scope,permission,jsonb_array_length(groups) AS "selectedCount",
  created_at AS "createdAt",expires_at AS "expiresAt",revoked_at AS "revokedAt",token_ciphertext IS NOT NULL AS "canReveal"`;
const detailFields = `${summaryFields},groups,created_by AS "createdBy",revoked_by AS "revokedBy"`;
const isIssuer = `((creator_user_id=$1::text OR (creator_user_id IS NULL AND created_by=$2::text)) IS TRUE)`;
const active = "revoked_at IS NULL AND expires_at>statement_timestamp()";
const bindingTokenPrefix = "waho-rmp-ai_access_";
export const bindingTokenPattern = /^waho-rmp-ai_access_[A-Za-z0-9_-]{43}$/;
export const bindingTokenHash = (token: string) =>
  createHash("sha256").update(token).digest();

function issuerParams(owner: Issuer, env: Env) {
  return [
    owner.userId ?? null,
    owner.development && env.NODE_ENV === "development" ? owner.actor : null,
  ];
}

function credentialKey(env: Env) {
  try {
    return Buffer.from(
      privateDigest(rmpAdminSchema(env), "rmp-access-encryption-v1", env),
      "hex",
    );
  } catch {
    throw new AssistanceError("credential_unavailable");
  }
}

function createCredential(id: string, env: Env) {
  const key = credentialKey(env);
  const token = bindingTokenPrefix + randomBytes(32).toString("base64url");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(id));
  const encrypted = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final(),
  ]);
  return {
    token,
    hash: bindingTokenHash(token).toString("hex"),
    ciphertext: Buffer.concat([iv, encrypted, cipher.getAuthTag()]).toString(
      "base64url",
    ),
  };
}

function decryptCredential(id: string, ciphertext: string, env: Env) {
  try {
    const bytes = Buffer.from(ciphertext, "base64url");
    const cipher = createDecipheriv(
      "aes-256-gcm",
      credentialKey(env),
      bytes.subarray(0, 12),
    );
    cipher.setAAD(Buffer.from(id));
    cipher.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([
      cipher.update(bytes.subarray(12, -16)),
      cipher.final(),
    ]).toString("utf8");
  } catch {
    throw new AssistanceError("credential_unavailable");
  }
}

export async function issueAccess(
  query: AdminQuery,
  raw: unknown,
  owner: Issuer,
  env: Env = process.env,
) {
  const input = accessGrantInput.parse(raw);
  if (!owner.userId && !(owner.development && env.NODE_ENV === "development"))
    throw new AssistanceError("forbidden");
  if (input.scope === "selected") {
    const rows = await currentRmpAdminRows(query, input.groups, env);
    if (rows.length !== input.groups.length)
      throw new AssistanceError("missing");
  }
  const id = randomUUID();
  const credential = createCredential(id, env);
  const result = await query(
    `INSERT INTO ${table(env)} (id,token_hash,created_by,creator_user_id,expires_at,scope,permission,groups,token_ciphertext)
     VALUES($1,$2,$3,$4,now()+$5::int*interval '1 minute',$6,$7,$8::jsonb,$9) RETURNING ${detailFields}`,
    [
      id,
      credential.hash,
      owner.actor,
      owner.userId ?? null,
      input.minutes,
      input.scope,
      input.permission,
      JSON.stringify(input.groups),
      credential.ciphertext,
    ],
  );
  return { ...result.rows[0], id, isIssuer: true, token: credential.token };
}

export async function revokeAccess(
  query: AdminQuery,
  id: string,
  actor: string,
  env: Env = process.env,
) {
  z.uuid().parse(id);
  await query(
    `UPDATE ${table(env)} SET revoked_at=statement_timestamp(),revoked_by=$2,token_ciphertext=NULL
    WHERE id=$1 AND revoked_at IS NULL AND deleted_at IS NULL`,
    [id, actor],
  );
}

export async function listAccess(
  query: AdminQuery,
  page: number,
  owner: Issuer,
  env: Env = process.env,
) {
  z.number().int().min(1).max(10000).parse(page);
  const { rows } = await query(
    `SELECT ${summaryFields},${isIssuer} AS "isIssuer" FROM ${table(env)}
    WHERE deleted_at IS NULL ORDER BY created_at DESC,id DESC LIMIT 21 OFFSET $3`,
    [...issuerParams(owner, env), (page - 1) * 20],
  );
  return { items: rows.slice(0, 20), page, hasMore: rows.length > 20 };
}

export async function accessDetails(
  query: AdminQuery,
  id: string,
  owner: Issuer,
  env: Env = process.env,
) {
  z.uuid().parse(id);
  const { rows } = await query(
    `SELECT ${detailFields},${isIssuer} AS "isIssuer" FROM ${table(env)} WHERE id=$3 AND deleted_at IS NULL`,
    [...issuerParams(owner, env), id],
  );
  if (!rows.length) throw new AssistanceError("missing");
  return rows[0];
}

async function issuerCredential(
  query: AdminQuery,
  id: string,
  owner: Issuer,
  env: Env,
) {
  z.uuid().parse(id);
  const { rows } = await query(
    `SELECT ${detailFields},${isIssuer} AS "isIssuer",expires_at<=statement_timestamp() AS expired,
    CASE WHEN ${isIssuer} AND ${active} THEN token_ciphertext END AS ciphertext
    FROM ${table(env)} WHERE id=$3 AND deleted_at IS NULL`,
    [...issuerParams(owner, env), id],
  );
  if (!rows.length) throw new AssistanceError("missing");
  const { ciphertext, expired, ...details } = rows[0];
  if (!details.isIssuer) throw new AssistanceError("forbidden");
  if (details.revokedAt) throw new AssistanceError("revoked");
  if (expired) throw new AssistanceError("expired");
  return { details, ciphertext };
}

export async function revealAccess(
  query: AdminQuery,
  id: string,
  owner: Issuer,
  env: Env = process.env,
) {
  const { details, ciphertext } = await issuerCredential(query, id, owner, env);
  if (ciphertext === null) throw new AssistanceError("legacy_token");
  return {
    ...details,
    token: decryptCredential(String(details.id), String(ciphertext), env),
  };
}

export async function rotateLegacyAccess(
  query: AdminQuery,
  id: string,
  owner: Issuer,
  confirmed: boolean,
  env: Env = process.env,
) {
  if (confirmed !== true) throw new AssistanceError("confirmation_required");
  const { details, ciphertext } = await issuerCredential(query, id, owner, env);
  if (ciphertext !== null) throw new AssistanceError("already_recoverable");
  const credential = createCredential(String(details.id), env);
  const { rows } = await query(
    `UPDATE ${table(env)} SET token_ciphertext=$4,token_hash=$5,rotated_at=statement_timestamp(),rotated_by=$6
    WHERE id=$3 AND ${isIssuer} AND ${active} AND deleted_at IS NULL AND token_ciphertext IS NULL
    RETURNING ${detailFields}`,
    [
      ...issuerParams(owner, env),
      id,
      credential.ciphertext,
      credential.hash,
      owner.actor,
    ],
  );
  if (!rows.length) {
    await issuerCredential(query, id, owner, env);
    throw new AssistanceError("already_recoverable");
  }
  return { ...rows[0], isIssuer: true, token: credential.token };
}

export async function deleteExpiredAccess(
  query: AdminQuery,
  id: string,
  actor: string,
  env: Env = process.env,
) {
  z.uuid().parse(id);
  const { rows } = await query(
    `UPDATE ${table(env)} SET token_ciphertext=NULL,token_hash=NULL,deleted_at=statement_timestamp(),deleted_by=$2
    WHERE id=$1 AND expires_at<=statement_timestamp() AND deleted_at IS NULL RETURNING id`,
    [id, actor],
  );
  if (!rows.length) {
    const found = await query(
      `SELECT deleted_at FROM ${table(env)} WHERE id=$1`,
      [id],
    );
    if (!found.rows.length) throw new AssistanceError("missing");
    if (!found.rows[0].deleted_at) throw new AssistanceError("not_expired");
  }
  return { deleted: true };
}
