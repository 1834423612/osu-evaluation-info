"use client";
import { authenticatedAccount } from "../saved/scope.ts";
import { browserGeo } from "./publication-geo.ts";

type Send = (url: string, init: RequestInit) => Promise<Response>;

function actionOf(init: RequestInit) {
  if (typeof init.body !== "string") return null;
  try {
    return JSON.parse(init.body)?.action ?? null;
  } catch {
    return null;
  }
}

// Only mutation call sites use this helper. Exclude mixed read/write endpoints
// explicitly so browsing, sign-in, previews and session refreshes never look up IP.
function isPublication(url: string, init: RequestInit) {
  if (!/^(?:POST|PUT|PATCH|DELETE)$/i.test(init.method ?? "")) return false;
  if (!/^\/api\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/i.test(url)) return false;
  const path = url.slice(5);
  if (path === "planning/backup")
    return (
      init.method?.toUpperCase() === "PUT" &&
      new Headers(init.headers).get("X-Waho-Calendar-Update") === "1"
    );
  if (path === "account/institution") return actionOf(init) === "profile";
  if (path === "lists") return actionOf(init) !== "preview";
  if (path === "admin/rmp/assistance/access")
    return actionOf(init) !== "details";
  if (/^shares\/[^/]+\/events$/.test(path)) return actionOf(init) === "import";
  if (/^transfers(?:\/[^/]+)?$/.test(path)) return actionOf(init) !== "status";
  return (
    /^(?:community|feedback|share-actions|diagnostics\/report|calendar\/links|planning\/(?:shares|templates)|page-links(?:\/[^/]+)?|shares(?:\/(?!resolve$|read$)[^/]+)?)$/.test(
      path,
    ) ||
    /^admin\/(?:community|feedback|rmp(?:\/(?:batch|assistance))?)$/.test(path)
  );
}

async function headerFor(data: unknown) {
  if (!data) return null;
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  if (bytes.byteLength > 6500) return null;
  let code = "js",
    payload = bytes;
  if (bytes.length > 384 && typeof CompressionStream !== "undefined") {
    try {
      const stream = new Blob([bytes])
        .stream()
        .pipeThrough(new CompressionStream("gzip"));
      const zipped = new Uint8Array(await new Response(stream).arrayBuffer());
      if (zipped.length < bytes.length) {
        code = "gz";
        payload = zipped;
      }
    } catch {
      // A small observation can still be sent without compression.
    }
  }
  return payload.length <= 5800
    ? code + "." + btoa(String.fromCharCode(...payload))
    : null;
}

// Shared lookup work may outlive any one caller. Never cancel another pending publication.
function optionalObservation(
  task: Promise<string | null>,
  signal: AbortSignal | null | undefined,
  limit: number,
) {
  return new Promise<string | null>((resolve, reject) => {
    const finish = (value: string | null = null) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
      if (signal?.aborted) reject(signal.reason);
      else resolve(value);
    };
    const stop = () => finish();
    const timer = setTimeout(stop, limit);
    signal?.addEventListener("abort", stop, { once: true });
    task.then(finish, stop);
    if (signal?.aborted) stop();
  });
}

export function publicationScope(account: string | null) {
  return account ? "u:" + account : "guest";
}

export function createPublicationFetch(
  send: Send,
  lookup: () => Promise<unknown>,
  current: () => string | null = () => null,
): Send {
  return async (url, init) => {
    if (!isPublication(url, init)) return send(url, init);
    init.signal?.throwIfAborted();
    const headers = new Headers(init.headers);
    const owner = current();
    const expected =
      headers.get("X-Waho-Publication-Scope") ??
      publicationScope(headers.get("X-Waho-Account") ?? owner);
    headers.set("X-Waho-Publication-Scope", expected);
    headers.delete("X-Waho-Geo");
    try {
      const value = await optionalObservation(
        lookup().then(headerFor),
        init.signal,
        2600,
      );
      if (value) headers.set("X-Waho-Geo", value);
    } catch {
      // Ad blockers, offline and older browsers must not break the main write.
    }
    init.signal?.throwIfAborted();
    if (owner !== current())
      return Response.json({ error: "account_changed" }, { status: 401 });
    // Keep the original body, cookies, actor binding, cancellation and idempotency.
    // Never forward browser observations through a redirect or retry the mutation.
    return send(url, { ...init, headers, redirect: "error" });
  };
}

export const publicationFetch = createPublicationFetch(
  (url, init) => fetch(url, init),
  browserGeo,
  authenticatedAccount,
);
