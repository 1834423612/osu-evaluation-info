import { request } from "node:http";
import test from "node:test";
import assert from "node:assert/strict";
import { createPreview } from "../../scripts/dev-db/preview.mjs";

test("remote dev preview keeps a private host and rejects external and mismatched authorities", async () => {
  const preview = await createPreview(async () => Response.json({ ok: true }), {
    privateNetwork: true,
  });
  preview.attach(3000);
  const status = (name, origin) =>
    new Promise((resolve, reject) => {
      const req = request(
        preview.origin + "/api/debug/source",
        {
          headers: {
            host: name + ":" + preview.port,
            ...(origin ? { origin } : {}),
          },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        },
      );
      req.on("error", reject);
      req.end();
    });
  try {
    assert.equal(await status("100.106.78.98"), 200);
    assert.equal(await status("192.168.1.45"), 200);
    assert.equal(await status("www.example.org"), 403);
    assert.equal(await status("100.106.78.98", "https://evil.invalid"), 403);
  } finally {
    preview.close();
  }
});
test("closing the preview tab cancels the pending upstream read and leaves the server usable", async () => {
  const started = Promise.withResolvers(),
    stopped = Promise.withResolvers();
  const preview = await createPreview(async (url, { signal }) => {
    if (!url.endsWith("/api/popular")) return Response.json({ ok: true });
    started.resolve();
    return new Promise((resolve, reject) =>
      signal.addEventListener(
        "abort",
        () => {
          stopped.resolve(true);
          reject(signal.reason);
        },
        { once: true },
      ),
    );
  });
  try {
    const controller = new AbortController();
    const read = fetch(preview.origin + "/api/popular", {
      signal: controller.signal,
    }).catch(() => null);
    await started.promise;
    controller.abort();
    await read;
    assert.equal(
      await Promise.race([
        stopped.promise,
        new Promise((r) => setTimeout(() => r(false), 800)),
      ]),
      true,
    );
    assert.equal((await fetch(preview.origin + "/api/catalog")).status, 200);
  } finally {
    preview.close();
  }
});
test("production preview sends only public reads and drops cookies, auth and redirect targets", async () => {
  const captured = [];
  const preview = await createPreview(async (url, options) => {
    captured.push({ url, options });
    return Response.json(
      { ok: true },
      { headers: { "set-cookie": "private=1" } },
    );
  });
  try {
    const url = preview.origin;
    preview.attach(1);
    for (const path of [
      "/share/fake",
      "/l/test",
      "/admin/users",
      "/account",
      "/saved",
      "/transfer/test",
    ]) {
      assert.equal((await fetch(url + path)).status, 403);
    }
    const get = await fetch(url + "/api/catalog/search?term=1268", {
      headers: { cookie: "waho=local", authorization: "Bearer local" },
    });
    assert.equal(get.status, 200);
    assert.equal(get.headers.get("set-cookie"), null);
    assert.deepEqual(await get.json(), { ok: true });
    for (const path of [
      "/api/admin/users",
      "/api/debug/sandbox",
      "/api/auth/get-session",
      "/api/account/development/remote",
      "/api/telemetry",
      "/api/feedback",
      "/api/catalog",
      "/api/sync",
      "/api/lists",
      "/api/community",
      "/api/catalog/availability",
    ]) {
      const response = await fetch(url + path, { method: "POST", body: "{}" });
      assert.ok(!response.ok, path);
    }
    for (const path of [
      "/api/admin/users",
      "/api/debug/sandbox",
      "/api/auth/get-session",
      "/api/sync",
      "/api/catalog/search?token=secret",
      "//invalid.local/api/catalog",
    ])
      assert.ok(!(await fetch(url + path)).ok, path);
    assert.equal(captured.length, 1);
    const sent = captured[0];
    assert.equal(
      sent.url,
      "https://osu-course.kjch.net/api/catalog/search?term=1268",
    );
    assert.equal(sent.options.redirect, "error");
    assert.equal(new Headers(sent.options.headers).has("cookie"), false);
    assert.equal(new Headers(sent.options.headers).has("authorization"), false);
  } finally {
    preview.close();
  }
});
