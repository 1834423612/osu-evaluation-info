import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { domainSQL } from "../../src/lib/user-data/namespace.ts";
import {
  publicationRecorder,
  auditedWrite,
  readPublicationEvidence,
  publicationTarget,
} from "../../src/lib/user-data/publication.ts";

test("publication scope is a write precondition and cannot select another account", () => {
  const scope = (v) => new Headers({ "X-Waho-Publication-Scope": v });
  const account = { accountId: "A" };
  assert.throws(() => publicationRecorder(scope("u:B"), account), {
    code: "account_changed",
    status: 401,
  });
  assert.throws(
    () => publicationRecorder(scope("u:A"), { id: "guest-cookie" }),
    /account_changed/,
  );
  assert.throws(
    () => publicationRecorder(scope("guest"), account),
    /account_changed/,
  );
  assert.throws(
    () => publicationRecorder(scope(""), account),
    /account_changed/,
  );
  assert.doesNotThrow(() =>
    publicationRecorder(scope("guest"), { id: "server-guest" }),
  );
  assert.doesNotThrow(() => publicationRecorder(scope("u:A"), account));
  assert.doesNotThrow(() => publicationRecorder(new Headers(), account));
});
test("encrypted publication evidence is bound to the mutation and trusted ingress, never to a client identity", async (t) => {
  process.env.USER_DATA_SCHEMA = "publication_test";
  const env = {
    USER_DATA_SECRET: randomUUID(),
    USER_DATA_TRUSTED_PROXY_HEADER: "x-edge-address",
  };
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(
    "CREATE SCHEMA publication_test;CREATE TABLE marker(body text)",
  );
  await db.exec(
    domainSQL(readFileSync("db/migrations/20261213_publication.sql", "utf8")),
  );
  const client = { query: (sql, args) => db.query(sql, args), release() {} };
  const pool = { connect: async () => client };
  const h = new Headers({
    "X-Edge-Address": "2001:db8::13",
    "x-forwarded-for": "198.51.100.12",
    "X-Waho-Account": "spoof",
    "User-Agent": "Agent/1.0",
    cookie: "neverstore",
    authorization: "Bearer neverstore",
  });
  const log = publicationRecorder(
    h,
    { accountId: "member-A", id: "u:member-A" },
    env,
  );
  const work = async (tx) => {
    await tx.query("INSERT INTO marker VALUES ('ok')");
    return 17;
  };
  const id = randomUUID();
  assert.equal(await auditedWrite(log, "list.create", id, work, pool), 17);
  const {
    rows: [row],
  } = await db.query("SELECT * FROM publication_test.publication_event");
  assert.doesNotMatch(
    JSON.stringify(row),
    /2001:db8|Agent\/1|spoof|member-A|neverstore/,
  );
  assert.equal(
    Buffer.from(row.target_digest).toString("hex"),
    publicationTarget("list", id, env).toString("hex"),
  );
  const record = readPublicationEvidence(row, env);
  assert.equal(record.address, "2001:db8::13");
  assert.equal(record.userAgent, "Agent/1.0");
  assert.equal(record.accountId, "member-A");
  assert.equal(record.target, id);
  assert.equal(record.guest, null);
  assert.doesNotMatch(JSON.stringify(record), /spoof|neverstore|198\.51\.100/);
  assert.throws(() =>
    readPublicationEvidence({ ...row, action: "list.edit" }, env),
  );
  assert.throws(() =>
    readPublicationEvidence(row, { ...env, USER_DATA_SECRET: randomUUID() }),
  );
  const invalid = new Headers({
    "x-edge-address": "192.0.2.12, 192.0.2.1",
    "x-forwarded-for": "192.0.2.89",
    "user-agent": "z".repeat(2500),
  });
  const guest = publicationRecorder(invalid, { id: "anonymous-browser" }, env);
  await auditedWrite(
    guest,
    "community.down",
    "course:MATH:1151:COL",
    work,
    pool,
  );
  const anonymous = readPublicationEvidence(
    (
      await db.query(
        "SELECT * FROM publication_test.publication_event WHERE action='community.down'",
      )
    ).rows[0],
    env,
  );
  assert.equal(anonymous.address, null);
  assert.equal(anonymous.source, "unavailable");
  assert.equal(anonymous.accountId, null);
  assert.equal(anonymous.userAgent.length, 1024);
  assert.match(anonymous.guest, /^[a-f0-9]{64}$/);
  const hosted = {
    USER_DATA_SECRET: randomUUID(),
    VERCEL: "1",
    NODE_ENV: "production",
  };
  const vercel = publicationRecorder(
    new Headers({
      "x-vercel-forwarded-for": "192.0.2.111",
      "user-agent": "Agent/1.0",
      "x-forwarded-for": "192.0.2.89",
    }),
    { id: "g:server-generated" },
    hosted,
  );
  await auditedWrite(vercel, "page.create", id, work, pool);
  const managed = readPublicationEvidence(
    (
      await db.query(
        "SELECT * FROM publication_test.publication_event WHERE action='page.create'",
      )
    ).rows[0],
    hosted,
  );
  assert.equal(managed.address, "192.0.2.111");
  await assert.rejects(
    async () =>
      auditedWrite(
        publicationRecorder(invalid, { id: "guest" }, hosted),
        "page.create",
        id,
        work,
        pool,
      ),
    /audit_ingress/,
  );
  assert.equal((await db.query("SELECT * FROM marker")).rows.length, 3);
  await db.exec(
    "ALTER TABLE publication_test.publication_event ADD CHECK(action <> 'list.delete')",
  );
  await assert.rejects(auditedWrite(log, "list.delete", id, work, pool));
  assert.equal(
    (await db.query("SELECT * FROM marker")).rows.length,
    3,
    "audit failure rolls back the write",
  );
  await assert.rejects(
    auditedWrite(
      log,
      "list.edit",
      id,
      async () => {
        throw Error("no write");
      },
      pool,
    ),
  );
  assert.equal(
    (await db.query("SELECT * FROM publication_test.publication_event")).rows
      .length,
    3,
  );
});

