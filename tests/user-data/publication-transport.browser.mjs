// Run the actual client modules in Chromium. All routes including module imports
// and both third parties are intercepted. No app, credentials or IP service needed.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { gunzipSync } from "node:zlib";
import { parseBrowserGeo } from "../../src/lib/user-data/geo-payload.ts";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const app = "https://publish.invalid";
const allowed = new Set(["ipv4.geojs.io", "ipv6.geojs.io", "api.ipapi.is"]);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const scenario of ["dual", "fallback", "blocked", "off", "sandbox"]) {
    const ctx = await browser.newContext({ serviceWorkers: "block" });
    const external = [],
      submitted = [],
      unexpected = [];
    const page = await ctx.newPage();
    const env = {
      NEXT_PUBLIC_PUBLICATION_GEO: scenario === "off" ? "0" : "1",
      NEXT_PUBLIC_WAHO_SANDBOX: scenario === "sandbox" ? "1" : "0",
    };
    await ctx.addCookies(
      [...allowed].map((domain) => ({
        domain,
        path: "/",
        name: "thirdparty",
        value: "ignored",
        sameSite: "None",
        secure: true,
      })),
    );
    await ctx.route("**/*", async (route) => {
      const r = route.request(),
        target = new URL(r.url()),
        headers = await r.allHeaders();
      if (target.origin === app) {
        if (target.pathname === "/private") {
          return route.fulfill({
            contentType: "text/html",
            body:
              '<!doctype html><script type="importmap">{"imports":{"zod":"/zod/index.js"}}</script><script>window.process={env:' +
              JSON.stringify(env) +
              "}</script>",
          });
        }
        if (
          /^\/(?:publication-geo|publication-fetch|geo-payload)\.ts$/.test(
            target.pathname,
          )
        ) {
          const path = "src/lib/user-data" + target.pathname;
          return route.fulfill({
            contentType: "text/javascript",
            body: stripTypeScriptTypes(await readFile(path, "utf8")),
          });
        }
        if (target.pathname === "/saved/scope.ts") {
          return route.fulfill({
            contentType: "text/javascript",
            body: stripTypeScriptTypes(
              await readFile("src/lib/saved/scope.ts", "utf8"),
            ),
          });
        }
        if (/^\/zod\/[a-zA-Z0-9/_-]+\.js$/.test(target.pathname))
          return route.fulfill({
            contentType: "text/javascript",
            body: await readFile("node_modules" + target.pathname),
          });
        if (target.pathname === "/api/community") {
          submitted.push({ headers, body: r.postData(), method: r.method() });
          return route.fulfill({ json: { ok: true } });
        }
      } else if (allowed.has(target.hostname)) {
        external.push({ url: r.url(), headers, method: r.method() });
        if (
          scenario === "blocked" ||
          (scenario === "fallback" && target.hostname !== "api.ipapi.is")
        )
          return route.abort("failed");
        const json =
          target.hostname === "api.ipapi.is"
            ? {
                ip: "9.9.9.9",
                country: "US",
                city: "Example",
                lat: 38,
                lon: -83,
              }
            : {
                ip: target.hostname.startsWith("ipv4")
                  ? "8.8.4.4"
                  : "2606:4700:4700::1111",
                country: "United States",
                city: "测试城市",
                country_code: "US",
                timezone: "America/New_York",
                asn: 64512,
                latitude: "40.1",
                longitude: "-83.1",
                accuracy: 100,
                organization: "Example",
                organization_name: "Example Company",
                contact: "not-kept",
              };
        return route.fulfill({
          json,
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      }
      unexpected.push(r.url());
      return route.abort();
    });
    await page.goto(app + "/private?draft=client-only");
    await page.evaluate(async () => {
      const { publicationFetch: send } = await import("/publication-fetch.ts");
      await send("/api/community", { method: "GET" });
      const submit = () =>
        send("/api/community", {
          method: "POST",
          headers: {
            "X-Waho-Account": "local-test",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: "comment",
            text: "never included in geo",
          }),
        });
      await Promise.all([submit(), submit()]);
      await submit();
    });
    assert.deepEqual(unexpected, []);
    assert.equal(
      external.length,
      { dual: 2, fallback: 3, blocked: 3, off: 0, sandbox: 0 }[scenario],
    );
    for (const { url, headers, method } of external) {
      assert.ok(
        [
          "https://ipv4.geojs.io/v1/ip/geo.json",
          "https://ipv6.geojs.io/v1/ip/geo.json",
          "https://api.ipapi.is/",
        ].includes(url),
      );
      assert.equal(method, "GET");
      for (const name of [
        "cookie",
        "authorization",
        "referer",
        "x-waho-geo",
        "x-waho-account",
        "x-waho-publication-scope",
      ])
        assert.equal(headers[name], undefined);
      assert.equal(headers.origin, app);
    }
    assert.equal(submitted.length, 4);
    assert.equal(submitted[0].headers["x-waho-geo"], undefined);
    for (const { headers, body } of submitted.slice(1)) {
      assert.equal(headers["x-waho-account"], "local-test");
      assert.equal(headers["x-waho-publication-scope"], "u:local-test");
      assert.equal(JSON.parse(body).text, "never included in geo");
      const header = headers["x-waho-geo"];
      if (!["dual", "fallback"].includes(scenario)) {
        assert.equal(header, undefined);
        continue;
      }
      const [encoding, encoded] = header.split("."),
        data = Buffer.from(encoded, "base64");
      if (scenario === "dual") assert.equal(encoding, "gz");
      const raw = JSON.parse(
        (encoding === "gz" ? gunzipSync(data) : data).toString(),
      );
      assert.doesNotMatch(JSON.stringify(raw), /not-kept/);
      const valid = parseBrowserGeo(raw);
      assert.equal(
        valid?.ipv4?.address,
        scenario === "dual" ? "8.8.4.4" : "9.9.9.9",
      );
      if (scenario === "dual")
        assert.equal(valid?.ipv6?.address, "2606:4700:4700::1111");
      else assert.equal(valid.ipv6, null);
    }
    console.log(scenario, "passed", external.length, "mocked browser lookups");
    await ctx.close();
  }
} finally {
  await browser.close();
}
