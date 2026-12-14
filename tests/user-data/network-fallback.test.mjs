import { test } from "node:test";
import assert from "node:assert/strict";
import {
  lookupPublicNetwork,
  publicNetworkSchema,
} from "../../src/lib/telemetry/network.ts";
function asBrowser(t) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    value: {},
    configurable: true,
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "window", original);
    else delete globalThis.window;
  });
}
test("public network fallback rejects invalid responses and never sends credentials or retains precise coordinates", async (t) => {
  asBrowser(t);
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push([url, options]);
    return Response.json(
      calls.length === 1
        ? { ip: "not an IP", latitude: 12 }
        : {
            ip: "203.0.113.8",
            country_name: "Test",
            city: "City",
            latitude: 12,
            longitude: 34,
          },
    );
  };
  const result = await lookupPublicNetwork(fetcher);
  assert.equal(calls.length, 2);
  assert.equal(result.source, "ipapi");
  assert.equal(result.ip, "203.0.113.8");
  assert.equal(result.latitude, undefined);
  assert.ok(
    calls.every(
      ([, o]) =>
        o.credentials === "omit" &&
        o.referrerPolicy === "no-referrer" &&
        o.redirect === "error",
    ),
  );
  assert.equal(
    publicNetworkSchema.safeParse({ ...result, latitude: 12 }).success,
    false,
  );
});
test("network fallback remains bounded and supports the IP-only final provider", async (t) => {
  asBrowser(t);
  const calls = [];
  const result = await lookupPublicNetwork(async (url) => {
    calls.push(url);
    if (calls.length < 3) throw Error("unavailable");
    return Response.json({ ip: "2001:db8::1" });
  });
  assert.equal(result.source, "ipify");
  assert.equal(calls.length, 3);
  assert.equal(
    await lookupPublicNetwork(
      async () => new Response("unavailable", { status: 503 }),
    ),
    null,
  );
  const c = new AbortController();
  c.abort();
  assert.equal(
    await lookupPublicNetwork(() => {
      throw Error("must not fetch");
    }, c.signal),
    null,
  );
});

test("server and sandbox never request IP information for a visitor or a signed-in device", async (t) => {
  const { readAccountDevices } = await import("../../src/lib/auth/devices.ts");
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw Error("must not fetch");
  };
  const old = process.env.NEXT_PUBLIC_WAHO_SANDBOX;
  try {
    const devices = await readAccountDevices("account", {
      query: async () => ({
        rows: [
          { ip: "8.8.8.8" },
          { ip: "2606:4700:4700::1111" },
          { ip: "203.0.113.1", location: { city: "saved" } },
        ],
      }),
    });
    assert.equal(devices[0].location, null);
    assert.equal(devices[1].location, null);
    assert.equal(devices[2].location.city, "saved");
    assert.equal(await lookupPublicNetwork(), null);
    asBrowser(t);
    process.env.NEXT_PUBLIC_WAHO_SANDBOX = "1";
    assert.equal(await lookupPublicNetwork(globalThis.fetch), null);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = original;
    if (old === undefined) delete process.env.NEXT_PUBLIC_WAHO_SANDBOX;
    else process.env.NEXT_PUBLIC_WAHO_SANDBOX = old;
  }
});
test("browser place hints cannot be attributed to a different network address", async () => {
  const { browserPlace } = await import("../../src/lib/user-data/location.ts");
  const reported = {
    ip: "8.8.4.4",
    country: "US",
    city: "Example",
    source: "geojs",
  };
  assert.equal(browserPlace("8.8.8.8", reported), null);
  assert.equal(browserPlace("8.8.8.8", undefined), null);
  assert.deepEqual(browserPlace("8.8.4.4", reported), {
    country: "US",
    city: "Example",
    region: "",
    source: "browser-reported:geojs",
  });
  assert.equal(browserPlace(null, reported)?.city, "Example");
});