test("production requires both verified ingress and an observed user agent, even outside Vercel", async () => {
  const env = {
    NODE_ENV: "production",
    USER_DATA_SECRET: randomUUID(),
    USER_DATA_TRUSTED_PROXY_HEADER: "x-edge",
    PUBLICATION_REQUIRE_IP: "0",
  };
  for (const headers of [
    { "user-agent": "agent" },
    { "x-edge": "192.0.2.1" },
    { "x-edge": "192.0.2.1", "user-agent": "  " },
  ]) {
    const audit = publicationRecorder(
      new Headers(headers),
      { accountId: "one" },
      env,
    );
    await assert.rejects(
      audit(
        { query: () => assert.fail("cannot write without evidence") },
        "profile.update",
        "one",
      ),
      /audit_ingress/,
    );
  }
});
test("UUID-based event lookup is canonical and account identifiers remain case sensitive", () => {
  const env = { USER_DATA_SECRET: randomUUID() };
  const id = "abcdef00-1234-4234-8234-123456789abc";
  for (const domain of ["community", "transfer", "share", "feedback", "rmp"])
    assert.deepEqual(
      publicationTarget(domain, id, env),
      publicationTarget(domain, id.toUpperCase(), env),
    );
  for (const [domain, target] of [
    ["profile", id],
    ["community", "course:MATH:1101:COL"],
  ])
    assert.notDeepEqual(
      publicationTarget(domain, target, env),
      publicationTarget(domain, target.toUpperCase(), env),
    );
});
test("delegated publication stores the verified issuer separately from the token caller", async (t) => {
  process.env.USER_DATA_SCHEMA = "publication_test";
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(
    "CREATE SCHEMA publication_test;" +
      domainSQL(readFileSync("db/migrations/20261213_publication.sql", "utf8")),
  );
  const env = {
    NODE_ENV: "production",
    USER_DATA_SECRET: randomUUID(),
    USER_DATA_TRUSTED_PROXY_HEADER: "x-edge",
  };
  const grantId = randomUUID();
  const headers = new Headers({
    "user-agent": "Agent",
    "x-edge": "192.0.2.1",
    authorization: "Bearer neverstore",
  });
  const { recordMachinePublication } =
    await import("../../src/lib/user-data/publication.ts");
  for (const action of ["rmp.machine-publish", "rmp.machine-propose"]) {
    await recordMachinePublication(
      db,
      headers,
      action,
      grantId.toUpperCase(),
      "Issuer",
      env,
    );
    const {
      rows: [row],
    } = await db.query(
      "SELECT * FROM publication_test.publication_event WHERE action=$1",
      [action],
    );
    const data = readPublicationEvidence(row, env);
    assert.equal(data.accountId, null);
    assert.equal(data.guest, null);
    assert.equal(data.grantId, grantId);
    assert.equal(data.issuerAccountId, "Issuer");
    assert.equal(data.target, grantId);
    assert.equal(data.address, "192.0.2.1");
    assert.doesNotMatch(JSON.stringify(data), /neverstore/);
  }
  await assert.rejects(
    recordMachinePublication(
      db,
      headers,
      "rmp.machine-publish",
      grantId,
      null,
      env,
    ),
    /audit_context/,
  );
});
