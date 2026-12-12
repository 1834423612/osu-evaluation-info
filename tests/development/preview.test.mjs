import test from "node:test";
import assert from "node:assert/strict";
import { createPreview } from "../../scripts/dev-db/preview.mjs";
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
