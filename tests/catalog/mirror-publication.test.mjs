import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

// Use only an isolated loopback cluster. Resolve the Next.js boundary to
// this connection so the production pool and application env stay untouched.
async function mirror(db) {
  const url = new URL("../../src/lib/catalog/mirror.ts", import.meta.url);
  const api =
    "data:text/javascript," +
    encodeURIComponent(`
    let pool;
    export const bind = value=>{pool=value;};
    export const isDatabaseConfigured = ()=>true;
    export const getDatabasePool = ()=>pool;
  `);
  const { bind } = await import(api);
  bind({ connect: async () => ({ query: db.query.bind(db), release() {} }) });
  const hooks = registerHooks({
    resolve(spec, ctx, next) {
      if (ctx.parentURL === url.href) {
        if (spec === "server-only")
          return { url: "data:text/javascript,", shortCircuit: true };
        if (spec === "@/lib/db") return { url: api, shortCircuit: true };
        if (spec.startsWith("./"))
          return { url: new URL(spec + ".ts", url).href, shortCircuit: true };
      }
      return next(spec, ctx);
    },
  });
  return import(url).finally(() => hooks.deregister());
}
test(
  "mirror publishing keeps campus-specific credits and snapshot identity across browsing and detail",
  {
    skip: process.env.CATALOG_LOCAL_BENCHMARK !== "1",
    timeout: 90000,
  },
  async (t) => {
    const { cluster } = await import("../../scripts/dev-db/cluster.mjs");
    const root = await mkdtemp(join(tmpdir(), "term-mirror-"));
    const server = await cluster(root);
    t.after(async () => {
      await server.stop();
      await rm(root, { recursive: true, force: true });
    });
    const { db } = await server.database();
    try {
      const { getCatalogCourseMirror, searchCatalogMirror } = await mirror(db);
      const run = randomUUID();
      await db.query(`
      CREATE SCHEMA osu_catalog;
      CREATE TABLE osu_catalog.sync_runs(id uuid,status text,completed_at timestamptz,terms jsonb);
      CREATE TABLE osu_catalog.snapshot_versions(run_id uuid,published_at timestamptz);
      CREATE TABLE osu_catalog.term_archives(term_code text,label text,source_status text,completed_at timestamptz);
      CREATE TABLE osu_catalog.course_snapshots(last_seen_run uuid,term_code text,campus_code text,course_id text,offering_number text,subject text,catalog_number text,data jsonb);
      CREATE TABLE osu_catalog.section_snapshots(last_seen_run uuid,term_code text,campus_code text,subject text,catalog_number text,class_number text,data jsonb);
      INSERT INTO osu_catalog.term_archives VALUES ('1272','Spring 2027','listed',now());
    `);
      await db.query(
        "INSERT INTO osu_catalog.sync_runs VALUES ($1,'complete',now(),'[\"1272\"]')",
        [run],
      );
      await db.query(
        "INSERT INTO osu_catalog.snapshot_versions VALUES ($1,now())",
        [run],
      );
      const locations = ["COL", "LMA", "MNS", "MRN", "NWK", "WST"];
      for (const [i, campus] of locations.entries()) {
        const courseId = String(5000 + i),
          classNumber = String(7000 + i);
        const data = {
          subject: "MATH",
          catalogNumber: "1151",
          courseId,
          offeringNumber: "1",
          campusCode: campus,
          title: "Calculus " + campus,
          minUnits: i + 1,
          maxUnits: i + 1,
        };
        await db.query(
          "INSERT INTO osu_catalog.course_snapshots VALUES ($1,'1272',$2,$3,'1','MATH','1151',$4)",
          [run, campus, courseId, data],
        );
        await db.query(
          "INSERT INTO osu_catalog.section_snapshots VALUES ($1,'1272',$2,'MATH','1151',$3,$4)",
          [
            run,
            campus,
            classNumber,
            { classNumber, termCode: "1272", courseId, secCampus: campus },
          ],
        );
      }
      const detail = (campus) =>
        getCatalogCourseMirror({
          term: "1272",
          subject: "MATH",
          catalog: "1151",
          campus,
        });
      const browse = () =>
        searchCatalogMirror({ term: "1272", campus: "all", limit: 12 }, null);
      await t.test(
        "an explicit all-campus search retains all six distinct records",
        async () => {
          const result = await browse();
          assert.equal(result.totalCourses, 6);
          assert.equal((await detail("all")).course.sections.length, 6);
          for (const [i, campus] of locations.entries()) {
            for (const entry of [
              result.courses.find((c) => c.campusCode === campus),
              (await detail(campus)).course,
            ]) {
              assert.equal(entry.campusCode, campus);
              assert.equal(entry.creditsMin, i + 1);
              assert.deepEqual(
                entry.sections.map((s) => s.campusCode),
                [campus],
              );
              assert.equal(entry.publication, run);
            }
          }
        },
      );
      await db.query(
        "DELETE FROM osu_catalog.course_snapshots WHERE campus_code='NWK'",
      );
      await t.test(
        "a section with no home metadata cannot borrow another campus's course",
        async () => {
          assert.equal((await detail("NWK")).course, null);
          const result = await browse();
          assert.equal(result.totalCourses, 5);
          assert.equal(result.totalItems, 5);
          assert(!result.courses.some((c) => c.campusCode === "NWK"));
          assert.equal((await detail("all")).course.sections.length, 5);
        },
      );
    } finally {
      await db.end();
    }
  },
);
