import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { PGlite } from "@electric-sql/pglite";
import { domainSQL } from "../../src/lib/user-data/namespace.ts";
import {
  publicationRecorder,
  auditedWrite,
  readPublicationEvidence,
  readPublicationGeo,
} from "../../src/lib/user-data/publication.ts";

const ipv4 = {
  provider: "geojs",
  address: "8.8.4.4",
  geo: {
    city: "示例城市",
    country_code: "US",
    organization_name: "Example Organization",
    asn: 64512,
    latitude: "40.03",
    longitude: "-83.03",
    accuracy: 100,
  },
};
const ipv6 = {
  provider: "ipapi",
  address: "2606:4700:4700::1111",
  geo: {
    city: "Sample",
    country: "US",
    lat: 40.01,
    lon: -83.03,
    timezone: "America/New_York",
  },
};
const observation = () => ({
  collectedAt: new Date().toISOString(),
  ipv4,
  ipv6,
});
function wire(data, gzip = true) {
  const bytes = Buffer.from(JSON.stringify(data));
  return gzip
    ? "gz." + gzipSync(bytes).toString("base64")
    : "js." + bytes.toString("base64");
}
const env = {
  NODE_ENV: "production",
  PUBLICATION_AUDIT_SECRET: randomUUID(),
  USER_DATA_TRUSTED_PROXY_HEADER: "x-test-edge",
  NEXT_PUBLIC_PUBLICATION_GEO: "1",
};
function log(value, address = "2606:4700:4700:0:0:0:0:1111", options = env) {
  const headers = new Headers({
    "user-agent": "MockBrowser",
    "x-test-edge": address,
    "X-Waho-Geo": value,
  });
  return publicationRecorder(headers, { accountId: "server-account" }, options);
}
test("browser IPv4 and IPv6 are encrypted, grouped by day and authenticated separately from the proxy ingress", async (t) => {
  process.env.USER_DATA_SCHEMA = "test_storage";
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec("CREATE SCHEMA test_storage;CREATE TABLE marker(id text)");
  const run = (name) =>
    db.exec(
      domainSQL(
        readFileSync("db/migrations/20261213_" + name + ".sql", "utf8"),
      ),
    );
  await run("publication");
  await run("publication_geo");
  await run("publication_geo");
  const client = {
    query: (sql, params) => db.query(sql, params),
    release() {},
  };
  const pool = { connect: async () => client };
  const publish = (audit, action = "community.comment") =>
    auditedWrite(
      audit,
      action,
      randomUUID(),
      (tx) => tx.query("INSERT INTO marker VALUES ('w')"),
      pool,
    );
  const events = async () =>
    (
      await db.query(
        "SELECT * FROM test_storage.publication_event ORDER BY created_at, id",
      )
    ).rows;
  const groups = async () =>
    (await db.query("SELECT * FROM test_storage.publication_geo")).rows;
  const one = observation();
  await publish(log(wire(one)));
  await publish(
    log(
      wire(
        { ...one, collectedAt: new Date(Date.now() - 3000).toISOString() },
        false,
      ),
      "8.8.4.4",
    ),
    "list.create",
  );
  const rows = await events(),
    [bucket] = await groups();
  assert.equal((await groups()).length, 1);
  assert.deepEqual(rows[0].geo_digest, bucket.digest);
  assert.deepEqual(rows[1].geo_digest, bucket.digest);
  assert.doesNotMatch(
    JSON.stringify([rows, bucket]),
    /8\.8\.4\.4|2606:|示例城市|server-account|America\/New_York|MockBrowser/,
  );
  const details = readPublicationGeo(bucket, env);
  assert.deepEqual(details, { ipv4, ipv6 });
  const first = readPublicationEvidence(
    rows.find((r) => r.action === "community.comment"),
    env,
  );
  assert.equal(first.accountId, "server-account");
  assert.equal(first.address, "2606:4700:4700:0:0:0:0:1111");
  assert.equal(first.browser.primary, ipv4.address);
  assert.equal(first.browser.secondary, ipv6.address);
  assert.equal(first.browser.match, "ipv6");
  assert.equal(first.browser.collectedAt, one.collectedAt);
  assert.equal(
    readPublicationEvidence(
      rows.find((r) => r.action === "list.create"),
      env,
    ).browser.match,
    "ipv4",
  );
  assert.throws(() =>
    readPublicationEvidence({ ...rows[0], geo_digest: null }, env),
  );
  assert.throws(() =>
    readPublicationGeo({ ...bucket, digest: Buffer.alloc(32) }, env),
  );
  assert.throws(() =>
    readPublicationGeo({ ...bucket, created_at: new Date(0) }, env),
  );
  assert.throws(() =>
    readPublicationGeo({ ...bucket, evidence: Buffer.alloc(40) }, env),
  );
  assert.throws(() =>
    readPublicationGeo(bucket, {
      ...env,
      PUBLICATION_AUDIT_SECRET: randomUUID(),
    }),
  );
  await publish(
    log(wire({ ...one, ipv4: null }), "9.9.9.9"),
    "calendar.create",
  );
  const other = (await events()).find((r) => r.action === "calendar.create");
  const fallback = readPublicationEvidence(other, env);
  assert.equal(fallback.address, "9.9.9.9");
  assert.equal(fallback.browser.match, "different");
  assert.equal(fallback.browser.primary, ipv6.address);
  assert.equal(fallback.browser.secondary, null);
  assert.throws(() =>
    readPublicationEvidence({ ...other, geo_digest: rows[0].geo_digest }, env),
  );
  await assert.rejects(publish(log(wire(one), "")), /audit_ingress/);
  await db.exec(
    "ALTER TABLE test_storage.publication_event ADD CHECK(action <> 'list.delete')",
  );
  await assert.rejects(
    publish(log(wire({ ...one, ipv6: null })), "list.delete"),
  );
  assert.equal((await groups()).length, 2);
  assert.equal((await events()).length, 3);
  assert.equal((await db.query("SELECT * FROM marker")).rows.length, 3);
});

