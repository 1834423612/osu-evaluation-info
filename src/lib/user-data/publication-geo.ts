"use client";
import {
  parseBrowserGeo,
  providerObservation,
  type BrowserGeo,
  type GeoObservation,
} from "./geo-payload.ts";

const endpoints = {
  ipv4: "https://ipv4.geojs.io/v1/ip/geo.json",
  ipv6: "https://ipv6.geojs.io/v1/ip/geo.json",
  backup: "https://api.ipapi.is/",
} as const;
const maxBytes = 16 * 1024;
// Only the anonymous fallback shares its daily quota across a campus NAT.
// Keep observations in memory. Share just the retry time across tabs.
const retryKey = "waho:ipapi:retryAt";
let retryAt = 0;
function backupDeadline() {
  try {
    const stored = Number(window.localStorage.getItem(retryKey));
    if (Number.isSafeInteger(stored) && stored > retryAt) retryAt = stored;
  } catch {
    // Private browsing can deny access even to the localStorage getter.
  }
  return retryAt;
}

function deferBackup(header: string | null) {
  const now = Date.now();
  const date =
    header && /^\d+$/.test(header)
      ? now + Number(header) * 1000
      : Date.parse(header ?? "");
  // Cross-origin responses need not expose Retry-After. The anonymous
  // provider resets its daily limit at midnight UTC.
  const day = 86_400_000;
  const until =
    Number.isSafeInteger(date) && date >= now ? date : now - (now % day) + day;
  retryAt = Math.max(backupDeadline(), until);
  try {
    window.localStorage.setItem(retryKey, String(retryAt));
  } catch {
    // This tab still honors the in-memory deadline.
  }
}

async function request(endpoint: keyof typeof endpoints, signal: AbortSignal) {
  const url = endpoints[endpoint];
  const response = await fetch(url, {
    mode: "cors",
    credentials: "omit",
    referrer: "",
    referrerPolicy: "no-referrer",
    redirect: "error",
    cache: "no-store",
    signal,
  });
  if (endpoint === "backup" && response.status === 429) {
    deferBackup(response.headers.get("retry-after"));
    return null;
  }
  if (
    !response.ok ||
    response.redirected ||
    (response.url && response.url !== url) ||
    !/^application\/json(?:\s*;|$)/i.test(
      response.headers.get("content-type") ?? "",
    ) ||
    Number(response.headers.get("content-length")) > maxBytes ||
    !response.body
  )
    return null;
  const stream = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let content = "",
    size = 0;
  try {
    while (!signal.aborted) {
      const { done, value } = await stream.read();
      if (done) {
        const raw = JSON.parse(content + decoder.decode());
        return endpoint === "backup"
          ? providerObservation("ipapi", raw)
          : providerObservation("geojs", raw, endpoint);
      }
      size += value.byteLength;
      if (size > maxBytes) return null;
      content += decoder.decode(value, { stream: true });
    }
    return null;
  } finally {
    void stream.cancel().catch(() => {});
  }
}
async function lookup(
  endpoint: keyof typeof endpoints,
): Promise<GeoObservation | null> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request(endpoint, controller.signal),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 1200);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
function score(observation: GeoObservation | null) {
  if (!observation) return -1;
  const geo = observation.geo;
  const place = "location" in geo && geo.location ? geo.location : geo;
  const country = place.country && place.country !== "Unknown";
  const coordinates =
    "lat" in place
      ? place.lat != null && place.lon != null
      : "latitude" in place &&
        place.latitude != null &&
        place.longitude != null;
  return (country ? 2 : 0) + Number(coordinates);
}

async function collect(): Promise<BrowserGeo | null> {
  const [ipv4, ipv6] = await Promise.all([lookup("ipv4"), lookup("ipv6")]);
  const data = { collectedAt: new Date().toISOString(), ipv4, ipv6 };
  // Try to recover IPv4 even when IPv6 succeeds, never just to enrich IPv6.
  if (score(ipv4) < 3 && Date.now() >= backupDeadline()) {
    const backup = await lookup("backup");
    if (backup) {
      const family = backup.address.includes(":") ? "ipv6" : "ipv4";
      if (score(backup) > score(data[family])) data[family] = backup;
    }
  }
  return (
    parseBrowserGeo(data) ??
    parseBrowserGeo({ ...data, ipv6: null }) ??
    parseBrowserGeo({ ...data, ipv4: null })
  );
}

let cached: { expires: number; data: BrowserGeo | null } | undefined;
let pending: Promise<BrowserGeo | null> | undefined;

export async function browserGeo(): Promise<BrowserGeo | null> {
  if (
    typeof window === "undefined" ||
    process.env.NEXT_PUBLIC_PUBLICATION_GEO !== "1" ||
    process.env.NEXT_PUBLIC_WAHO_SANDBOX === "1"
  )
    return null;
  if (cached && Date.now() < cached.expires) return cached.data;
  if (!pending) {
    pending = collect()
      .catch(() => null)
      .then((data) => {
        cached = { expires: Date.now() + (data ? 120000 : 30000), data };
        return data;
      })
      .finally(() => {
        pending = undefined;
      });
  }
  return pending;
}
