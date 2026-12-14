import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  feedbackSchema,
  approvedDiagnostics,
  redactLog,
  safeRoute,
  errorText,
} from "../../src/lib/feedback/protocol.ts";
import {
  saveFeedback,
  listFeedback,
  feedbackDetail,
  updateFeedback,
} from "../../src/lib/feedback/reports.ts";
import { domainSQL } from "../../src/lib/user-data/namespace.ts";

const mark = {
  route: "/courses",
  tag: "button",
  trail: "body:1/main:1/button:2",
  detail: "The credits changed",
  viewport: [390, 760],
  scroll: [0, 32],
  box: [0, 20, 120, 36],
  neighbors: [[0, 0, 140, 90]],
};
const report = {
  id: randomUUID(),
  category: "correction",
  route: "/courses",
  message: "Please check the section",
  annotations: [mark],
  target: { kind: "section", id: "SP27:CSE:1234", label: "CSE 1234" },
};
test("a local error preview requires a separate decision before it can be attached", () => {
  const preview = {
    at: new Date().toISOString(),
    userAgent: "fixture",
    languages: ["en-US"],
    timeZone: "UTC",
    logs: [],
  };
  assert.equal(approvedDiagnostics(preview, false), undefined);
  assert.equal(approvedDiagnostics(undefined, true), undefined);
  assert.equal(
    feedbackSchema.safeParse({ ...report, diagnostics: preview }).success,
    false,
  );
  const attached = approvedDiagnostics(preview, true);
  assert.equal(
    feedbackSchema.safeParse({ ...report, diagnostics: attached }).success,
    true,
  );
  assert.equal(attached.consent, "feedback-v1");
  assert.equal("consent" in preview, false);
});
test("shape limits, explicit diagnostics consent, safe route and bounded inert snapshots", () => {
  assert.ok(feedbackSchema.safeParse(report).success);
  for (const variant of [
    { extra: "ignored" },
    { message: "" },
    { category: "admin" },
    { message: "a".repeat(6001) },
    { contact: "a\u0000b" },
    { annotations: Array(13).fill(mark) },
    { annotations: [{ ...mark, html: "raw HTML" }] },
    { annotations: [{ ...mark, trail: "foo(x)" }] },
    { annotations: [{ ...mark, box: [-1, 0, 1, 1] }] },
    { annotations: [{ ...mark, viewport: [0, 780] }] },
    { annotations: [{ ...mark, detail: "  " }] },
    { route: "//outside.invalid" },
    { route: "/account?a=hello" },
    { target: { ...report.target, kind: "!" } },
    { diagnostics: { logs: [] } },
    { diagnostics: { consent: "feedback-v1", logs: [], cookie: "test" } },
  ])
    assert.equal(
      feedbackSchema.safeParse({ ...report, ...variant }).success,
      false,
      JSON.stringify(variant).slice(0, 120),
    );
  assert.equal(safeRoute("/share/secret?q=opaque#k=opaque"), "/share/[id]");
  assert.equal(safeRoute("/planning/share/a-secret"), "/planning/share/[id]");
  assert.equal(safeRoute("/faculty/me@example.org"), "/faculty/[id]");
});
test("redactions remove credentials, personal data, URL values and unstructured objects", () => {
  const value = redactLog(
    'user@example.org\nAuthorization: Bearer abcdef\nAuthorization=abcdef\n{"api_key":"abcdef"}\npassword=abcdef\nhttps://example.org/secret?q=abcdef#k=abcdef\nhttps://u:p@example.org/account\nCookie: hello=abcdef\n?code=abcdef',
  );
  assert.doesNotMatch(value, /abcdef|u:p|user@|example.org/);
  assert.equal(errorText({ password: "raw" }), "");
  assert.equal(
    errorText(new DOMException("Expected cancel", "AbortError")),
    "",
  );
  assert.equal(
    errorText("ResizeObserver loop completed with undelivered notifications."),
    "",
  );
  assert.equal(errorText("Script error."), "");
  assert.match(errorText(new Error("My client failed")), /My client failed/);
});
test("PostgreSQL feedback isolation, consent, idempotent retries, redaction, pagination, concurrent moderation and expiration", async (t) => {
  process.env.USER_DATA_SCHEMA = "osu_feedback_test";
  process.env.USER_DATA_SECRET = "qa".repeat(24);
  const db = new PGlite();
  const pool = {
    connect: async () => ({ query: db.query.bind(db), release() {} }),
  };
  t.after(() => db.close());
  await db.exec(
    "CREATE SCHEMA osu_feedback_test;" +
      domainSQL(readFileSync("db/migrations/20261211_feedback.sql", "utf8")),
  );
  const h = new Headers({
    "user-agent": "test browser",
    "x-real-ip": "192.0.2.1",
    cookie: "private-cookie",
  });
  process.env.USER_DATA_TRUSTED_PROXY_HEADER = "x-real-ip";
  const payload = {
    ...report,
    message: "<b>Reported</b> ' --",
    contact: "q@example.org",
  };
  const receipt = await saveFeedback(payload, "one", h, pool);
  assert.deepEqual(Object.keys(receipt).sort(), [
    "id",
    "receivedAt",
    "retentionDays",
  ]);
  assert.deepEqual(await saveFeedback(payload, "one", h, pool), receipt);
  await assert.rejects(
    () => saveFeedback(payload, "two", h, pool),
    (e) => e.status === 409,
  );
  await assert.rejects(
    () => saveFeedback({ ...payload, message: "different" }, "one", h, pool),
    (e) => e.status === 409,
  );
  const detail = await feedbackDetail(payload.id, db);
  assert.equal(detail.observed_context, null);
  assert.equal(detail.payload.message, payload.message);
  assert.equal(detail.payload.contact, payload.contact);
  const data = {
    ...report,
    id: randomUUID(),
    category: "bug",
    diagnostics: {
      consent: "feedback-v1",
      at: new Date().toISOString(),
      userAgent: "reported",
      languages: ["en-US"],
      timeZone: "UTC",
      logs: [
        {
          at: new Date().toISOString(),
          level: "error",
          text: "token=sensitive",
        },
      ],
      umami: { visitId: randomUUID() },
    },
  };
  await saveFeedback(data, "one", h, pool);
  const seen = await feedbackDetail(data.id, db);
  assert.doesNotMatch(
    JSON.stringify(seen),
    /sensitive|private-cookie|actor_digest/,
  );
  assert.equal(seen.observed_context.ip, "192.0.2.1");
  assert.equal(
    seen.payload.diagnostics.umami.visitId,
    data.diagnostics.umami.visitId,
  );
  assert.equal(
    (await updateFeedback({ id: data.id, status: "resolved", revision: 0 }, db))
      .revision,
    1,
  );
  await assert.rejects(
    () => updateFeedback({ id: data.id, status: "reviewing", revision: 0 }, db),
    (e) => e.status === 409,
  );
  for (let i = 0; i < 25; i++)
    await saveFeedback({ ...report, id: randomUUID() }, "other", h, pool);
  const first = await listFeedback(null, null, db);
  const last = await listFeedback(first.next, null, db);
  const merged = [...first.items, ...last.items];
  assert.equal(new Set(merged.map((x) => x.id)).size, 27);
  assert.doesNotMatch(
    JSON.stringify(merged),
    /q@example|payload|observed_context|actor_digest/,
  );
  assert.equal((await listFeedback(null, "resolved", db)).items.length, 1);
  await db.query(
    "UPDATE osu_feedback_test.diagnostic_feedback SET created_at=now()-interval '31 days'",
  );
  assert.equal((await listFeedback(null, null, db)).items.length, 0);
  await assert.rejects(
    () => feedbackDetail(data.id, db),
    (e) => e.status === 404,
  );
  await assert.rejects(
    () => updateFeedback({ id: data.id, status: "new", revision: 1 }, db),
    (e) => e.status === 409,
  );
});
