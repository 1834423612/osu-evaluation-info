import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fixture, env } from "./admin-database-fixture.mjs";
import { rmpAdminSQL } from "../../src/lib/rmp/admin-namespace.ts";

test("independent grants scope pages, evidence and atomic publication, and retain a revocable audit identity", async (t) => {
  const { db, query } = await fixture(t);
  await db.exec(
    rmpAdminSQL(readFileSync("db/schemas/rmp-assistance.sql", "utf8"), env),
  );
  const schema = await db.query(
    "SELECT to_regclass('rmp_batch_test.assistance_access') AS grants",
  );
  assert.ok(schema.rows[0].grants, "independent access registry installed");
  const {
    issueAccess,
    authorizeAccess,
    listAccess,
    revokeAccess,
    bindingPage,
    publishBindings,
    bindingSources,
  } = await import("../../src/lib/rmp/assistance-access.ts");
  const actor = { actor: "account:test-owner", userId: "test-owner" };
  const options = { env, isAdmin: async () => true };
  const issue = (input) => issueAccess(query, input, actor, env);
  const readOnly = await issue({});
  const authenticate = (grant, other = {}) =>
    authorizeAccess(query, grant.id, grant.token, { ...options, ...other });
  const readAccess = await authenticate(readOnly);
  assert.equal(readAccess.permission, "read");
  assert.equal(readAccess.scope, "all");
  const page1 = await bindingPage(query, readAccess, { limit: 1 }, env);
  assert.equal(page1.items.length, 1);
  assert.equal(page1.items[0].name, "Sam Field");
  assert.ok(page1.items[0].candidates.some((i) => i.key === "MATH1131"));
  const page2 = await bindingPage(
    query,
    readAccess,
    { limit: 1, cursor: page1.nextCursor },
    env,
  );
  assert.equal(page2.items[0].professorId, "2");
  assert.equal(page2.nextCursor, null);
  const identity = (row) => ({
    professorId: row.professorId,
    campus: row.campus,
    token: row.token,
  });
  const first = identity(page1.items[0]);
  const second = identity(page2.items[0]);
  const selected = await issue({
    scope: "selected",
    groups: [first],
    permission: "publish",
  });
  const selectedAccess = await authenticate(selected);
  const scopedPage = await bindingPage(
    query,
    selectedAccess,
    { limit: 1 },
    env,
  );
  assert.deepEqual(scopedPage.items, page1.items);
  assert.equal(scopedPage.nextCursor, null);
  await assert.rejects(issue({ scope: "selected", groups: [] }));
  await assert.rejects(issue({ scope: "selected", groups: [first, first] }));
  await assert.rejects(issue({ groups: [first] }));
  await assert.rejects(
    issue({ scope: "selected", groups: [{ ...first, professorId: "999999" }] }),
    /missing/,
  );
  await assert.rejects(
    authorizeAccess(query, selected.id, readOnly.token, options),
    /token/,
  );
  await assert.rejects(
    authenticate(selected, { now: Date.now() + 2 * 3600000 }),
    /expired/,
  );
  await assert.rejects(
    authenticate(selected, {
      env: { ...env, NODE_ENV: "production" },
      isAdmin: async () => false,
    }),
    /revoked/,
  );
  const sourceRequest = {
    ...second,
    kind: "reviews",
    offset: 0,
    limit: 2,
    recordFingerprint: page2.items[0].recordFingerprint,
  };
  await assert.rejects(
    bindingSources(query, selectedAccess, sourceRequest, env),
    /scope/,
  );
  await assert.rejects(
    bindingSources(
      query,
      readAccess,
      { ...sourceRequest, recordFingerprint: "a".repeat(64) },
      env,
    ),
    /stale/,
  );
  const profile = await bindingSources(
    query,
    selectedAccess,
    {
      ...first,
      kind: "profile",
      offset: 0,
      limit: 1,
      recordFingerprint: page1.items[0].recordFingerprint,
    },
    env,
  );
  assert.deepEqual(
    profile.items.map((row) => row.name),
    ["Sam Field"],
  );
  assert.deepEqual(profile.fields.sort(), [
    "active",
    "department",
    "id",
    "name",
    "updatedAt",
  ]);
  const makeBinding = (row, courseKey) => ({
    ...identity(row),
    expectedVersion: row.decisionVersion,
    recordFingerprint: row.recordFingerprint,
    courseKey,
    action: "bind",
    reason: "Same instructor and course confirmed by catalog",
    evidenceUrls: ["https://osu.edu/catalog"],
  });
  const a = makeBinding(page1.items[0], "MATH1131");
  const b = makeBinding(page2.items[0], "BIOLOGY1100");
  const publish = (grant, items) =>
    publishBindings({ query }, grant.id, grant.token, { items }, options);
  await assert.rejects(publish(readOnly, [a]), /permission/);
  await assert.rejects(publish(selected, [a, b]), /scope/);
  await assert.rejects(publish(selected, [{ ...a, evidenceUrls: [] }]));
  await assert.rejects(
    publish(selected, [{ ...a, action: "reject", courseKey: null }]),
  );
  await assert.rejects(
    publish(selected, [{ ...a, courseKey: "FAKE9999" }]),
    /batch_invalid/,
  );
  assert.equal(
    (
      await db.query(
        "SELECT count(*)::int n FROM rmp_batch_test.course_decision",
      )
    ).rows[0].n,
    0,
  );
  const result = await publish(selected, [a]);
  assert.equal(result.items[0].version, 1);
  await assert.rejects(publish(selected, [a]), /batch_conflict/);
  const audit = (
    await db.query("SELECT decision FROM rmp_batch_test.course_decision_audit")
  ).rows;
  assert.equal(audit.length, 1);
  assert.equal(audit[0].decision.decided_by, "ai:" + selected.id);
  assert.deepEqual(audit[0].decision.evidence_urls, a.evidenceUrls);
  const rescanned = await bindingPage(query, selectedAccess, { limit: 1 }, env);
  assert.equal(rescanned.items[0].currentCourseKey, "MATH1131");
  assert.equal(rescanned.items[0].decisionVersion, 1);
  assert.deepEqual(rescanned.items[0].decisionEvidenceUrls, a.evidenceUrls);
  assert.equal(rescanned.items[0].decisionReason, a.reason);
  assert.equal(rescanned.items[0].sourceReason, "ambiguous_subject");
  assert.equal("decidedBy" in rescanned.items[0], false);
  await revokeAccess(query, selected.id, actor.actor, env);
  await assert.rejects(authenticate(selected), /revoked/);
  await assert.rejects(publish(selected, [a]), /revoked/);
  const list = await listAccess(query, 1, env);
  assert.equal(list.items.length, 2);
  assert(!JSON.stringify(list).includes(selected.token));
  assert(!JSON.stringify(list).includes("token_hash"));
  await assert.rejects(
    db.query(
      "UPDATE rmp_batch_test.assistance_access SET permission='publish' WHERE id=$1",
      [readOnly.id],
    ),
    /Immutable/,
  );
});
