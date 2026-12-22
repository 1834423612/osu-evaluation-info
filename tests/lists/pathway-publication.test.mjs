import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  preparePathways,
  publishPathways,
  activatePathways,
  pathwayStatus,
} from "../../scripts/planning/pathway-publication.mjs";
import {
  pathwaySource,
  pathwayIndex,
  readPathway,
} from "../../scripts/planning/pathway-fixture.mjs";
import { pathwayReader } from "../../src/lib/lists/pathway-database.ts";
import { planningTable } from "../../src/lib/planning/namespace.ts";

test("reject incomplete, inconsistent or unsafe publications before writing", () => {
  for (const change of [
    ({ catalog }) => delete catalog["MATH 1131"],
    ({ index }) => index.push(index[0]),
    ({ programs }) => programs["FINANCE-BS"].sources.push("javascript:bad"),
    ({ programs }) => (programs["FINANCE-BS"].variants[0].counts.error = 1),
    ({ transfers }) => delete transfers.sections["ACCTMIS 2200"],
    ({ transfers }) => (transfers.guides["MATH 1151"][0].url = "data:bad"),
  ]) {
    const input = structuredClone(pathwaySource);
    change(input);
    assert.throws(() => preparePathways(input));
  }
});

test("a single release serves index, ordered schedules and public course and transfer evidence", async () => {
  const db = new PGlite();
  try {
    const reader = pathwayReader(db);
    await assert.rejects(reader.index());
    assert.equal((await pathwayStatus(db)).active, null);
    const first = preparePathways(pathwaySource);
    await publishPathways(db, first, null);
    await publishPathways(db, first, first.release);
    const status = await pathwayStatus(db);
    assert.equal(status.releases.length, 1);
    assert.deepEqual(await reader.index(), {
      release: first.release,
      programs: pathwayIndex,
    });
    for (const p of pathwayIndex) {
      const loaded = await reader.major(p.code);
      assert.equal(loaded.release, first.release);
      assert.deepEqual(loaded.program, readPathway(p.code));
      assert.deepEqual(
        Object.keys(loaded.program.base),
        Object.keys(readPathway(p.code).base),
      );
    }
    assert.equal((await reader.major("MISSING-BS")).program, null);
    const math = await reader.course("MATH 1151");
    const metadata = await reader.courses([]);
    assert.deepEqual(metadata.catalog, {});
    assert.deepEqual(metadata.meta, math.meta);
    const batch = await reader.courses([
      "MATH 1151",
      "MISSING 1234",
      "ENGLISH 1110",
      "MATH 1151",
    ]);
    assert.equal(batch.release, first.release);
    assert.deepEqual(Object.keys(batch.catalog), ["MATH 1151"]);
    assert.deepEqual(Object.keys(batch.transfers.guides).sort(), [
      "ENGLISH 1110",
      "MATH 1151",
    ]);
    assert.deepEqual(batch.transfers.sections, {});
    assert.deepEqual(math.course, pathwaySource.catalog["MATH 1151"]);
    assert.equal(math.transfers.guides["MATH 1151"].length, 6);
    assert.equal(
      (await reader.course("ENGLISH 1110.01")).transfers.guides[
        "ENGLISH 1110.01"
      ][0].target,
      "ENGLISH 1110",
    );
    assert.equal((await reader.course("MISSING 1234")).course, null);
    const changed = structuredClone(pathwaySource);
    changed.catalog["MATH 1151"].metrics = [];
    const second = preparePathways(changed);
    assert.notEqual(second.release, first.release);
    await assert.rejects(publishPathways(db, second, null), /changed/);
    assert.equal((await pathwayStatus(db)).releases.length, 1);
    await publishPathways(db, second, first.release);
    assert.deepEqual((await reader.course("MATH 1151")).course.metrics, []);
    await assert.rejects(activatePathways(db, "f".repeat(64), second.release));
    assert.equal((await reader.index()).release, second.release);
    await activatePathways(db, first.release, second.release);
    assert.deepEqual(await reader.course("MATH 1151"), math);
    // A damaged retained version must never replace the working release.
    await db.query(
      `DELETE FROM ${planningTable("pathway_course")} WHERE release=$1 AND code=$2`,
      [second.release, "MATH 1151"],
    );
    await assert.rejects(
      activatePathways(db, second.release, first.release),
      /integrity check/,
    );
    assert.deepEqual(await reader.course("MATH 1151"), math);
  } finally {
    await db.close();
  }
});
