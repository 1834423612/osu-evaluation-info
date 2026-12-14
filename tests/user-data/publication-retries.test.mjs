import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { domainSQL } from "../../src/lib/user-data/namespace.ts";
import {
  publicationRecorder,
  readPublicationEvidence,
} from "../../src/lib/user-data/publication.ts";
import { saveFeedback } from "../../src/lib/feedback/reports.ts";
import { saveDiagnosticReport } from "../../src/lib/diagnostics/reports.ts";
import { manageShare } from "../../src/lib/user-data/sharing.ts";
import { createPageLink } from "../../src/lib/user-data/page-links.ts";

test("retry receipts, link reuse and failed encrypted evidence stay consistent", async (t) => {
  const db = new PGlite();
  const pool = {
    query: db.query.bind(db),
    connect: async () => ({ query: db.query.bind(db), release() {} }),
  };
  const before = globalThis.osuEvaluationPool;
  const previous = process.env;
  process.env = {
    ...previous,
    USER_DATA_SCHEMA: "test_retry",
    USER_DATA_SECRET: randomUUID(),
    DATABASE_URL: "postgresql://invalid.invalid/unused",
  };
  globalThis.osuEvaluationPool = pool;
  t.after(async () => {
    globalThis.osuEvaluationPool = before;
    process.env = previous;
    await db.close();
  });
  for (const migration of [
    "20261114_user_data_base",
    "20261114_sharing",
    "20261114_share_requests",
    "20261114_page_links",
    "20261114_diagnostics",
    "20261211_feedback",
    "20261213_publication",
    "20261213_publication_geo",
  ])
    await db.exec(
      domainSQL(readFileSync("db/migrations/" + migration + ".sql", "utf8")),
    );
  const actor = {
    accountId: "account-a",
    id: "u:account-a",
    owners: ["u:account-a"],
  };
  const options = {
    NODE_ENV: "production",
    PUBLICATION_AUDIT_SECRET: randomUUID(),
    NEXT_PUBLIC_PUBLICATION_GEO: "1",
    USER_DATA_TRUSTED_PROXY_HEADER: "x-test",
  };
  const headers = (city) =>
    new Headers({
      "user-agent": "Test",
      "x-test": "192.0.2.77",
      "x-waho-geo":
        "js." +
        Buffer.from(
          JSON.stringify({
            collectedAt: new Date().toISOString(),
            ipv4: { provider: "geojs", address: "8.8.8.8", geo: { city } },
            ipv6: null,
          }),
        ).toString("base64"),
    });
  const events = async (action) =>
    (
      await db.query(
        "SELECT * FROM test_retry.publication_event WHERE action=$1",
        [action],
      )
    ).rows.map((r) => readPublicationEvidence(r, options));
  const geoCount = async () =>
    (
      await db.query(
        "SELECT count(*)::int AS n FROM test_retry.publication_geo",
      )
    ).rows[0].n;
  const record = (city) => publicationRecorder(headers(city), actor, options);
  const fail = async (...args) => {
    await record("rollback")(...args);
    throw Error("simulated failure after audit insert");
  };
  for (const [action, save, report, table] of [
    [
      "feedback.submit",
      saveFeedback,
      {
        id: randomUUID(),
        category: "correction",
        route: "/courses",
        message: "Test",
        annotations: [],
      },
      "diagnostic_feedback",
    ],
    [
      "diagnostic.submit",
      saveDiagnosticReport,
      {
        version: 1,
        id: randomUUID(),
        capturedAt: new Date().toISOString(),
        consent: "selected-report-v1",
        results: [
          {
            id: "h_ua",
            status: "available",
            source: "server",
            value: "Test",
            duration: 0,
          },
        ],
      },
      "diagnostic_report",
    ],
  ]) {
    const submit = (audit, id = actor.id, data = report) =>
      save(data, id, headers("first"), pool, audit);
    const count = await geoCount();
    await assert.rejects(submit(fail), /simulated failure/);
    assert.equal(await geoCount(), count);
    assert.deepEqual(await events(action), []);
    assert.equal(
      (await db.query("SELECT * FROM test_retry." + table)).rows.length,
      0,
    );
    const receipt = await submit(record(action));
    assert.deepEqual(await submit(record("retry")), receipt);
    assert.equal((await events(action)).length, 1);
    assert.equal((await events(action))[0].target, report.id);
    assert.equal(await geoCount(), count + 1);
    assert.equal("inserted" in receipt, false);
    await assert.rejects(
      submit(record("wrong"), "other"),
      (e) => e.status === 409,
    );
    const changed =
      action === "feedback.submit"
        ? { ...report, message: "another" }
        : { ...report, results: [{ ...report.results[0], value: "another" }] };
    await assert.rejects(
      submit(record("wrong"), actor.id, changed),
      (e) => e.status === 409,
    );
    assert.equal((await events(action)).length, 1);
  }
  await db.query("INSERT INTO test_retry.principal(id)VALUES($1)", [actor.id]);
  const input = { href: "/popular", title: "Example" };
  const page = await createPageLink(actor, input, record("page"));
  assert.deepEqual(await createPageLink(actor, input, record("page")), page);
  assert.deepEqual(
    (await events("page.create")).map((r) => r.target),
    [page.id],
  );
  assert.deepEqual(
    (await events("page.reuse")).map((r) => r.target),
    [page.id],
  );
  const id = randomUUID();
  await db.query(
    "INSERT INTO test_retry.shared_collection(id,owner_id,title,snapshot,bytes,visibility,capability_digest,management_digest,expires_at,capability_seed)VALUES($1,$2,'example','{}',2,'link','digest','opaque',now()+interval '1 day',$3)",
    [id, actor.id, randomUUID()],
  );
  const beforeCopy = await geoCount();
  await assert.rejects(
    manageShare(
      { id: "other", owners: ["other"] },
      id,
      "copy",
      undefined,
      record("foreign"),
    ),
    (e) => e.status === 404,
  );
  await assert.rejects(
    manageShare(actor, id, "copy", undefined, fail),
    /simulated failure/,
  );
  assert.equal(await geoCount(), beforeCopy);
  assert.deepEqual(await events("share.copy"), []);
  const rotated = await manageShare(
    actor,
    id.toUpperCase(),
    "rotate",
    undefined,
    record("rotate"),
  );
  const copy = await manageShare(actor, id, "copy", undefined, record("copy"));
  assert.equal(copy.capability, rotated.capability);
  assert.equal(copy.capability.length, 43);
  const logs = await events("share.copy");
  assert.deepEqual(
    logs.map((r) => r.target),
    [id],
  );
  assert(!JSON.stringify(logs).includes(copy.capability));
  await db.query(
    "UPDATE test_retry.shared_collection SET revoked_at=now() WHERE id=$1",
    [id],
  );
  await assert.rejects(
    manageShare(actor, id, "copy", undefined, record("revoked")),
    (e) => e.status === 404,
  );
  assert.equal((await events("share.copy")).length, 1);
});
