import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { pathwaySource } from "../../scripts/planning/pathway-fixture.mjs";
import { prepareSubstitutions } from "../../scripts/planning/substitution-publication.mjs";
import {
  preparePathways,
  publishPathways,
  activatePathways,
  pathwayStatus,
} from "../../scripts/planning/pathway-publication.mjs";
import { readSubstitutions } from "../../src/lib/lists/substitution-database.ts";
import { substitutionQuery } from "../../src/lib/lists/substitution-schema.ts";
import { planningTable } from "../../src/lib/planning/namespace.ts";

test("Options use the active immutable database publication and roll back to 2.6", async () => {
  const old = preparePathways(pathwaySource),
    next = prepareSubstitutions(pathwaySource);
  const db = new PGlite();
  const read = (extra = {}) =>
    readSubstitutions(
      db,
      substitutionQuery.parse({ major: "INFOSYS-BS", ...extra }),
    );
  try {
    await publishPathways(db, old, null);
    // Model an installation without the new table.
    await db.exec("DROP TABLE " + planningTable("pathway_substitution"));
    await activatePathways(db, old.release, old.release);
    await assert.rejects(read());
    await publishPathways(db, next, old.release);
    await publishPathways(db, next, next.release);
    assert.equal((await pathwayStatus(db)).releases.length, 2);
    const row = await read({ course: "MATH 1151" });
    assert.equal(row.release, next.release);
    const calculus = row.catalog["MATH 1131"];
    assert(calculus.metrics.some((m) => m.instrument === "SSLE"));
    assert.deepEqual(
      calculus.metrics,
      pathwaySource.catalog["MATH 1131"].metrics,
    );
    assert.deepEqual(calculus.peer, pathwaySource.catalog["MATH 1131"].peer);
    const regional = await read({ course: "MATH 1151", campus: "MNS" });
    assert.deepEqual(regional.options[0].referenceCampuses, ["MNS"]);
    assert.deepEqual(regional.catalog["MATH 1131"].metrics, []);
    assert.equal(regional.catalog["MATH 1131"].peer, undefined);
    assert.deepEqual(row, (await read()).results["MATH 1151"]);
    assert.equal(await read({ major: "NOPE-BS" }), null);
    assert.equal(await read({ variant: "unknown" }), null);
    assert.equal(await read({ course: "MATH 9999" }), null);
    await activatePathways(db, old.release, next.release);
    await assert.rejects(read());
    await activatePathways(db, next.release, old.release);
    assert.equal((await read()).release, next.release);
    await activatePathways(db, old.release, next.release);
    await db.query(
      `UPDATE ${planningTable("pathway_substitution")} SET data='{}' WHERE release=$1`,
      [next.release],
    );
    await assert.rejects(
      activatePathways(db, next.release, old.release),
      /integrity/,
    );
    assert.equal((await pathwayStatus(db)).active, old.release);
  } finally {
    await db.close();
  }
});

test("Only well-formed published pathway queries are accepted", () => {
  for (const bad of [
    { term: "1268" },
    { course: "invalid" },
    { campus: "XXX" },
    { entry: 2035 },
    { variant: "../standard" },
    { extra: "1" },
    { term: "1235", course: "MATH 1151" },
  ])
    assert(
      !substitutionQuery.safeParse({ major: "INFOSYS-BS", ...bad }).success,
    );
});
