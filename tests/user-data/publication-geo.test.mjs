import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBrowserGeo } from "../../src/lib/user-data/geo-payload.ts";
const v4 = "https://ipv4.geojs.io/v1/ip/geo.json";
const v6 = "https://ipv6.geojs.io/v1/ip/geo.json";
const fallback = "https://api.ipapi.is/";
const address = "8.8.8.8",
  other = "2606:4700:4700::1111";
const details = {
  country: "Sample",
  country_code: "US",
  country_code3: "USA",
  continent_code: "NA",
  city: "Example",
  region: "State",
  latitude: "0.0",
  longitude: "-83.0",
  accuracy: 12,
  timezone: "America/New_York",
  asn: 15169,
  organization_name: "Provider",
  organization: "AS15169 Provider",
  area_code: "0",
};
const now = Date.parse("2026-12-13T17:00:00.000Z");
const payload = {
  collectedAt: new Date(now).toISOString(),
  ipv4: { address, provider: "geojs", geo: details },
  ipv6: null,
};

test("shared validator rejects malformed data, unknown fields, wrong families, stale and oversized reports", () => {
  assert.deepEqual(parseBrowserGeo(payload, now), payload);
  const obs = payload.ipv4;
  const invalid = (updates) =>
    assert.equal(parseBrowserGeo({ ...payload, ...updates }, now), null);
  for (const elapsed of [-300001, 60001])
    invalid({ collectedAt: new Date(now + elapsed).toISOString() });
  for (const x of [
    { ipv4: null },
    { ipv6: obs },
    { token: "private" },
    { collectedAt: "today" },
    { ipv4: { ...obs, provider: "other" } },
    { ipv4: { ...obs, accountId: "unknown" } },
  ])
    invalid(x);
  for (const ip of [
    other,
    "::ffff:8.8.8.8",
    "127.0.0.1",
    "169.254.4.5",
    "192.168.1.3",
    "198.18.1.2",
    "0.0.0.0",
    "100.64.0.1",
    "224.1.2.3",
    "8.8.8.8:80",
    "8.8.8.8,1.1.1.1",
  ])
    invalid({ ipv4: { ...obs, address: ip } });
  for (const ip of [
    address,
    "::",
    "::1",
    "fd00::1",
    "fe80::1%eth0",
    "::ffff:808:808",
    "2002::1",
    "2001:db8::1",
    "2001::1",
    "3fff::1",
    other + "%zone",
  ])
    invalid({ ipv6: { ...obs, address: ip } });
  for (const patch of [
    { latitude: "90.1" },
    { longitude: "nan" },
    { accuracy: -1 },
    { asn: 2 ** 32 },
    { country_code: "usa" },
    { organization: "a\nb" },
    { city: "\u202eexample" },
    { abuse: "do not store" },
  ])
    invalid({ ipv4: { ...obs, geo: { ...details, ...patch } } });
  const ipapi = {
    ...obs,
    provider: "ipapi",
    geo: {
      location: { country: "US", latitude: 5, longitude: 12 },
      asn: { asn: 10, abuse: "hidden" },
    },
  };
  invalid({ ipv4: ipapi });
  invalid({ ipv4: { ...obs, geo: { ...details, city: "界".repeat(2400) } } });
  assert.equal(parseBrowserGeo(null), null);
});

async function browser(t, respond) {
  const calls = [];
  const original = globalThis.window;
  const flags = ["NEXT_PUBLIC_PUBLICATION_GEO", "NEXT_PUBLIC_WAHO_SANDBOX"];
  const previous = flags.map((name) => process.env[name]);
  t.after(() => {
    if (original === undefined) delete globalThis.window;
    else globalThis.window = original;
    flags.forEach((name, i) => {
      if (previous[i] === undefined) delete process.env[name];
      else process.env[name] = previous[i];
    });
  });
  process.env.NEXT_PUBLIC_PUBLICATION_GEO = "1";
  process.env.NEXT_PUBLIC_WAHO_SANDBOX = "";
  globalThis.window = {};
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    calls.push({ url, opts });
    return respond(url, opts);
  });
  const { browserGeo } = await import(
    "../../src/lib/user-data/publication-geo.ts?fixture=" +
      encodeURIComponent(t.name)
  );
  return { calls, browserGeo };
}

test("server, disabled and sandbox builds never call a provider", async (t) => {
  const { calls, browserGeo } = await browser(t, () =>
    Response.json({ ip: address, ...details }),
  );
  delete globalThis.window;
  assert.equal(await browserGeo(), null);
  globalThis.window = {};
  process.env.NEXT_PUBLIC_PUBLICATION_GEO = "0";
  assert.equal(await browserGeo(), null);
  process.env.NEXT_PUBLIC_PUBLICATION_GEO = "1";
  process.env.NEXT_PUBLIC_WAHO_SANDBOX = "1";
  assert.equal(await browserGeo(), null);
  assert.equal(calls.length, 0);
});

