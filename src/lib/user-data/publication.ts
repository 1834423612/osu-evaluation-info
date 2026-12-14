import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { gunzipSync } from "node:zlib";
import { parseBrowserGeo, type BrowserGeo } from "./geo-payload.ts";
import type { Pool, PoolClient } from "pg";
import { getDatabasePool } from "../db.ts";
import { requestNetwork } from "./network.ts";
import { userDataTable } from "./namespace.ts";
import { UserDataError, assertPublicationScope } from "./http.ts";

type Connection = Pick<PoolClient, "query">;
type Operation =
  | `community.${"comment" | "remove" | "up" | "down" | "undo" | "hide" | "unhide"}`
  | `list.${"create" | "edit" | "delete" | "recover" | "withdraw" | "detach" | "follow" | "unfollow" | "fork" | "decline" | "propose" | "restore" | "merge"}`
  | `share.${"create" | "revoke" | "renew-code" | "copy" | "rotate" | "import"}`
  | `transfer.${"create" | "request" | "revoke" | "claim" | "ack" | "approve"}`
  | `${"calendar" | "plan" | "page"}.${"create" | "revoke"}`
  | "calendar.update"
  | "share.import-request"
  | `${"list" | "share" | "calendar" | "page" | "plan" | "transfer"}.${"show-link" | "copy-link" | "system-share" | "subscribe"}`
  | "page.reuse"
  | "profile.update"
  | "template.submit"
  | "feedback.submit"
  | "feedback.review"
  | "diagnostic.submit"
  | `rmp.${"publish" | "propose" | "issue" | "rotate" | "reveal" | "revoke" | "delete" | "job" | "close" | "reject"}`;
type RmpMachineAction = "rmp.machine-publish" | "rmp.machine-propose";
type MachineAction =
  RmpMachineAction | "calendar.machine-update" | "calendar.feed-refresh";
type Delegation = { issuerAccountId: string | null; grantId: string };
type Principal = { accountId?: string | null; id?: string | null };
export type PublicationRecorder = (
  tx: Connection,
  action: Operation,
  target: string,
  related?: string | null,
) => Promise<void>;
type Stored = {
  id: string;
  created_at: Date | string;
  action: Operation | MachineAction;
  target_digest: Uint8Array;
  key_id: string;
  evidence: Uint8Array;
  geo_digest?: Uint8Array | null;
};

// The lookup key, guest pseudonyms and encryption key have separate domains.
// A dedicated key can be rotated independently of guest sessions and share URLs.
function keys(env: NodeJS.ProcessEnv) {
  const secret =
    env.PUBLICATION_AUDIT_SECRET ||
    env.USER_DATA_SECRET ||
    env.BETTER_AUTH_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32)
    throw new UserDataError("audit_key", 503);
  const derive = (name: string) =>
    createHmac("sha256", secret)
      .update("waho/publication/v1/" + name)
      .digest();
  return {
    encryption: derive("aes256"),
    lookup: derive("lookup"),
    geoEncryption: derive("geo-aes256"),
    geoLookup: derive("geo-lookup"),
    guest: derive("guest"),
    id: derive("key-id").toString("hex").slice(0, 16),
  };
}
// PostgreSQL UUID equality ignores case. Preserve opaque identities and
// domain-specific composite strings exactly as supplied by the server.
function canonicalTarget(domain: string, target: string) {
  return domain !== "profile" &&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(target)
    ? target.toLowerCase()
    : target;
}

export function publicationTarget(
  domain: string,
  target: string,
  env: NodeJS.ProcessEnv = process.env,
) {
  return targetDigest(domain, target, keys(env));
}

function targetDigest(domain: string, target: string, key: KeySet) {
  return createHmac("sha256", key.lookup)
    .update(JSON.stringify([domain, canonicalTarget(domain, target)]))
    .digest();
}
function associated(row: Omit<Stored, "evidence">) {
  return Buffer.from(
    JSON.stringify([
      "v1",
      row.id,
      new Date(row.created_at).toISOString(),
      row.action,
      Buffer.from(row.target_digest).toString("hex"),
      row.key_id,
      ...(row.geo_digest ? [Buffer.from(row.geo_digest).toString("hex")] : []),
    ]),
  );
}
type Evidence = Partial<Delegation> & {
  accountId: string | null;
  guest: string | null;
  address: string | null;
  source: string;
  userAgent: string | null;
  browser?: {
    primary: string;
    secondary: string | null;
    collectedAt: string;
    match: ReturnType<typeof compareAddress>;
    clocks?: ProviderClocks;
  };
  target: string;
  related: string | null;
};

