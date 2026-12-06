import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { fixture, env as dbEnv } from "./admin-database-fixture.mjs";
import { rmpAdminSQL } from "../../src/lib/rmp/admin-namespace.ts";

const env = { ...dbEnv, USER_DATA_SECRET: randomBytes(32).toString("hex") };

test("independent grants scope pages, evidence and atomic publication, and retain a revocable audit identity", async (t) => {
  const { db, query } = await fixture(t);
  await db.exec(
    rmpAdminSQL(readFileSync("db/schemas/rmp-assistance.sql", "utf8"), env),
  );
  await db.exec(`INSERT INTO osu_rmp.instructor_course(name_dot_number,source,source_record_key,campus_code,course_key,subject,catalog_number,latest_term,active)
    VALUES('field.1','official_catalog','section-1','COL','MATH1131','MATH','1131','1268',true)`);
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
  const conversions = page1.sources.courseConversions;
  assert.deepEqual(
    [
      conversions.search,
      conversions.data,
      conversions.manifest,
      conversions.authentication,
    ],
    [
      "/api/course-conversions?q={query}",
      "/data/course-conversions/quarter-semester.jsonl",
      "/data/course-conversions/manifest.json",
      "none",
    ],
  );
  assert.match(page1.instructions, /original PDF page/);
  assert.equal(page1.items.length, 1);
  assert.equal(page1.items[0].name, "Sam Field");
  assert.match(page1.items[0].courseMatch.explanation, /subject/i);
  assert.deepEqual(
    page1.items[0].courseMatch.candidates.map(({ key }) => key),
    ["MATH1131", "STAT1131"],
  );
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
  const list = await listAccess(query, 1, actor, env);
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
test("AI publication separates number evidence, aliases and reviewed equivalences for each record", async (t) => {
  const { db, query } = await fixture(t);
  const { issueAccess, authorizeAccess, bindingPage, publishBindings } =
    await import("../../src/lib/rmp/assistance-access.ts");
  await db.exec(
    rmpAdminSQL(readFileSync("db/schemas/rmp-assistance.sql", "utf8"), env),
  );
  await db.exec(`INSERT INTO osu_catalog.course_snapshots(last_seen_run,campus_code,subject,catalog_number,data) VALUES
    ('run','COL','BIOLOGY','1113','{}'),('run','COL','BUSOBA','2320','{}'),('run','COL','CHEM','1200.01H','{}'),('run','COL','CHEM','1200','{}');
    INSERT INTO osu_rmp.course_identity_match VALUES
    (2,'COL','2320','BUSOBA2320','accepted','number_with_department','[]','{}',now()),
    (2,'COL','BIO1131',NULL,'unresolved','outside_official_evidence','[]','{}',now()),
    (1,'COL','SOC2320',NULL,'ambiguous','ambiguous_subject','["SOCIOL2320"]','{}',now()),
    (1,'COL','CHM1200.01H',NULL,'ambiguous','ambiguous_subject','["CHEM1200.01H"]','{}',now()),
    (2,'COL','BUSMGT2320','BUSOBA2320','accepted','renamed_course_subject','["BUSOBA2320"]','{}',now()),
    (2,'COL','BIO1113',NULL,'unresolved','unknown_subject','[]','{}',now()),
    (2,'COL','BIO113','BIOLOGY1113','accepted','quarter_course_equivalent','[]','{"course_equivalence":{"first_review":"2010-06-05","last_review":"2011-01-01","sources":["https://registrar.osu.edu/quarter"]}}',now()),
    (1,'COL','1200.01H',NULL,'unresolved','missing_subject','[]','{}',now()),
    (1,'COL','1200H',NULL,'unresolved','missing_subject','[]','{}',now()),
    (1,'COL','CHEM120001H','CHEM1200.01H','accepted','compact_decimal','[]','{}',now());
    INSERT INTO osu_rmp.instructor_course(name_dot_number,source,source_record_key,campus_code,course_key,subject,catalog_number,latest_term,active) VALUES
    ('field.1','official_catalog','f6','COL','BUSOBA2320','BUSOBA','2320','1272',true),
    ('field.1','official_catalog','f1','COL','MATH1131','MATH','1131','1272',true),
    ('field.1','official_evaluation','f2','COL','STAT1131','STAT','1131','1238',true),
    ('field.1','official_evaluation','f3','COL','CHEM1200.01H','CHEM','1200.01H','1268',true),
    ('field.1','official_catalog','f4','MNS','MATH1200.01H','MATH','1200.01H','1268',true),
    ('field.1','official_catalog','f5','COL','MATH1200.01H','MATH','1200.01H','1208',false);
    INSERT INTO rmp_batch_test.course_decision(professor_id,campus_code,raw_course_token,action,course_key,reason,decided_by)
    VALUES(2,'COL','BIO1131','bind','BIOLOGY1113','Prior manual guess','account:maintainer')`);
  const gate = await issueAccess(
    query,
    { permission: "publish" },
    { actor: "account:owner", userId: "owner" },
    env,
  );
  const access = await authorizeAccess(query, gate.id, gate.token, { env });
  const rows = (await bindingPage(query, access, { limit: 100 }, env)).items;
  const item = (token, courseKey) => {
    const row = rows.find((row) => row.token === token);
    return {
      professorId: row.professorId,
      campus: row.campus,
      token,
      courseKey,
      expectedVersion: row.decisionVersion,
      recordFingerprint: row.recordFingerprint,
      action: "bind",
      reason: "Considered original sources",
      evidenceUrls: ["https://example.org/claim"],
    };
  };
  const publish = (items) =>
    publishBindings({ query }, gate.id, gate.token, { items }, { env });
  const pass = [
    item("BIO1113", "BIOLOGY1113"),
    item("BUSMGT2320", "BUSOBA2320"),
    item("CHM1200.01H", "CHEM1200.01H"),
    item("BIO113", "BIOLOGY1113"),
    item("1200.01H", "CHEM1200.01H"),
    item("CHEM120001H", "CHEM1200.01H"),
  ];
  const fail = [
    item("2320", "BUSOBA2320"),
    item("SOC2320", "BUSOBA2320"),
    item("BIO1131", "BIOLOGY1113"),
    item("1131", "MATH1131"),
    item("1200H", "CHEM1200"),
  ];
  await assert.rejects(publish([...pass, ...fail]), (error) => {
    assert.equal(error.code, "batch_invalid");
    assert.deepEqual(
      new Map(error.issues.map((row) => [row.token, row.code])),
      new Map([
        ["2320", "ai_verified_instructor_required"],
        ["SOC2320", "ai_course_subject_unverified"],
        ["BIO1131", "ai_course_number_change_unverified"],
        ["1131", "ai_teaching_number_ambiguous"],
        ["1200H", "ai_course_number_change_unverified"],
      ]),
    );
    assert(
      error.issues.every((row) => row.reason && row.professorId && row.campus),
    );
    return true;
  });
  assert.equal(
    (
      await db.query(
        "SELECT count(*)::int n FROM rmp_batch_test.course_decision_audit",
      )
    ).rows[0].n,
    1,
  );
  assert.equal((await publish(pass)).items.length, pass.length);
  // An archived class, a different campus, or an instructor's other classes cannot establish this assignment.
  await db.exec(
    "DELETE FROM osu_rmp.instructor_course WHERE source_record_key IN ('f1','f2')",
  );
  const freshRows = await bindingPage(query, access, { limit: 100 }, env);
  const current = freshRows.items.find((row) => row.token === "1131");
  await assert.rejects(
    publish([
      {
        ...item("1131", "MATH1131"),
        recordFingerprint: current.recordFingerprint,
      },
    ]),
    (error) => error.issues?.[0]?.code === "ai_teaching_target_unverified",
  );
});

test("active independent credentials can be reopened only by their issuer without leaking secrets in grant metadata", async (t) => {
  const { db, query } = await fixture(t);
  await db.exec(
    rmpAdminSQL(readFileSync("db/schemas/rmp-assistance.sql", "utf8"), env),
  );
  const {
    issueAccess,
    listAccess,
    accessDetails,
    revealAccess,
    rotateLegacyAccess,
    revokeAccess,
    deleteExpiredAccess,
  } = await import("../../src/lib/rmp/assistance-access.ts");
  const issuer = { actor: "account:owner", userId: "owner" };
  const other = { actor: "account:other", userId: "other" };
  const groups = [{ professorId: "1", campus: "COL", token: "1131" }];
  const grant = await issueAccess(
    query,
    { scope: "selected", groups, permission: "publish" },
    issuer,
    env,
  );
  assert.equal(grant.canReveal, true);
  assert.equal(grant.isIssuer, true);
  const details = await accessDetails(query, grant.id, other, env);
  assert.deepEqual(details.groups, groups);
  assert.equal(details.createdBy, issuer.actor);
  assert.equal(details.isIssuer, false);
  const list = await listAccess(query, 1, issuer, env);
  assert.equal(list.items[0].isIssuer, true);
  assert.equal(
    (await listAccess(query, 1, other, env)).items[0].isIssuer,
    false,
  );
  assert(!JSON.stringify([list, details]).includes(grant.token));
  const row = (
    await db.query(
      "SELECT * FROM rmp_batch_test.assistance_access WHERE id=$1",
      [grant.id],
    )
  ).rows[0];
  assert.equal(JSON.stringify(row).includes(grant.token), false);
  assert.equal(JSON.stringify([list, details]).includes(row.token_hash), false);
  assert.equal(
    JSON.stringify([list, details]).includes(row.token_ciphertext),
    false,
  );
  for (let i = 0; i < 2; i++)
    assert.equal(
      (await revealAccess(query, grant.id, issuer, env)).token === grant.token,
      true,
    );
  await assert.rejects(revealAccess(query, grant.id, other, env), /forbidden/);
  await assert.rejects(
    revealAccess(query, grant.id, issuer, {
      ...env,
      USER_DATA_SECRET: "different key".repeat(4),
    }),
    /credential_unavailable/,
  );
  await assert.rejects(
    rotateLegacyAccess(query, grant.id, issuer, true, env),
    /already_recoverable/,
  );
  await assert.rejects(
    deleteExpiredAccess(query, grant.id, issuer.actor, env),
    /not_expired/,
  );
  const dev = {
    actor: "development:private-network",
    userId: null,
    development: true,
  };
  const devEnv = { ...env, NODE_ENV: "development" };
  const localGrant = await issueAccess(query, {}, dev, devEnv);
  assert.equal(
    (await revealAccess(query, localGrant.id, dev, devEnv)).token ===
      localGrant.token,
    true,
  );
  for (const identity of [
    issuer,
    { ...dev, actor: "development:other" },
    { ...dev, development: false },
  ])
    await assert.rejects(
      revealAccess(query, localGrant.id, identity, devEnv),
      /forbidden/,
    );
  await assert.rejects(
    revealAccess(query, localGrant.id, dev, { ...env, NODE_ENV: "production" }),
    /forbidden/,
  );
  await assert.rejects(
    issueAccess(query, {}, issuer, {
      ...env,
      USER_DATA_SECRET: "",
      BETTER_AUTH_SECRET: "",
    }),
    /credential_unavailable/,
  );
  // Copying the envelope to another grant must fail authentication even under the same server key.
  const copiedId = randomUUID();
  await query(
    `INSERT INTO rmp_batch_test.assistance_access(id,token_hash,created_by,creator_user_id,expires_at,permission,scope,groups,token_ciphertext)
    SELECT $1,token_hash,created_by,creator_user_id,expires_at,permission,scope,groups,token_ciphertext
    FROM rmp_batch_test.assistance_access WHERE id=$2`,
    [copiedId, grant.id],
  );
  await assert.rejects(
    revealAccess(query, copiedId, issuer, env),
    /credential_unavailable/,
  );
  // An overlapping old deployment revokes with the original two-column UPDATE.
  await query(
    "UPDATE rmp_batch_test.assistance_access SET revoked_at=now(),revoked_by=$2 WHERE id=$1",
    [localGrant.id, dev.actor],
  );
  const oldRevocation = (
    await query(
      "SELECT token_ciphertext,revoked_by FROM rmp_batch_test.assistance_access WHERE id=$1",
      [localGrant.id],
    )
  ).rows[0];
  assert.equal(oldRevocation.token_ciphertext === null, true);
  assert.equal(oldRevocation.revoked_by, dev.actor);
  await assert.rejects(
    revealAccess(query, localGrant.id, dev, devEnv),
    /revoked/,
  );
  await revokeAccess(query, grant.id, issuer.actor, env);
  await assert.rejects(revealAccess(query, grant.id, issuer, env), /revoked/);
  await assert.rejects(
    deleteExpiredAccess(query, grant.id, issuer.actor, env),
    /not_expired/,
  );
});

test("migration retains hash-only grants until confirmed rotation and deleting an expired grant preserves decision provenance", async (t) => {
  const { db, query } = await fixture(t);
  const sql = rmpAdminSQL(
    readFileSync("db/schemas/rmp-assistance.sql", "utf8"),
    env,
  );
  await db.exec(`CREATE TABLE rmp_batch_test.assistance_access (
    id uuid PRIMARY KEY, token_hash text NOT NULL, created_by text NOT NULL, creator_user_id text,
    created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
    permission text NOT NULL, scope text NOT NULL, groups jsonb NOT NULL, revoked_at timestamptz, revoked_by text)`);
  const issuer = { actor: "account:owner", userId: "owner" };
  const other = { actor: "account:other", userId: "other" };
  const id = randomUUID(),
    expired = randomUUID();
  const legacyToken =
    "waho-rmp-ai_access_" + randomBytes(32).toString("base64url");
  const groups = [{ professorId: "1", campus: "COL", token: "1131" }];
  const digest = createHash("sha256").update(legacyToken).digest("hex");
  await query(
    `INSERT INTO rmp_batch_test.assistance_access(id,token_hash,created_by,creator_user_id,expires_at,permission,scope,groups)
    VALUES($1,$3,$4,$5,now()+interval '1 hour','publish','selected',$6),($2,$3,$4,$5,now()-interval '1 second','publish','selected',$6)`,
    [id, expired, digest, issuer.actor, issuer.userId, JSON.stringify(groups)],
  );
  await db.exec(sql);
  await db.exec(sql);
  const {
    accessDetails,
    listAccess,
    authorizeAccess,
    revealAccess,
    rotateLegacyAccess,
    deleteExpiredAccess,
  } = await import("../../src/lib/rmp/assistance-access.ts");
  const { accessManagementInput } =
    await import("../../src/lib/rmp/assistance-access-input.ts");
  assert.equal(
    accessManagementInput.safeParse({ action: "rotate", id, confirmed: true })
      .success,
    true,
  );
  assert.equal(
    accessManagementInput.safeParse({ action: "rotate", id }).success,
    false,
  );
  const before = await accessDetails(query, id, issuer, env);
  assert.equal(before.canReveal, false);
  await assert.rejects(revealAccess(query, id, issuer, env), /legacy_token/);
  await assert.rejects(
    rotateLegacyAccess(query, id, issuer, false, env),
    /confirmation_required/,
  );
  await assert.rejects(
    rotateLegacyAccess(query, id, other, true, env),
    /forbidden/,
  );
  await authorizeAccess(query, id, legacyToken, { env });
  const results = await Promise.allSettled(
    [1, 2].map(() => rotateLegacyAccess(query, id, issuer, true, env)),
  );
  assert.equal(
    results.filter((result) => result.status === "fulfilled").length,
    1,
  );
  assert.equal(
    results.find((result) => result.status === "rejected").reason.code,
    "already_recoverable",
  );
  const rotated = results.find((result) => result.status === "fulfilled").value;
  for (const field of [
    "id",
    "scope",
    "groups",
    "permission",
    "createdAt",
    "expiresAt",
    "createdBy",
  ])
    assert.deepEqual(rotated[field], before[field], field);
  assert.equal(rotated.token === legacyToken, false);
  await assert.rejects(
    authorizeAccess(query, id, legacyToken, { env }),
    /token/,
  );
  await authorizeAccess(query, id, rotated.token, { env });
  assert.equal(
    (await revealAccess(query, id, issuer, env)).token === rotated.token,
    true,
  );
  await assert.rejects(
    rotateLegacyAccess(query, expired, issuer, true, env),
    /expired/,
  );
  await assert.rejects(revealAccess(query, expired, issuer, env), /expired/);
  await query(
    `INSERT INTO rmp_batch_test.course_decision(professor_id,campus_code,raw_course_token,action,course_key,reason,decided_by)
    VALUES(1,'COL','1131','bind','MATH1131','Verified original course',$1)`,
    ["ai:" + expired],
  );
  await deleteExpiredAccess(query, expired, other.actor, env);
  await deleteExpiredAccess(query, expired, other.actor, env);
  await db.exec(sql);
  assert.equal(
    (await revealAccess(query, id, issuer, env)).token === rotated.token,
    true,
  );
  assert.equal(
    (await listAccess(query, 1, issuer, env)).items.some(
      (row) => row.id === expired,
    ),
    false,
  );
  await assert.rejects(accessDetails(query, expired, issuer, env), /missing/);
  await assert.rejects(
    authorizeAccess(query, expired, legacyToken, { env }),
    /token/,
  );
  const audit = (
    await query(
      `SELECT a.created_by,a.groups,a.deleted_by,a.token_hash,a.token_ciphertext,d.decision->>'reason' AS reason
    FROM rmp_batch_test.assistance_access a JOIN rmp_batch_test.course_decision_audit d ON d.decision->>'decided_by'='ai:'||a.id WHERE a.id=$1`,
      [expired],
    )
  ).rows[0];
  assert.deepEqual(audit, {
    created_by: issuer.actor,
    groups,
    deleted_by: other.actor,
    token_hash: null,
    token_ciphertext: null,
    reason: "Verified original course",
  });
  await assert.rejects(
    query(
      "UPDATE rmp_batch_test.assistance_access SET deleted_at=NULL WHERE id=$1",
      [expired],
    ),
    /Immutable/,
  );
  await assert.rejects(
    query("DELETE FROM rmp_batch_test.assistance_access WHERE id=$1", [
      expired,
    ]),
    /retained/,
  );
});
