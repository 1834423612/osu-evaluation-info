import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { archiveDirectory } from "../../scripts/planning/archive.mjs";
import { rehearse } from "../../scripts/planning/knowledge/rehearse.mjs";
import { readKnowledge } from "../../src/lib/planning/knowledge-http.ts";

test("K01 archive refuses conflicting content at an existing immutable identity", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(
    (await readFile("db/schemas/planning.sql", "utf8")).replaceAll(
      "osu_planning",
      "osu_planning_dev",
    ),
  );
  const content = Buffer.from("<p>Synthetic TEST 1001</p>"),
    sha256 = createHash("sha256").update(content).digest("hex");
  const url = "https://example.osu.edu/test",
    fetchedAt = "2026-01-01T00:00:00Z";
  const directory = {
    schemaVersion: 1,
    generatedAt: fetchedAt,
    coverage: "partial",
    index: { url, sha256, fetchedAt },
    programs: [],
    pending: [],
    counts: {},
    documents: [
      {
        id: "f".repeat(24),
        url,
        resolvedUrl: url,
        sha256,
        fetchedAt,
        mediaType: "text/html",
        title: "TEST",
        programIds: [],
        documentKind: "source",
        academicYears: [],
        effectiveTerms: [],
        appliedVersions: [],
        geSystems: [],
        publicationStatus: "unknown",
        courseReferences: [],
        pageCount: null,
        extractionStatus: "unstructured",
        reviewStatus: "pending",
      },
    ],
  };
  await archiveDirectory(db, directory, async () => ({ content }));
  await db.query("UPDATE osu_planning_dev.source_asset SET content=$1", [
    Buffer.from("incorrect"),
  ]);
  await assert.rejects(
    archiveDirectory(db, directory, async () => ({ content })),
    /immutable/i,
  );
});
test("K01 K05 K09 K10 K12 K13 immutable release, crash recovery, rollback and scoped lookup", async () => {
  const report = await rehearse();
  assert.equal(report.integrity, true);
  assert.ok(report.crashPoints >= 4);
  assert.equal(report.corruptRejected, true);
  assert.equal(report.rollback, true);
  assert.equal(report.crossVersion, false);
  assert.equal(report.duplicateVotes, 0);
  assert.equal(report.conflicts, 1);
});
test("K14 only a closed set of public filters reaches the reader", async () => {
  for (const input of [
    "grade=A-",
    "program=X&program=Y",
    "url=https://example.osu.edu",
    "q=test",
    "term=AU2027&term=AU2026",
    "course=TEST%201001%2500",
    "page=-1",
  ]) {
    let reads = 0;
    const res = await readKnowledge(
      new Request("http://localhost/api/planning/knowledge?" + input),
      async () => {
        reads++;
      },
    );
    assert.equal(res.status, 400);
    assert.equal(reads, 0);
  }
});
test("K10 transient failures preserve the last success but withdrawal prevents automatic reuse", async (t) => {
  const { initialize } =
    await import("../../scripts/planning/knowledge/rehearse.mjs");
  const {
    ingestField,
    recordFailure,
    reviewClaim,
    buildManifest,
    reviewQueue,
  } = await import("../../scripts/planning/knowledge/release.mjs");
  const db = new PGlite();
  t.after(() => db.close());
  await initialize(db);
  const { source, scope, binding } = JSON.parse(
    await readFile("tests/planning/knowledge/registry.json", "utf8"),
  );
  const store = (checkedAt) =>
    ingestField(
      db,
      { ...source, checkedAt, scope },
      Buffer.from("<p>TEST 1234</p>"),
      ["TEST"],
    );
  const claimId = await store(source.checkedAt);
  await reviewClaim(db, {
    claimId,
    role: "test",
    reason: "Synthetic",
    reviewedAt: "2025-12-03T00:00:00Z",
    decision: "approved",
  });
  const attempt = (status, checkedAt) =>
    recordFailure(db, { sourceKey: source.sourceKey, status, checkedAt });
  await attempt("unavailable", "2025-12-04T00:00:00Z");
  const manifest = async () => (await buildManifest(db, binding)).manifest;
  assert.equal((await manifest()).exclusions[0].reason, "unavailable");
  assert.ok(
    (
      await db.query(
        "SELECT last_success_document_id FROM osu_planning_dev.academic_source",
      )
    ).rows[0].last_success_document_id,
  );
  assert.equal(await store("2025-12-05T00:00:00Z"), claimId);
  assert.equal((await manifest()).members.length, 1);
  await attempt("withdrawn", "2025-12-06T00:00:00Z");
  await store("2025-12-07T00:00:00Z");
  assert.equal((await manifest()).exclusions[0].reason, "withdrawn");
  const queue = await reviewQueue(db, binding);
  assert.equal(queue[0].reason, "withdrawn");
  assert.equal(queue[0].source, source.url);
  assert.equal(queue[0].claimId, claimId);
  assert.equal(queue[0].locator.block, 0);
});