test("self lookup sends no parameters or credentials, prefers IPv4 and coalesces concurrent calls", async (t) => {
  const { calls, browserGeo } = await browser(t, (url) =>
    Response.json({
      ip: url === v4 ? address : other,
      ...details,
      abuse: { email: "private" },
      hostname: "private",
    }),
  );
  const [a, b] = await Promise.all([browserGeo(), browserGeo()]);
  assert.deepEqual(a, b);
  assert.deepEqual(a.ipv4, payload.ipv4);
  assert.equal(a.ipv6.address, other);
  assert.deepEqual(parseBrowserGeo(a), a);
  assert.deepEqual(await browserGeo(), a);
  assert.deepEqual(
    calls.map((c) => c.url),
    [v4, v6],
  );
  for (const { opts } of calls) {
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.referrerPolicy, "no-referrer");
    assert.equal(opts.redirect, "error");
    assert.equal(opts.cache, "no-store");
    assert.equal(opts.headers, undefined);
    assert.equal(opts.body, undefined);
  }
});

test("keyless fallback supplies the available family and never mixes different addresses", async (t) => {
  const shape = {
    city: "City",
    lat: 0,
    lon: -180,
    company: "Example",
    asn: "AS1000 Example",
    region: "Area",
    country: "Country",
    timezone: "UTC",
  };
  const { browserGeo, calls } = await browser(t, (url) =>
    url === fallback
      ? Response.json({
          ip: address,
          ...shape,
          docs: "private",
          hostname: "private",
        })
      : url === v6
        ? Response.json({ ip: other, ...details })
        : new Response("unavailable", { status: 503 }),
  );
  const data = await browserGeo();
  assert.deepEqual(data.ipv4, { provider: "ipapi", address, geo: shape });
  assert.equal(data.ipv6.provider, "geojs");
  assert.deepEqual(
    calls.map((x) => x.url),
    [v4, v6, fallback],
  );
});

test("retain documented location, ASN, company and precision fields while excluding contacts", async (t) => {
  const location = {
    country_code: "US",
    continent: "NA",
    country: "Sample",
    state: "Example",
    city: "City",
    latitude: 10,
    longitude: -12,
    timezone: "UTC",
    accuracy: "HIGH",
    zip: "00000",
    local_time: "2026-08-01T14:32:13-04:00",
    local_time_unix: 1785609133,
    is_dst: true,
    utcoffset: "-04:00",
    calling_code: "1",
    currency_code: "USD",
    is_eu_member: false,
  };
  const asn = {
    asn: 1234,
    country: "us",
    org: "Example",
    type: "hosting",
    rir: "ARIN",
    route: "8.8.8.0/24",
    active: true,
  };
  const company = {
    name: "Sample",
    netname: "network",
    domain: "example.invalid",
    type: "business",
  };
  const { browserGeo } = await browser(t, (url) =>
    url === fallback
      ? Response.json({
          ip: address,
          location,
          company: { ...company, abuser_score: "private" },
          asn: { ...asn, abuse: "private" },
          rir: "ARIN",
          abuse: { address: "private" },
          is_vpn: true,
        })
      : Response.json({ ip: address, country: "Unknown" }),
  );
  const data = await browserGeo();
  assert.deepEqual(data.ipv4.geo, { location, asn, company, rir: "ARIN" });
  assert.equal(data.ipv6, null);
  assert.doesNotMatch(JSON.stringify(data), /private/);
});

test("timeouts, redirects, oversized streams and non-JSON responses never escape or persist", async (t) => {
  const { calls, browserGeo } = await browser(t, (url, opts) => {
    if (url === v4)
      return new Promise((_, reject) =>
        opts.signal.addEventListener("abort", () => reject(Error("timeout"))),
      );
    if (url === v6)
      return new Response("x".repeat(32000), {
        headers: { "content-type": "application/json" },
      });
    return Response.redirect("https://example.invalid/");
  });
  assert.equal(await browserGeo(), null);
  assert.equal(await browserGeo(), null);
  assert.equal(calls.length, 3);
  assert.ok(calls[0].opts.signal.aborted);
});

