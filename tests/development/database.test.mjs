import assert from "node:assert/strict";
import test from "node:test";
import {
  sandboxEnvironment,
  validateSandbox,
} from "../../scripts/dev-db/environment.mjs";

const credentials = {
  port: 51780,
  password: "a".repeat(64),
  secret: "b".repeat(64),
  name: "waho_0a3b09c11866",
};
test("dev overrides every database and secret before Next loads .env.local", () => {
  const remote = "postgres://example.invalid/live";
  const env = sandboxEnvironment(credentials, {
    NODE_ENV: "development",
    DATABASE_URL: remote,
    AUTH_DATABASE_URL: remote,
    PLANNING_DATABASE_URL: remote,
    AUTH_SCHEMA: "osu_identity",
    SMTP_HOST: "mail.invalid",
    NEXT_PUBLIC_UMAMI_WEBSITE_ID: "production",
    KJCH_AI_SERVICES_API_URL: "https://example.invalid",
    PGOPTIONS: "-c search_path=public",
  });
  assert.equal(new URL(env.DATABASE_URL).hostname, "127.0.0.1");
  for (const name of ["AUTH_DATABASE_URL", "PLANNING_DATABASE_URL"])
    assert.equal(env[name], env.DATABASE_URL);
  for (const name of [
    "SMTP_HOST",
    "NEXT_PUBLIC_UMAMI_WEBSITE_ID",
    "KJCH_AI_SERVICES_API_URL",
    "PGOPTIONS",
  ])
    assert.equal(env[name], "");
  assert.equal(env.AUTH_SCHEMA, "osu_identity_dev");
  assert.equal(env.NODE_ENV, "development");
  assert.doesNotThrow(() => validateSandbox(env));
  for (const overrides of [
    { DATABASE_URL: remote },
    { NODE_ENV: "production" },
    { AUTH_SCHEMA: "osu_identity" },
    { SMTP_HOST: "example.invalid" },
    { PGOPTIONS: "-c search_path=osu_identity" },
    { KJCH_AI_SERVICES_API_URL: "https://example.invalid" },
    { DATABASE_URL: env.DATABASE_URL + "?host=remote" },
    { USER_DATA_SCHEMA: "osu_identity" },
    { PLANNING_DATABASE_URL: remote },
    { DATABASE_URL: env.DATABASE_URL.replace("127.0.0.1", "localhost") },
  ]) {
    assert.throws(() => validateSandbox({ ...env, ...overrides }));
  }
  assert.throws(() =>
    sandboxEnvironment(credentials, { NODE_ENV: "production" }),
  );
});

test("only a validated local sandbox gets a dedicated read session budget", async () => {
  const { authEndpointLimits } = await import("../../src/lib/auth/config.ts");
  const isolated = sandboxEnvironment(credentials);
  const expected = authEndpointLimits({ NODE_ENV: "production" });
  assert.equal(expected["/get-session"], undefined);
  for (const overrides of [
    { NODE_ENV: "production" },
    { NEXT_PUBLIC_WAHO_SANDBOX: "0" },
    { DATABASE_URL: "postgres://example.invalid/live" },
    { AUTH_SCHEMA: "osu_identity" },
  ])
    assert.deepEqual(
      authEndpointLimits({ ...isolated, ...overrides }),
      expected,
    );
  const { ["/get-session"]: reads, ...others } = authEndpointLimits(isolated);
  assert.deepEqual(reads, { window: 60, max: 1200 });
  assert.deepEqual(others, expected);
});
import { sampleLogin } from "../../scripts/dev-db/login.mjs";
import { authOrigins } from "../../src/lib/auth/config.ts";
test("sample sessions work over private direct and WSL-forwarded connections, only for the actual origin", async (t) => {
  const env = sandboxEnvironment(credentials, { PORT: "3219" });
  const old = { ...process.env };
  Object.assign(process.env, env);
  t.after(() => {
    for (const k of Object.keys(env)) if (!(k in old)) delete process.env[k];
    Object.assign(process.env, old);
  });
  const signIn = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "http://127.0.0.1:3219/api/auth/sign-in/email");
    assert.equal(options.headers.origin, "http://127.0.0.1:3219");
    return new Response(null, {
      headers: { "set-cookie": "waho.session=sample; HttpOnly; Path=/" },
    });
  });
  const outgoing = new Headers();
  async function status(name, peer, headers = {}, method = "POST") {
    const host = name + ":3219";
    const res = {
      setHeader(key, value) {
        outgoing.set(key, String(value));
      },
      end() {},
    };
    await sampleLogin(
      {
        method,
        headers: {
          host,
          origin: "http://" + host,
          "content-type": "application/json",
          "x-waho-sample": "alex",
          ...headers,
        },
        socket: { remoteAddress: peer, localPort: 3219 },
      },
      res,
    );
    return res.statusCode;
  }
  for (const [host, peer] of [
    ["100.106.78.98", "::ffff:100.64.0.45"],
    ["100.106.78.98", "127.0.0.1"],
    ["100.106.78.98", "172.24.112.1"],
    ["192.168.2.22", "192.168.2.11"],
    ["10.0.0.1", "10.0.0.2"],
    ["[fd7a:115c:a1e0::5]", "fd7a:115c:a1e0::7"],
    ["localhost", "::1"],
  ]) {
    assert.equal(await status(host, peer), 200, host);
    const origin = "http://" + host + ":3219";
    const request = new Request("http://0.0.0.0:3219/api/sync", {
      headers: { host: host + ":3219", origin },
    });
    assert.ok(authOrigins(env, request).includes(origin), host);
  }
  // Only communicate a bounded cooldown. Never install cookies from a failed sign-in.
  for (const [delay, expected] of [
    ["17", "17"],
    ["bogus", "60"],
    ["-30", "60"],
    ["3000", "60"],
  ]) {
    outgoing.delete("set-cookie");
    outgoing.delete("retry-after");
    signIn.mock.mockImplementationOnce(
      async () =>
        new Response(null, {
          status: 429,
          headers: { "x-retry-after": delay, "set-cookie": "unexpected=value" },
        }),
    );
    assert.equal(await status("localhost", "127.0.0.1"), 429);
    assert.equal(outgoing.get("retry-after"), expected);
    assert.equal(outgoing.has("set-cookie"), false);
  }
  const accepted = signIn.mock.callCount();
  for (const args of [
    ["100.106.78.98", "203.0.113.5", { "x-forwarded-for": "127.0.0.1" }],
    ["localhost", "192.168.0.2"],
    ["192.168.2.22", "127.0.0.1", { origin: "http://192.168.2.21:3219" }],
    ["192.168.2.22", "127.0.0.1", { "sec-fetch-site": "cross-site" }],
    ["100.106.78.98", "127.0.0.1", { origin: "http://100.106.78.98:3000" }],
    [
      "100.106.78.98",
      "127.0.0.1",
      { host: "100.106.78.98:3220", origin: "http://100.106.78.98:3220" },
    ],
    ["100.106.78.98", "127.0.0.1", {}, "GET"],
    ["100.128.0.1", "127.0.0.1"],
    ["172.32.1.1", "10.0.0.1"],
    ["100.66.2.3.evil.example", "127.0.0.1"],
    ["203.0.113.5", "127.0.0.1"],
  ])
    assert.equal(await status(...args), 403, args[0]);
  process.env.NODE_ENV = "production";
  assert.notEqual(await status("100.106.78.98", "127.0.0.1"), 200);
  assert.equal(signIn.mock.callCount(), accepted);
});