test("K07 K10 new syllabus revisions and same-instant denials invalidate active evidence while preserving immutable history", async (t) => {
  const { initialize } =
    await import("../../scripts/planning/knowledge/rehearse.mjs");
  const {
    ingestField,
    reviewClaim,
    publish,
    recordFailure,
    buildManifest,
    verifyRelease,
  } = await import("../../scripts/planning/knowledge/release.mjs");
  const { searchKnowledge } =
    await import("../../src/lib/planning/knowledge-http.ts");
  const { syntheticArchive } = await import("./knowledge/hints.mjs");
  const { saveDocument } = await import("../../scripts/syllabus/store.mjs");
  const db = new PGlite();
  t.after(() => db.close());
  await initialize(db);
  const { source, scope, binding } = JSON.parse(
    await readFile("tests/planning/knowledge/registry.json", "utf8"),
  );
  const workload = await syntheticArchive(db);
  const { snapshotId, contentHash, ...entry } = workload;
  assert.equal(contentHash.length, 64);
  const insert = async (key, details, text) => {
    const claimId = await ingestField(
      db,
      {
        ...source,
        scope,
        sourceKey: key,
        url: source.url + key,
        semanticKey: key,
        ...details,
      },
      Buffer.from("<p>" + text + "</p>"),
      ["TEST"],
    );
    await reviewClaim(db, {
      claimId,
      decision: "approved",
      reviewedAt: "2025-12-12T00:00:00Z",
      role: "test",
      reason: "Synthetic",
    });
    return claimId;
  };
  const claim = await insert(
    "load",
    { workload, kind: "workload" },
    "TEST 1002.01 9001 SP2027 3 hours per week",
  );
  for (const id of ["withdrawn", "restricted", "unaffected"])
    await insert(id, {}, "TEST 1002.01");
  const { releaseId } = await publish(db, binding, 0);
  const items = async () =>
    (await searchKnowledge(db, { ...scope, term: "SP2027" })).items;
  assert.equal((await items()).length, 4);
  assert.equal(
    (await items()).find((item) => item.kind === "workload").weeklyHours,
    3,
  );
  for (const status of ["withdrawn", "restricted"]) {
    await recordFailure(db, {
      sourceKey: status,
      status,
      checkedAt: source.checkedAt,
    });
    await insert(status, {}, "TEST 1002.01");
  }
  const current = async () => (await buildManifest(db, binding)).manifest;
  const afterDenial = [
    (await items()).length,
    (await current()).members.length,
  ];
  const revise = (snapshotId, modifiedAt) =>
    saveDocument(db, {
      entry,
      snapshotId,
      modifiedAt,
      components: [{ id: "hours", html: "<p>12 hours per week</p>" }],
    });
  await revise(snapshotId, "2026-03-01T00:00:00Z");
  const changedHash = [
    (await items()).length,
    (await current()).members.length,
  ];
  await revise("50000000-1111-4111-8111-000000000010", "2026-03-02T00:00:00Z");
  const changedSnapshot = [
    (await items()).length,
    (await current()).members.length,
  ];
  assert.deepEqual(
    { afterDenial, changedHash, changedSnapshot },
    { afterDenial: [2, 2], changedHash: [1, 1], changedSnapshot: [1, 1] },
  );
  assert.equal(
    (await current()).exclusions.find((r) => r.claimId === claim).reason,
    "superseded",
  );
  assert.equal((await verifyRelease(db, releaseId)).members.length, 4);
});