test("each observation fits separately but the combined UTF-8 report must also fit", () => {
  const text = "界".repeat(230);
  const geo = {
    country: text,
    city: text,
    region: text,
    organization_name: text,
    organization: text,
  };
  const ipv4 = { ...payload.ipv4, geo },
    ipv6 = { ...ipv4, address: other };
  assert.ok(parseBrowserGeo({ ...payload, ipv4 }, now));
  assert.ok(parseBrowserGeo({ ...payload, ipv4: null, ipv6 }, now));
  assert.equal(parseBrowserGeo({ ...payload, ipv4, ipv6 }, now), null);
});

test("keep IPv6 on an IPv6-only connection even if the backup is unavailable", async (t) => {
  const { browserGeo, calls } = await browser(t, (url) =>
    url === fallback
      ? new Response(null, { status: 429 })
      : Response.json({ ip: other, ...details }),
  );
  const result = await browserGeo();
  assert.equal(result.ipv4, null);
  assert.equal(result.ipv6.address, other);
  assert.deepEqual(
    calls.map((c) => c.url),
    [v4, v6, fallback],
  );
});

test("failed MIME checks back off 30 seconds and successful observations expire after two minutes", async (t) => {
  let clock = Date.now(),
    ok = false;
  t.mock.method(Date, "now", () => clock);
  const { browserGeo, calls } = await browser(t, (url) => {
    if (!ok)
      return new Response(JSON.stringify({ ip: address, ...details }), {
        headers: { "content-type": "text/plain" },
      });
    if (url === v4) return Response.json({ ip: address, ...details });
    throw Error("unavailable");
  });
  assert.equal(await browserGeo(), null);
  assert.equal(calls.length, 3);
  ok = true;
  clock += 29000;
  assert.equal(await browserGeo(), null);
  assert.equal(calls.length, 3);
  clock += 1001;
  assert.equal((await browserGeo()).ipv4.address, address);
  assert.equal(calls.length, 5);
  clock += 119000;
  assert.equal((await browserGeo()).ipv4.address, address);
  assert.equal(calls.length, 5);
  clock += 1001;
  assert.equal((await browserGeo()).ipv4.address, address);
  assert.equal(calls.length, 7);
});

test("a complete IPv4 result needs no backup even when IPv6 lacks location", async (t) => {
  const { calls, browserGeo } = await browser(t, (url) =>
    Response.json(url === v4 ? { ip: address, ...details } : { ip: other }),
  );
  const data = await browserGeo();
  assert.equal(data.ipv4.address, address);
  assert.equal(data.ipv6.address, other);
  assert.deepEqual(
    calls.map((c) => c.url),
    [v4, v6],
  );
});

for (const [name, header, seconds] of [
  ["seconds", "600", 600],
  ["HTTP date", new Date(now + 900000).toUTCString(), 900],
  ["unexposed header", null, 7 * 3600],
  ["invalid header", "unknown", 7 * 3600],
]) {
  test(
    "ipapi 429 across tabs with " + name + " stores only a deadline",
    async (t) => {
      t.mock.timers.enable({ apis: ["Date"], now });
      const { calls, browserGeo } = await browser(t, (url) =>
        url === fallback
          ? new Response(null, {
              status: 429,
              headers: header ? { "Retry-After": header } : {},
            })
          : Response.json({ ip: other, ...details }),
      );
      const store = new Map();
      window.localStorage = {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, value),
        removeItem: (key) => store.delete(key),
      };
      const count = () => calls.filter((c) => c.url === fallback).length;
      assert.equal((await browserGeo()).ipv6.address, other);
      assert.equal(count(), 1);
      assert.deepEqual([...store.values()], [String(now + seconds * 1000)]);
      const second = await import(
        "../../src/lib/user-data/publication-geo.ts?tab=" + seconds + name
      );
      t.mock.timers.tick(seconds * 1000 - 120000);
      assert.equal((await second.browserGeo()).ipv6.address, other);
      assert.equal(count(), 1);
      t.mock.timers.tick(120000);
      await second.browserGeo();
      assert.equal(count(), 2);
    },
  );
}

test("blocked local storage keeps 429 cooldown in memory without suppressing GeoJS", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now });
  const { browserGeo, calls } = await browser(
    t,
    (url) =>
      new Response(null, {
        status: url === fallback ? 429 : 503,
        headers: { "Retry-After": "180" },
      }),
  );
  Object.defineProperty(window, "localStorage", {
    get() {
      throw Error("blocked");
    },
  });
  assert.equal(await browserGeo(), null);
  t.mock.timers.tick(31000);
  assert.equal(await browserGeo(), null);
  assert.deepEqual(
    calls.map((c) => c.url),
    [v4, v6, fallback, v4, v6],
  );
  t.mock.timers.tick(150000);
  await browserGeo();
  assert.equal(calls.filter((c) => c.url === fallback).length, 2);
});
