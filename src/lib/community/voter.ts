import { randomUUID, timingSafeEqual } from "node:crypto";
import { UserDataError } from "../user-data/http.ts";
import { userDataTable } from "../user-data/namespace.ts";
import { requestNetwork } from "../user-data/network.ts";
import { privateDigest } from "../user-data/rate-limit.ts";
import type { Topic } from "./model.ts";

export type CommunityQuery = (
  sql: string,
  values: unknown[],
) => Promise<{ rows: Record<string, unknown>[] }>;
export type Voter = {
  accountId: string | null;
  voter: string | null;
  browserKey: string | null;
  cookie?: string;
};
const lifetime = 90 * 86400;
export function targetDigest(target: Topic, source: string) {
  return privateDigest(
    JSON.stringify([target.kind, target.id, source]),
    "community",
  );
}

// Mint a credential only when voting. Reads and disabled analytics never set
// tracking cookies. A client-supplied device ID cannot authorize any action.
export function voterFor(
  headers: Headers,
  target: Topic,
  accountId: string | null,
  create = false,
  now = Date.now(),
): Voter {
  const secure = process.env.NODE_ENV === "production";
  const name = secure ? "__Host-waho_vote" : "waho_vote";
  const value =
    headers
      .get("cookie")
      ?.split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith(name + "="))
      ?.slice(name.length + 1) ?? "";
  const match = /^([0-9a-f-]{36}\.([0-9]{13}))\.([a-f0-9]{64})$/.exec(value);
  let token: string | null = null,
    cookie: string | undefined;
  if (
    match &&
    Number(match[2]) > now &&
    timingSafeEqual(
      Buffer.from(match[3]),
      Buffer.from(privateDigest(match[1], "vote-cookie")),
    )
  )
    token = match[1];
  if (!token && create) {
    token = randomUUID() + "." + (now + lifetime * 1000);
    cookie =
      name +
      "=" +
      token +
      "." +
      privateDigest(token, "vote-cookie") +
      "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
      lifetime +
      (secure ? "; Secure" : "");
  }
  const browserKey = token ? targetDigest(target, "guest:" + token) : null;
  return {
    accountId,
    browserKey,
    voter: accountId
      ? targetDigest(target, "account:" + accountId)
      : browserKey,
    cookie,
  };
}

// Independent, continuously refilling quotas. expires_at is the time a
// bucket is full again. Claim all rows in sorted order to avoid deadlocks.
// Callers roll back the transaction if any one bucket is exhausted.
export async function spendBudget(
  query: CommunityQuery,
  headers: Headers,
  actor: Voter,
  target: Topic,
  device: string | null,
  action: "vote" | "comment" | "remove",
) {
  const address = requestNetwork(headers).address;
  const fingerprint = JSON.stringify([
    address,
    headers.get("user-agent")?.slice(0, 300),
    headers.get("accept-language")?.slice(0, 80),
  ]);
  const isVote = action === "vote";
  const buckets: [string, string, number][] = [];
  if (actor.accountId)
    buckets.push(["account", actor.accountId, isVote ? 40 : 6]);
  if (isVote && device) buckets.push(["device", device, 30]);
  if (isVote && actor.browserKey)
    buckets.push(["browser", actor.browserKey, 16]);
  if (address) buckets.push(["network", address, 600]);
  buckets.push(
    ["context", fingerprint, address ? 90 : 300],
    ["target", JSON.stringify([target.kind, target.id]), isVote ? 300 : 60],
    ["all", "*", isVote ? 2400 : 300],
  );
  // A single statement admits the request only when every quota permits it.
  const table = userDataTable("cooldown_bucket");
  const claimed = await query(
    `
  INSERT INTO ${table} AS limits (bucket,expires_at)
  SELECT digest,statement_timestamp() + interval '1 minute' / capacity
  FROM unnest($1::text[], $2::int[]) AS b(digest,capacity) ORDER BY digest
  ON CONFLICT (bucket) DO UPDATE SET expires_at=
   greatest(limits.expires_at,statement_timestamp()) + (excluded.expires_at-statement_timestamp())
  WHERE greatest(limits.expires_at,statement_timestamp()) + (excluded.expires_at-statement_timestamp())
    <= statement_timestamp()+interval '1 minute'
  RETURNING 1`,
    [
      buckets.map(([scope, key]) =>
        privateDigest(JSON.stringify([action, scope, key]), "community-limit"),
      ),
      buckets.map(([, , capacity]) => capacity),
    ],
  );
  if (claimed.rows.length !== buckets.length)
    throw new UserDataError("rate_limited", 429);
}