test("same location with a changing provider clock is reused without losing either timestamp", async () => {
  const received = [];
  const tx = {
    async query(sql, values) {
      received.push(
        sql.includes("publication_geo")
          ? {
              digest: values[0],
              created_at: values[1],
              key_id: values[2],
              evidence: values[3],
            }
          : {
              id: values[0],
              created_at: values[1],
              action: values[2],
              target_digest: values[3],
              key_id: values[4],
              evidence: values[5],
              geo_digest: values[6],
            },
      );
    },
  };
  for (const second of [2, 3]) {
    const location = {
      city: "Sample",
      local_time: "2026-01-01T00:00:0" + second + "Z",
      local_time_unix: 1767225600 + second,
    };
    await log(wire({ ...observation(), ipv6: { ...ipv6, geo: { location } } }))(
      tx,
      "share.create",
      randomUUID(),
    );
  }
  const [first, event1, second, event2] = received;
  assert.deepEqual(first.digest, second.digest);
  assert.deepEqual(readPublicationGeo(first, env).ipv6.geo.location, {
    city: "Sample",
  });
  assert.equal(
    readPublicationEvidence(event1, env).browser.clocks.ipv6.local_time_unix,
    1767225602,
  );
  assert.equal(
    readPublicationEvidence(event2, env).browser.clocks.ipv6.local_time,
    "2026-01-01T00:00:03Z",
  );
});

test("untrusted or disabled browser observations are ignored without losing required mutation evidence", async () => {
  const data = observation();
  const values = [
    "gz.invalid",
    "js.AAAA",
    "br.YQ==",
    wire({ ...data, ipv4: ipv6 }),
    wire({ ...data, ipv4: { ...ipv4, geo: { email: "private" } } }),
    wire({ ...data, collectedAt: "1999-01-01T00:00:00.000Z" }),
    wire("z".repeat(80000)),
    wire(data) + ", " + wire(data),
    "js." + "Z".repeat(8200),
    wire(data),
  ];
  for (const [i, value] of values.entries()) {
    let writes = 0;
    await log(
      value,
      "9.9.9.9",
      i === values.length - 1
        ? { ...env, NEXT_PUBLIC_PUBLICATION_GEO: "0" }
        : env,
    )(
      {
        async query(sql, values) {
          writes++;
          assert.match(sql, /publication_event/);
          assert.equal(values.length, 6);
        },
      },
      "share.create",
      randomUUID(),
    );
    assert.equal(writes, 1);
  }
});
