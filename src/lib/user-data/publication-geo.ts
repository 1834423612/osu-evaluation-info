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
  // IPv4-only clients do not need another lookup after a complete primary result.
  if (score(ipv4) < 3 || (ipv6 && score(ipv6) < 3)) {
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
