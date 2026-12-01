import { createServer } from "node:http";
import { fixtureResponse, seedBrowser, seedData } from "./fixtures.mjs";
import { routes, states, localOrigin } from "./routes.mjs";
const origin = localOrigin(process.argv[2] ?? "http://127.0.0.1:3438"),
  port = Number(process.argv[3] ?? 3437);
const examples = [...routes, ...states];
const pages = new Set(
  examples.map(([, path]) => new URL(path, origin).pathname),
);
const header = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "same-origin",
};
const csp =
  "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; form-action 'self'; base-uri 'self'";
const documentHeader = {
  ...header,
  "content-type": "text/html; charset=utf-8",
  "content-security-policy": csp,
};
const shell = (body) =>
  '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><title>WahO! · Fixture review</title><style>body{max-width:55rem;margin:3rem auto;padding:0 1rem;font:1rem/1.55 system-ui;color:#17382b}ul{columns:2;padding:0;list-style:none}li{break-inside:avoid;margin-bottom:.6rem}a{color:#17593b;margin-left:.4rem}@media(max-width:580px){ul{columns:1}}</style><main>' +
  body +
  "</main></html>";
function listing(items) {
  return (
    "<ul>" +
    items
      .map(
        ([name]) =>
          "<li>" +
          name +
          ["en", "zh"]
            .map(
              (locale) =>
                '<a href="/review/open?scenario=' +
                name +
                "&amp;locale=" +
                locale +
                '">' +
                (locale === "en" ? "English" : "中文") +
                "</a>",
            )
            .join("") +
          "</li>",
      )
      .join("") +
    "</ul>"
  );
}
const safeJson = (value) => JSON.stringify(value).replaceAll("<", "\\u003c");
const respond = (res, status, headers, body) => {
  res.writeHead(status, headers);
  res.end(body);
};
const server = createServer(async (req, res) => {
  try {
    const local = "http://" + req.headers.host;
    if (
      !["localhost:" + port, "127.0.0.1:" + port].includes(req.headers.host) ||
      !req.url?.startsWith("/") ||
      req.url.startsWith("//")
    )
      return respond(res, 400, header, "Invalid local request");
    const url = new URL(req.url, local),
      path = url.pathname;
    if (req.headers.origin && req.headers.origin !== local)
      return respond(res, 403, header, "Local requests only");
    if (path.startsWith("/api/")) {
      let raw = "";
      for await (const part of req) {
        raw += part.toString();
        if (Buffer.byteLength(raw) > 131072)
          return respond(res, 413, header, "Body too large");
      }
      const ref = req.headers.referer ? new URL(req.headers.referer) : null;
      const fallback = (req.headers.cookie ?? "")
        .split(";")
        .map((value) => value.trim())
        .find((value) => value.startsWith("waho_review_fixture="))
        ?.split("=")[1];
      const scenario =
        ref?.origin === local &&
        examples.some(([name]) => name === ref.searchParams.get("review"))
          ? ref.searchParams.get("review")
          : (examples.find(
              ([, p]) => new URL(p, origin).pathname === ref?.pathname,
            )?.[0] ??
            examples.find(([name]) => name === fallback)?.[0] ??
            "home");
      const response = fixtureResponse(
        url,
        scenario,
        raw && req.headers["content-type"]?.includes("application/json")
          ? JSON.parse(raw)
          : null,
      );
      return respond(
        res,
        response.status,
        { ...header, "content-type": "application/json" },
        JSON.stringify(response.json),
      );
    }
    if (!["GET", "HEAD"].includes(req.method))
      return respond(res, 405, header, "Read only");
    if (path === "/review" || path === "/review/")
      return respond(
        res,
        200,
        documentHeader,
        shell(
          "<h1>WahO! fixture review</h1><p>Select a page and language. These examples use synthetic data. Return here to open another scenario.</p><h2>Pages</h2>" +
            listing(routes) +
            "<h2>Receiver states</h2>" +
            listing(states),
        ),
      );
    if (path === "/review/open") {
      const entry = examples.find(
          ([name]) => name === url.searchParams.get("scenario"),
        ),
        locale = url.searchParams.get("locale");
      if (!entry || !["en", "zh"].includes(locale))
        return respond(res, 404, header, "Unknown example");
      const dest = new URL(entry[1], local);
      dest.searchParams.set("review", entry[0]);
      return respond(
        res,
        200,
        {
          ...documentHeader,
          "set-cookie":
            "waho_review_fixture=" +
            entry[0] +
            "; Path=/api/; HttpOnly; SameSite=Strict",
        },
        shell(
          "<p>Opening " +
            entry[0] +
            "…</p><script>(" +
            seedBrowser.toString() +
            ")(" +
            safeJson(seedData(locale, entry[0])) +
            ");location.replace(" +
            safeJson(dest.pathname + dest.search + dest.hash) +
            ");</script>",
        ),
      );
    }
    if (
      !pages.has(path) &&
      !path.startsWith("/_next/static/") &&
      !/^\/(?:[\w.-]+\/)*[\w.-]+\.(?:png|svg|jpg|webp|ico|woff2?)$/i.test(path)
    )
      return respond(res, 404, header, "Unknown preview path");
    if (path.startsWith("/_next/") && !path.startsWith("/_next/static/"))
      return respond(res, 404, header, "Unknown asset");
    const target = new URL(origin);
    target.pathname = path;
    target.search = url.search;
    target.searchParams.delete("review");
    const headers = {};
    for (const key of [
      "accept",
      "rsc",
      "next-router-prefetch",
      "next-router-state-tree",
      "next-url",
    ])
      if (req.headers[key]) headers[key] = req.headers[key];
    const upstream = await fetch(target, {
      method: req.method,
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(45000),
    });
    const type =
      upstream.headers.get("content-type") ?? "application/octet-stream";
    return respond(
      res,
      upstream.status,
      {
        ...header,
        "content-type": type,
        ...(type.includes("text/html")
          ? { "content-security-policy": csp }
          : {}),
      },
      Buffer.from(await upstream.arrayBuffer()),
    );
  } catch (error) {
    if (!res.headersSent)
      respond(res, 502, header, "Preview unavailable: " + error.message);
    else res.end();
  }
});
if (
  !Number.isInteger(port) ||
  port < 1024 ||
  port > 65535 ||
  new URL(origin).port === String(port)
)
  throw Error("Use separate local ports above 1023");
server.listen(port, "127.0.0.1", () =>
  console.log("Open http://localhost:" + port + "/review"),
);
