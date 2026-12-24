import { syntheticArchive } from "../../../tests/planning/knowledge/hints.mjs";
import {
  bindKnowledge,
  knowledgeHints,
} from "../../../src/lib/planning/knowledge.ts";
import { readKnowledge } from "../../../src/lib/planning/knowledge-http.ts";
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile, realpath } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import {
  planningSchema,
  planningTable as t,
} from "../../../src/lib/planning/namespace.ts";
import { searchKnowledge } from "../../../src/lib/planning/knowledge-http.ts";
import { knowledgeSchemaSql } from "./schema.mjs";
import {
  buildManifest,
  ingestField,
  publish,
  reviewClaim,
  rollback,
  verifyRelease,
} from "./release.mjs";

export async function initialize(db) {
  const knowledge = await knowledgeSchemaSql();
  const sql = (
    await readFile(
      new URL("../../../db/schemas/planning.sql", import.meta.url),
      "utf8",
    )
  ).replaceAll("osu_planning", planningSchema());
  if (db.exec) await db.exec(sql + knowledge);
  else await db.query(sql + knowledge);
}

export async function exercise(db) {
  const { scope, source, binding, expression } = JSON.parse(
    await readFile(
      new URL(
        "../../../tests/planning/knowledge/registry.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const field = (overrides = {}, text = expression) =>
    ingestField(
      db,
      { ...source, scope, ...overrides },
      Buffer.from("<p>" + text + "</p>"),
      ["TEST"],
    );
  const approve = (
    claimId,
    decision = "approved",
    reviewedAt = "2025-12-12T00:00:00Z",
  ) =>
    reviewClaim(db, {
      claimId,
      decision,
      reason: "Synthetic fixture only",
      role: "internal-test",
      reviewedAt,
    });
  const initial = await field();
  assert.equal(await field(), initial);
  const v2 = await field({ adapter: "synthetic-v2" });
  assert.notEqual(v2, initial);
  await initialize(db);
  await approve(initial);
  const mirror = (i) => ({ sourceKey: "mirror-" + i, url: source.url + i });
  for (const i of [2, 3]) await approve(await field(mirror(i)));
  const conflictA = {
    ...mirror(4),
    course: "TEST 2001",
    semanticKey: "SYNTHETIC.slot-8",
  };
  await approve(await field(conflictA));
  await approve(await field({ ...conflictA, ...mirror(5) }, "TEST 1004"));
  const archived = await syntheticArchive(db);
  await approve(
    await field(
      {
        ...mirror(10),
        kind: "example_sequence",
        semanticKey: "SYNTHETIC.sequence",
      },
      "TEST 1002.01 BEFORE TEST 3001",
    ),
  );
  const workload = {
    ...mirror(11),
    kind: "workload",
    semanticKey: "SYNTHETIC.hours",
    workload: archived,
  };
  await assert.rejects(
    field(workload, "TEST 1002.01 9002 SP2027 3 hours per week"),
    /workload/,
  );
  await approve(
    await field(workload, "TEST 1002.01 9001 SP2027 3 hours per week"),
  );
  const { manifest, releaseId } = await buildManifest(db, binding);
  assert.equal((await buildManifest(db, binding)).releaseId, releaseId);
  const reasons = manifest.exclusions.map((x) => x.reason);
  assert.equal(reasons.filter((r) => r === "mirror").length, 2);
  assert.equal(reasons.filter((r) => r === "conflict").length, 2);
  assert.ok(reasons.includes("pending"));
  assert.equal(manifest.members.length, 3);
  const active = async () =>
    (await db.query("SELECT * FROM " + t("knowledge_active"))).rows[0];
  const first = await publish(db, binding, 0);
  assert.deepEqual(await publish(db, binding, 0), first);
  assert.equal(first.releaseId, releaseId);
  const filters = {
    ...scope,
    term: "SP2027",
    course: source.course,
    keyword: "学位",
  };
  const lookup = (delta) => searchKnowledge(db, { ...filters, ...delta });
  const request = new Request(
    "http://localhost/api/planning/knowledge?" +
      new URLSearchParams({ ...scope, term: "SP2027" }),
  );
  const response = await readKnowledge(request, (input) =>
    searchKnowledge(db, input),
  );
  assert.equal(response.status, 200);
  const expected = {
    referenceEdition: binding.referenceEdition,
    catalogPublication: binding.catalogPublication,
    knowledgeRelease: releaseId,
    scope,
    term: "SP2027",
  };
  const bound = await bindKnowledge(expected, async () => [
    await response.json(),
  ]);
  const hints = knowledgeHints(bound.items[0], expected);
  assert.equal(
    hints.find((item) => item.kind === "example_sequence").before,
    "TEST 3001",
  );
  assert.equal(hints.find((item) => item.kind === "workload").weeklyHours, 3);
  assert.equal(
    hints.find((item) => item.kind === "workload").classNumber,
    "9001",
  );
  assert.equal(
    hints.filter((item) => item.kind === "conflict" && item.status === "review")
      .length,
    2,
  );
  const one = await lookup({});
  assert.equal(one.items.length, 1);
  assert.ok(!JSON.stringify(one).includes("internal-test"));
  assert.equal(
    (await lookup({ keyword: "degree requirement" })).items[0].claim,
    one.items[0].claim,
  );
  for (const delta of [
    { version: "V2" },
    { term: "AU2027" },
    { course: "TEST 1002.02" },
    { career: "GRAD" },
    ...["COL", "LMA", "MRN", "NWK", "WST"].map((campus) => ({ campus })),
  ])
    assert.deepEqual((await lookup(delta)).items, []);
  const extra = await field(
    { ...mirror(6), semanticKey: "SYNTHETIC.slot-9", course: "TEST 1002.02" },
    "TEST 1005",
  );
  await approve(extra);
  const next = { ...binding, previous: releaseId };
  // Fail after actual writes inside the real transaction. No production mutation flags.
  const stages = [
    "knowledge_release",
    "knowledge_member",
    "knowledge_active",
    "knowledge_activation",
  ];
  for (const table of stages) {
    const inject = (query) => async (sql, params) => {
      const rows = await query(sql, params);
      if (/^(?:INSERT|UPDATE)/.test(sql) && sql.includes(t(table)))
        throw Error("Crash " + table);
      return rows;
    };
    const broken = db.transaction
      ? {
          transaction: (run) =>
            db.transaction((tx) => run({ query: inject(tx.query.bind(tx)) })),
        }
      : { query: inject(db.query.bind(db)) };
    await assert.rejects(
      publish(broken, next, 1),
      new RegExp("Crash " + table),
    );
    assert.equal((await active()).revision, 1);
    assert.equal(
      (
        await db.query(
          "SELECT COUNT(*)::int AS n FROM " + t("knowledge_release"),
        )
      ).rows[0].n,
      1,
    );
  }
  const second = await publish(db, next, 1);
  assert.equal(second.revision, 2);
  await assert.rejects(
    publish(db, { ...next, catalogPublication: "other" }, 1),
    /Stale/,
  );
  assert.equal(await lookup({ release: releaseId }), null);
  assert.equal(await rollback(db, releaseId, 2, binding, "fixture"), 3);
  assert.equal((await lookup({})).knowledgeRelease, releaseId);
  await approve(extra, "revoked", "2025-12-31T00:00:00Z");
  assert.ok(
    (await buildManifest(db, next)).manifest.exclusions.some(
      (item) => item.reason === "revoked",
    ),
  );
  await assert.rejects(
    field(mirror(7), "TEST 1001 *except first-year"),
    /review/,
  );
  await assert.rejects(
    field(mirror(8), "TEST 1001<script>Private</script>"),
    /Restricted/,
  );
  const changed = await field(
    {
      ...mirror(6),
      semanticKey: "SYNTHETIC.slot-9",
      course: "TEST 1002.02",
      checkedAt: "2025-12-30T00:00:00Z",
    },
    "TEST 1006",
  );
  assert.ok(
    (await buildManifest(db, next)).manifest.exclusions.some(
      (item) => item.claimId === changed && item.reason === "pending",
    ),
  );
  await verifyRelease(db, releaseId);
  return {
    integrity: true,
    crashPoints: stages.length,
    releaseId,
    rollback: true,
    conflicts: 1,
    duplicateVotes: 0,
    crossVersion: false,
  };
}

export async function rehearse() {
  const db = new PGlite();
  try {
    await initialize(db);
    const result = await exercise(db);
    const dump = await db.dumpDataDir("gzip");
    const restored = new PGlite({ loadDataDir: dump });
    try {
      await verifyRelease(restored, result.releaseId);
      await restored.query(
        "UPDATE " + t("evidence_span") + " SET locator='{}'",
      );
      await assert.rejects(
        verifyRelease(restored, result.releaseId),
        /Damaged/,
      );
      await restored.query("DELETE FROM " + t("source_asset"));
      await assert.rejects(
        verifyRelease(restored, result.releaseId),
        /Missing/,
      );
      return { ...result, corruptRejected: true };
    } finally {
      await restored.close();
    }
  } finally {
    await db.close();
  }
}

export async function externalFolder(value) {
  if (!value) throw Error("An external output folder is required");
  const repo = await realpath(new URL("../../../", import.meta.url));
  const outside = (path) => {
    if (path === repo || path.startsWith(repo + sep))
      throw Error("Use an external folder");
  };
  outside(resolve(value));
  await mkdir(value, { recursive: true, mode: 0o700 });
  const folder = await realpath(value);
  outside(folder);
  return folder;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const { values } = parseArgs({
    options: {
      "local-ephemeral": { type: "boolean" },
      out: { type: "string" },
    },
  });
  if (!values["local-ephemeral"]) throw Error("Use --local-ephemeral");
  const out = await externalFolder(values.out);
  const report = await rehearse();
  await writeFile(
    resolve(out, "summary.json"),
    JSON.stringify(report, null, 2) + "\n",
    { flag: "wx" },
  );
  console.log(JSON.stringify(report));
}
