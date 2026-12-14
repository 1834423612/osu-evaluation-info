import { test } from "node:test";
import assert from "node:assert/strict";
import { createPublicationFetch } from "../../src/lib/user-data/publication-fetch.ts";
import { gunzipSync } from "node:zlib";
const body = (action) => ({ method: "POST", body: JSON.stringify({ action }) });
test("browser observations accompany explicit, same-origin publication requests only", async () => {
  const calls = [];
  let lookups = 0;
  const item = {
    collectedAt: new Date().toISOString(),
    ipv4: {
      address: "8.8.8.8",
      provider: "geojs",
      geo: { city: "佐治亚州", country: "United States" },
    },
    ipv6: null,
  };
  const send = createPublicationFetch(
    async (path, init) => {
      calls.push([path, init]);
      return new Response(null, { status: 204 });
    },
    async () => {
      lookups++;
      return item;
    },
  );
  for (const [url, init] of [
    ["/api/lists", {}],
    ["/api/planning/backup", { method: "PUT" }],
    [
      "/api/planning/backup",
      { method: "PUT", headers: { "X-Waho-Calendar-Check": "1" } },
    ],
    [
      "/api/planning/backup",
      { method: "GET", headers: { "X-Waho-Calendar-Update": "1" } },
    ],
    ["//other.invalid/api/lists", body("create")],
    ["https://other.invalid/api/community", body("create")],
    ["/api/lists", body("preview")],
    ["/api/account/institution", body("send")],
    ["/api/account/institution", body("verify")],
    ["/api/transfers/abc", body("status")],
    ["/api/shares/id/events", body("open")],
    ["/api/shares/read", body("open")],
    ["/api/user-data/session", body("init")],
  ]) {
    await send(url, init);
  }
  assert.equal(lookups, 0);
  const init = { ...body("create"), headers: { "X-Waho-Account": "user" } };
  for (const url of [
    "/api/community",
    "/api/lists",
    "/api/calendar/links",
    "/api/planning/shares",
    "/api/feedback",
    "/api/transfers/request",
    "/api/page-links",
    "/api/share-actions",
    "/api/diagnostics/report",
    "/api/admin/community",
    "/api/admin/rmp/batch",
  ]) {
    const out = await send(url, init);
    assert.equal(out.status, 204);
    const request = calls.at(-1)[1];
    const h = new Headers(request.headers);
    assert.equal(request.redirect, "error");
    assert.equal(request.body, init.body);
    assert.equal(h.get("X-Waho-Account"), "user");
    const [encoding, b64] = h.get("X-Waho-Geo").split(".");
    const data = Buffer.from(b64, "base64");
    assert.deepEqual(
      JSON.parse((encoding === "gz" ? gunzipSync(data) : data).toString()),
      item,
    );
  }
  assert.equal(lookups, 11);
  await send("/api/planning/backup", {
    method: "PUT",
    headers: { "X-Waho-Calendar-Update": "1" },
  });
  assert.ok(new Headers(calls.at(-1)[1].headers).has("X-Waho-Geo"));
  assert.equal(lookups, 12);
  assert.equal(new Headers(init.headers).has("X-Waho-Geo"), false);
});
test("provider failures do not suppress a publication, retry it, or revive a cancelled request", async () => {
  let writes = 0;
  const send = createPublicationFetch(
    async (_, init) => {
      writes++;
      assert.equal(new Headers(init.headers).has("X-Waho-Geo"), false);
      return new Response();
    },
    async () => {
      throw Error("blocked");
    },
  );
  await send("/api/community", body("vote"));
  assert.equal(writes, 1);
  await assert.rejects(
    send("/api/community", { ...body("vote"), signal: AbortSignal.abort() }),
  );
  const abort = new AbortController();
  const delayed = createPublicationFetch(
    async () => {
      writes++;
      return new Response();
    },
    async () => {
      abort.abort();
      return null;
    },
  );
  await assert.rejects(
    delayed("/api/community", { ...body("vote"), signal: abort.signal }),
  );
  assert.equal(writes, 1);
});

test(
  "cancel one write while another caller waits on the same browser lookup",
  { timeout: 2000 },
  async () => {
    const shared = Promise.withResolvers();
    const writes = [];
    const send = createPublicationFetch(
      async (path, init) => {
        writes.push([path, init]);
        return new Response();
      },
      () => shared.promise,
    );
    const controller = new AbortController();
    const cancelled = send("/api/page-links", {
      ...body("create"),
      signal: controller.signal,
    });
    const stays = send("/api/shares", body("create"));
    controller.abort();
    const result = await Promise.race([
      cancelled.catch((e) => e.name),
      new Promise((resolve) => setTimeout(() => resolve("TooLate"), 180)),
    ]);
    shared.resolve(null);
    await stays;
    assert.equal(result, "AbortError");
    assert.deepEqual(
      writes.map((w) => w[0]),
      ["/api/shares"],
    );
  },
);

test("publication binds the initiating session before lookup, including a guest, and stops locally on account changes", async () => {
  let account = "A",
    writes = 0;
  const shared = Promise.withResolvers();
  const send = createPublicationFetch(
    async (_, init) => {
      writes++;
      assert.equal(
        new Headers(init.headers).get("X-Waho-Publication-Scope"),
        account ? "u:" + account : "guest",
      );
      return new Response();
    },
    () => shared.promise,
    () => account,
  );
  const pending = send("/api/shares", body("create"));
  account = "B";
  shared.resolve(null);
  const res = await pending;
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: "account_changed" });
  assert.equal(writes, 0);
  await send("/api/planning/shares", body("create"));
  account = null;
  await send("/api/diagnostics/report", body("create"));
  assert.equal(writes, 2);
});
