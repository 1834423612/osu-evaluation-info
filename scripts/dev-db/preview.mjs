import { localDevOrigin } from "../../src/lib/development/hosts.ts";
import { createServer, request as httpRequest } from "node:http";
import { connect } from "node:net";
import { once } from "node:events";
import { parseEvaluationBatch } from "../../src/lib/evaluations/batch-input.ts";
import { parseRmpPreviewBatch } from "../../src/lib/rmp/insights.ts";

// Only published, anonymous data contracts. No cookies, forwarding headers,
// signed URLs or account/administration requests cross this boundary.
const publicPath =
  /^\/api\/(?:catalog(?:\/(?:availability|changes|course|facets|subjects|search(?:\/suggestions)?))?|course-conversions|evaluations|popular|ssle\/roster|calendar\/academic|planning\/curricula|people\/evidence|syllabus(?:\/(?:assets|revisions))?|rmp\/(?:course(?:\/(?:leads|reviews))?|professors(?:\/(?:names|\d+))?))$/;
const batches = new Map([
  ["/api/evaluations", parseEvaluationBatch],
  ["/api/rmp/summaries", parseRmpPreviewBatch],
]);
function fail(res, code = 403) {
  if (res.destroyed || res.writableEnded) return;
  if (res.headersSent) {
    res.destroy();
    return;
  }
  res.writeHead(code, {
    "content-type": "application/json",
    "cache-control": "no-store",
  });
  res.end('{"error":"preview_read_only"}');
}
async function forward(req, res, origin, localPort, read) {
  if (
    req.headers.host !== new URL(origin).host ||
    !/^\/(?![\\/])/.test(req.url) ||
    req.url.length > 8192 ||
    (req.headers["sec-fetch-site"] === "cross-site" &&
      req.headers["sec-fetch-mode"] !== "navigate")
  )
    return fail(res);
  const url = new URL(req.url, origin);
  const path = url.pathname;
  if (url.origin !== origin || /%2f|%5c/i.test(path)) return fail(res);
  if (path === "/api/debug/source" && req.method === "GET") {
    res.writeHead(200, {
      "content-type": "application/json",
      "cache-control": "no-store",
    });
    res.end(JSON.stringify({ preview: true, port: localPort }));
    return;
  }
  if (
    path === "/api" ||
    path.startsWith("/api/") ||
    path.startsWith("/data/")
  ) {
    if (
      [...url.searchParams.keys()].some((k) =>
        /secret|password|token|sessionId|cookie|^key$|authorization/i.test(k),
      )
    )
      return fail(res);
    const options = {
      method: req.method,
      redirect: "error",
      headers: { accept: "application/json" },
    };
    if (
      req.method === "POST" &&
      batches.has(path) &&
      req.headers.origin === origin &&
      req.headers["content-type"]?.startsWith("application/json")
    ) {
      const parts = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 131072) return fail(res, 413);
        parts.push(chunk);
      }
      try {
        const courses = batches.get(path)(
          JSON.parse(Buffer.concat(parts).toString()),
        );
        options.body = JSON.stringify({ courses });
        options.headers["content-type"] = "application/json";
      } catch {
        return fail(res, 400);
      }
    } else if (
      req.method !== "GET" ||
      (!publicPath.test(path) &&
        !/^\/data\/course-conversions\/(?:editions\/[a-f0-9]{64}\/)?(?:manifest\.json|quarter-semester\.jsonl(?:\.gz)?)$/.test(
          path,
        ))
    )
      return fail(res);
    if (res.destroyed) return;
    const controller = new AbortController();
    const abort = () => controller.abort();
    res.once("close", abort);
    const timeout = setTimeout(abort, 20000);
    try {
      const response = await read(
        "https://osu-course.kjch.net" + path + url.search,
        { ...options, signal: controller.signal },
      );
      if (res.destroyed) {
        await response.body?.cancel();
        return;
      }
      const type = response.headers.get("content-type") ?? "";
      if (
        !/^(application\/(json|pdf|octet-stream|gzip|x-ndjson)|image\/(jpeg|png|webp))\b/i.test(
          type,
        )
      ) {
        await response.body?.cancel();
        return fail(res, 502);
      }
      const disposition = response.headers.get("content-disposition");
      res.writeHead(response.status, {
        "content-type": type,
        "x-content-type-options": "nosniff",
        "cache-control": "no-store",
        ...(disposition ? { "content-disposition": disposition } : {}),
      });
      // Keep body errors inside this request, even if the tab closes between
      // receiving the headers and the first byte of a slow response.
      if (response.body) {
        for await (const chunk of response.body) {
          if (res.destroyed) return;
          if (!res.write(chunk))
            await once(res, "drain", { signal: controller.signal });
        }
      }
      res.end();
    } finally {
      clearTimeout(timeout);
      res.off("close", abort);
    }
    return;
  }
  // Serve exactly the local Next UI, with no access to its session.
  if (
    !localPort ||
    req.method !== "GET" ||
    !/^\/(?:popular|history|calendar|ssle|updates|methodology|reference|rmp(?:\/\d+)?|legal\/[a-z-]+|(?:brand|_next|fonts|icons)\/.+|[\w.-]+\.(?:ico|png|webp|svg|webmanifest))?$/.test(
      path,
    )
  ) {
    if (req.method === "GET" && req.headers["sec-fetch-mode"] === "navigate") {
      res.writeHead(403, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
      });
      res.end(
        '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Read only</title><main style="font:16px system-ui;max-width:36rem;margin:15vh auto;padding:24px"><h2>只读预览 · Public data only</h2><p>此页面需要本地测试环境。Switch back to local data for this page.</p><a href="/">返回预览首页 · Preview home</a></main>',
      );
      return;
    }
    return fail(res);
  }
  const headers = {};
  for (const key of [
    "accept",
    "accept-language",
    "rsc",
    "next-router-prefetch",
    "next-router-state-tree",
    "next-url",
  ]) {
    if (req.headers[key]) headers[key] = req.headers[key];
  }
  const upstream = httpRequest(
    { host: "127.0.0.1", port: localPort, path: path + url.search, headers },
    (reply) => {
      const headers = { ...reply.headers };
      delete headers["set-cookie"];
      reply.on("error", () => fail(res, 502));
      res.writeHead(reply.statusCode, headers);
      reply.pipe(res);
    },
  );
  res.on("close", () => upstream.destroy());
  upstream.on("error", () => fail(res, 502));
  upstream.end();
}
export async function createPreview(
  read = fetch,
  { privateNetwork = false, names = "" } = {},
) {
  function requestOrigin(req) {
    const incoming = localDevOrigin(req.headers, req.socket, names);
    return privateNetwork || incoming === origin ? incoming : null;
  }
  let localPort;
  const server = createServer((req, res) => {
    res.on("error", () => res.destroy());
    const incoming = requestOrigin(req);
    if (!incoming) return fail(res);
    void forward(req, res, incoming, localPort, read).catch(() =>
      fail(res, 502),
    );
  });
  server.listen(0, privateNetwork ? "0.0.0.0" : "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  const origin = "http://127.0.0.1:" + port;
  // HMR traffic stays on loopback even while reading the public site.
  server.on("upgrade", (req, socket, head) => {
    if (
      !localPort ||
      !req.headers.origin ||
      req.headers.origin !== requestOrigin(req) ||
      !/^\/_next\/(?:webpack-)?hmr(?:\?|$)/.test(req.url) ||
      !/^[a-z0-9+/=]{24}$/i.test(req.headers["sec-websocket-key"] ?? "")
    )
      return socket.destroy();
    const relay = connect(localPort, "127.0.0.1", () => {
      relay.write(
        "GET " +
          req.url +
          " HTTP/1.1\r\nHost: 127.0.0.1:" +
          localPort +
          "\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: " +
          req.headers["sec-websocket-key"] +
          "\r\n\r\n",
      );
      relay.write(head);
      socket.pipe(relay).pipe(socket);
    });
    relay.on("error", () => socket.destroy());
    socket.on("error", () => relay.destroy());
    socket.on("close", () => relay.destroy());
  });
  return {
    port,
    origin,
    attach(port) {
      localPort = port;
    },
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