type GeoRow = Pick<Stored, "created_at" | "key_id" | "evidence"> & {
  digest: Uint8Array;
};
type Observation = Pick<BrowserGeo, "ipv4" | "ipv6">;
type KeySet = ReturnType<typeof keys>;

function encrypt(data: unknown, key: Buffer, aad: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad);
  const bytes = Buffer.concat([
    cipher.update(JSON.stringify(data), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]);
}
function decrypt(evidence: Uint8Array, key: Buffer, aad: Buffer) {
  const data = Buffer.from(evidence);
  const cipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
  cipher.setAAD(aad);
  cipher.setAuthTag(data.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString(
      "utf8",
    ),
  );
}

// There is deliberately no outgoing network client here. Never let a browser
// assertion replace the verified proxy header or rescue a missing ingress.
function reportedGeo(value: string | null, env: NodeJS.ProcessEnv) {
  if (
    env.NEXT_PUBLIC_PUBLICATION_GEO !== "1" ||
    env.NEXT_PUBLIC_WAHO_SANDBOX === "1" ||
    !value ||
    value.length > 7800 ||
    !/^(?:gz|js)\.[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
    return null;
  try {
    const base64 = value.slice(3);
    const input = Buffer.from(base64, "base64");
    if (input.toString("base64") !== base64) return null;
    const data = value.startsWith("gz.")
      ? gunzipSync(input, { maxOutputLength: 6500 })
      : input;
    const text = new TextDecoder("utf-8", { fatal: true }).decode(data);
    return parseBrowserGeo(JSON.parse(text));
  } catch {
    return null;
  }
}

function compareAddress(ingress: string | null, { ipv4, ipv6 }: Observation) {
  if (!ingress) return "unavailable";
  // Format IPv6 text without resolving a hostname. The ingress can be
  // IPv4-mapped IPv6, long-form IPv6, or have an interface scope.
  const normalized = (address: string) => {
    if (!address.includes(":")) return address;
    try {
      const canonical = new URL("http://[" + address.split("%")[0] + "]/")
        .hostname;
      const mapped = canonical.match(/^\[::ffff:([a-f0-9]+):([a-f0-9]+)\]$/);
      if (mapped)
        return mapped
          .slice(1)
          .flatMap((part) => {
            const n = Number.parseInt(part, 16);
            return [n >> 8, n & 255];
          })
          .join(".");
      return canonical;
    } catch {
      return address;
    }
  };
  const value = normalized(ingress);
  if (ipv4 && value === ipv4.address) return "ipv4";
  if (ipv6 && value === normalized(ipv6.address)) return "ipv6";
  return "different";
}

function associatedGeo(row: Omit<GeoRow, "evidence">) {
  return Buffer.from(
    JSON.stringify([
      "geo-v1",
      new Date(row.created_at).toISOString(),
      Buffer.from(row.digest).toString("hex"),
      row.key_id,
    ]),
  );
}

type ProviderClock = {
  local_time?: string | null;
  local_time_unix?: number | null;
};
type ProviderClocks = Partial<Record<keyof Observation, ProviderClock>>;
// Do not make one geo row per second just because a provider includes a clock.
// Its exact values belong to the corresponding encrypted event.
function splitGeo(data: BrowserGeo) {
  const observation: Observation = { ipv4: data.ipv4, ipv6: data.ipv6 };
  const clocks: ProviderClocks = {};
  for (const family of ["ipv4", "ipv6"] as const) {
    const item = observation[family];
    if (item?.provider !== "ipapi" || !item.geo.location) continue;
    const { local_time, local_time_unix, ...location } = item.geo.location;
    if (local_time === undefined && local_time_unix === undefined) continue;
    clocks[family] = { local_time, local_time_unix };
    observation[family] = { ...item, geo: { ...item.geo, location } };
  }
  return {
    observation,
    clocks: Object.keys(clocks).length ? clocks : undefined,
  };
}

async function storeGeo(
  tx: Connection,
  observation: Observation,
  now: Date,
  key: KeySet,
) {
  const digest = createHmac("sha256", key.geoLookup)
    .update(JSON.stringify([now.toISOString().slice(0, 10), observation]))
    .digest();
  const row = { digest, created_at: now, key_id: key.id };
  const sealed = encrypt(observation, key.geoEncryption, associatedGeo(row));
  await tx.query(
    "INSERT INTO " +
      userDataTable("publication_geo") +
      "(digest,created_at,key_id,evidence) VALUES($1,$2,$3,$4) ON CONFLICT (digest) DO NOTHING",
    [digest, now, key.id, sealed],
  );
  return digest;
}

export function readPublicationGeo(
  row: GeoRow,
  env: NodeJS.ProcessEnv = process.env,
): Observation {
  const key = keys(env);
  if (row.key_id !== key.id) throw Error("Publication key mismatch");
  return decrypt(row.evidence, key.geoEncryption, associatedGeo(row));
}

// Only pass a principal created on the server. Never serialize the Request,
// cookies, links, tokens, arbitrary headers, form input or user-supplied content.
export function publicationRecorder(
  headers: Headers,
  principal: Principal,
  env: NodeJS.ProcessEnv = process.env,
): PublicationRecorder {
  assertPublicationScope(headers, principal.accountId);
  return recorder(headers, principal, env);
}

// Bearer requests are actions by a delegated client. The issuing account
// authorized the grant but did not necessarily send this request.
export async function recordMachinePublication(
  tx: Connection,
  headers: Headers,
  action: RmpMachineAction,
  grantId: string,
  issuerAccountId: string | null,
  env: NodeJS.ProcessEnv = process.env,
) {
  if (!issuerAccountId && env.NODE_ENV === "production")
    throw new UserDataError("audit_context", 503);
  const id = canonicalTarget("rmp", grantId);
  await recorder(headers, {}, env, { issuerAccountId, grantId: id })(
    tx,
    action,
    id,
  );
}

export function delegatedCalendarRecorder(
  headers: Headers,
  grantId: string,
  issuerAccountId: string,
  env: NodeJS.ProcessEnv = process.env,
): PublicationRecorder {
  if (!grantId || !issuerAccountId)
    throw new UserDataError("audit_context", 503);
  const write = recorder(headers, {}, env, {
    grantId: canonicalTarget("calendar", grantId),
    issuerAccountId,
  });
  return async (tx, action, target, related) => {
    if (action !== "calendar.update")
      throw new UserDataError("audit_context", 503);
    await write(tx, "calendar.machine-update", target, related);
  };
}

function recorder(
  headers: Headers,
  principal: Principal,
  env: NodeJS.ProcessEnv,
  delegation?: Delegation,
) {
  const hosted = env.VERCEL === "1";
  const network = requestNetwork(
    headers,
    hosted && !env.USER_DATA_TRUSTED_PROXY_HEADER
      ? { ...env, USER_DATA_TRUSTED_PROXY_HEADER: "x-vercel-forwarded-for" }
      : env,
  );
  const agent =
    headers
      .get("user-agent")
      ?.replace(/[\p{Cc}\p{Cf}]/gu, " ")
      .trim()
      .slice(0, 1024) || null;
  const accountId = principal.accountId || null;
  const guest = accountId ? null : principal.id;
  return async (
    tx: Connection,
    action: Operation | MachineAction,
    target: string,
    related: string | null = null,
  ) => {
    if (
      (env.NODE_ENV === "production" && (!network.address || !agent)) ||
      (env.PUBLICATION_REQUIRE_IP === "1" && !network.address)
    )
      throw new UserDataError("audit_ingress", 503);
    const key = keys(env);
    const domain = action.split(".")[0];
    const created_at = new Date();
    const browser = delegation
      ? null
      : reportedGeo(headers.get("X-Waho-Geo"), env);
    const split = browser ? splitGeo(browser) : null;
    const geo_digest = split
      ? await storeGeo(tx, split.observation, created_at, key)
      : null;
    const record: Evidence = {
      ...delegation,
      accountId,
      guest: guest
        ? createHmac("sha256", key.guest).update(guest).digest("hex")
        : null,
      address: network.address,
      source: network.source,
      userAgent: agent,
      ...(browser && {
        browser: {
          primary: browser.ipv4?.address ?? browser.ipv6!.address,
          secondary: browser.ipv4 ? (browser.ipv6?.address ?? null) : null,
          collectedAt: browser.collectedAt,
          clocks: split?.clocks,
          match: compareAddress(network.address, browser),
        },
      }),
      target: canonicalTarget(domain, target),
      related: related === null ? null : canonicalTarget(domain, related),
    };
    await appendPublication(tx, action, record, key, created_at, geo_digest);
  };
}

// This is a background projection of a feed its owner already authorized.
// The public reader is neither the acting account nor the publishing client.
// Use the locked, affected share as the grant, never a feed URL or token.
export function calendarFeedRecorder(
  owner: string,
  env: NodeJS.ProcessEnv = process.env,
): PublicationRecorder {
  if (!owner) throw new UserDataError("audit_context", 503);
  return async (tx, action, target, related) => {
    if (action !== "calendar.update" || !target || related != null)
      throw new UserDataError("audit_context", 503);
    const id = canonicalTarget("calendar", target);
    await appendPublication(
      tx,
      "calendar.feed-refresh",
      {
        issuerAccountId: owner,
        grantId: id,
        target: id,
        related: null,
        accountId: null,
        guest: null,
        source: "calendar-subscription",
        address: null,
        userAgent: null,
      },
      keys(env),
      new Date(),
      null,
    );
  };
}

async function appendPublication(
  tx: Connection,
  action: Stored["action"],
  record: Evidence,
  key: KeySet,
  created_at: Date,
  geo_digest: Buffer | null,
) {
  const domain = action.split(".")[0];
  const row = {
    id: randomUUID(),
    created_at,
    geo_digest,
    action,
    target_digest: targetDigest(domain, record.target, key),
    key_id: key.id,
  };
  const evidence = encrypt(record, key.encryption, associated(row));
  const columns = geo_digest ? ",geo_digest" : "";
  const values = geo_digest ? ",$7" : "";
  await tx.query(
    `INSERT INTO ${userDataTable("publication_event")}(id,created_at,action,target_digest,key_id,evidence${columns}) VALUES($1,$2,$3,$4,$5,$6${values})`,
    [
      row.id,
      row.created_at,
      action,
      row.target_digest,
      key.id,
      evidence,
      ...(geo_digest ? [geo_digest] : []),
    ],
  );
}

// Offline use by the database operator only. No HTTP reader or browser import.
export function readPublicationEvidence(
  row: Stored,
  env: NodeJS.ProcessEnv = process.env,
): Evidence {
  const key = keys(env);
  if (row.key_id !== key.id) throw Error("Publication key mismatch");
  return decrypt(row.evidence, key.encryption, associated(row));
}

// Headless data fixtures call the stores directly without an HTTP request.
// Web actions are typed to pass a recorder, production must fail closed.
export const requireRecorder: PublicationRecorder = async () => {
  if (process.env.NODE_ENV === "production")
    throw new UserDataError("audit_context", 503);
};

// Stores which already hold a transaction call the recorder on that client.
// Single-statement writers use this wrapper so an audit failure cannot publish.
export async function auditedWrite<T>(
  audit: PublicationRecorder,
  action: Operation,
  target: string | ((result: T) => string | null),
  write: (db: PoolClient) => Promise<T>,
  pool: Pick<Pool, "connect"> = getDatabasePool(),
) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const result = await write(db);
    // Idempotent revocations disclose nothing about another owner's link.
    const subject = typeof target === "function" ? target(result) : target;
    if (subject !== null) await audit(db, action, subject);
    await db.query("COMMIT");
    return result;
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    db.release();
  }
}
