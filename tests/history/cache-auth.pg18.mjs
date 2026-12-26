import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import pg from "pg";
import { startSandbox } from "../../scripts/dev-db/start.mjs";
import { validateSandbox } from "../../scripts/dev-db/environment.mjs";
import { readOfferingHistory as read } from "../../src/lib/history/reader.ts";
import { factsSql } from "../../src/lib/history/history-sql.ts";

const card = {
  campus: "MNS",
  codes: ["CHECK 7110", "CHECK 7110"],
  latestBefore: "1272",
};
const detail = { campus: card.campus, codes: card.codes, detail: true };
const schema = "osu_history_dev";
const roles = ["reader_a", "reader_b", "reader_group"];
const setup = `
SET search_path=osu_history_dev,pg_catalog;
INSERT INTO batch(name,manifest,summary) VALUES ('access',repeat('a',64),'{}');
INSERT INTO source(doc,kind,url,sha256,labels,batch_id)
SELECT 2901,'A_E_only','https://foia.grades.llc/schools/osu/requests/c995479e',repeat('b',64),ARRAY['A','E'],id FROM batch;
INSERT INTO section(strm,class_number,campus,subject,catalog,grade_doc,grade_total,counts,source_lines,batch_id)
SELECT t,'090000001','MNS','CHECK','7110',2901,12,ARRAY[10,2],ARRAY[5],id FROM batch CROSS JOIN (VALUES (1268),(1258)) AS terms(t);
INSERT INTO title(campus,subject,catalog,strm,title,url,digest,locator,batch_id)
SELECT 'MNS','CHECK','7110',1268,'Test title','https://registrar.osu.edu/media/abc/1.pdf',repeat('a',64),'3',id FROM batch;
UPDATE publication SET revision=revision+1;
RESET search_path;
CREATE ROLE reader_a NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
CREATE ROLE reader_b NOLOGIN NOSUPERUSER NOBYPASSRLS INHERIT;
CREATE ROLE reader_group NOLOGIN;
GRANT reader_group TO reader_a,reader_b;
GRANT USAGE ON SCHEMA osu_history_dev,osu_catalog TO reader_a,reader_group;
GRANT SELECT ON ALL TABLES IN SCHEMA osu_history_dev,osu_catalog TO reader_a,reader_group`;

test("each projection read uses the snapshot's effective ACL and row policies", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "waho-reader-"));
  const sb = await startSandbox({ root, referenceDump: "" });

  validateSandbox(sb.env);
  const pools = [1, 2].map(
    () => new pg.Pool({ connectionString: sb.env.DATABASE_URL, max: 1 }),
  );
  const [pool, owner] = pools;
  t.after(async () => {
    try {
      await Promise.all(pools.map((p) => p.end()));
    } finally {
      await sb.stop();
    }
  });
  const sql = (text) => owner.query(text);
  await sql(setup);
  const as = (r) => pool.query("SET ROLE " + r);
  await as(roles[0]);
  assert.deepEqual(
    (
      await pool.query(
        "SELECT rolsuper,rolbypassrls,rolinherit FROM pg_roles WHERE rolname=current_user",
      )
    ).rows,
    [{ rolsuper: false, rolbypassrls: false, rolinherit: false }],
  );
  const fresh = () => ({ connect: () => pool.connect() });
  let calls = 0;
  const tracked = {
    async connect() {
      const c = await pool.connect();
      return {
        release: () => c.release(),
        query(s, ...args) {
          if (s.includes("hits AS")) calls++;
          return c.query(s, ...args);
        },
      };
    },
  };
  const get = (q = card) => read(tracked, q);
  const warm = await get();
  const full = await get(detail);
  assert.equal(full.courses[0].observations[0].historyTitle, "Test title");
  assert.equal(warm.courses[0].gradeSummary.reported, 12);
  await t.test(
    "A → B (inherited) → A share public version but not cached facts",
    async () => {
      calls = 0;
      for (const [role, n] of [
        ["reader_a", 0],
        ["reader_b", 1],
        ["reader_b", 1],
        ["reader_a", 1],
      ]) {
        await as(role);
        const result = await get();
        assert.deepEqual(result, warm);
        assert.doesNotMatch(
          JSON.stringify(result),
          /cache_role|cache_ok|reader_[ab]/,
        );
        assert.equal(calls, n);
      }
      assert.deepEqual(await read(fresh(), card), warm);
    },
  );
  await as("reader_a");
  for (const [rel, column, q] of [
    ["source", "doc", card],
    ["enrollment", "campus", card],
    ["title", "campus", detail],
    ["section", "class_number", card],
    ["publication", null, card],
  ])
    await t.test("effective grant on " + rel, async () => {
      const previous = await get(q);
      const table = schema + "." + rel;
      try {
        await sql("REVOKE SELECT ON " + table + " FROM reader_a");
        for (const client of [tracked, fresh()])
          await assert.rejects(read(client, q), { code: "42501" });
        if (column) {
          await sql(
            "GRANT SELECT(" + column + ") ON " + table + " TO reader_a",
          );
          const results = await Promise.allSettled([get(q), read(fresh(), q)]);
          assert.deepEqual(
            results.map((x) => x.reason?.code),
            ["42501", "42501"],
          );
        }
      } finally {
        await sql("GRANT SELECT ON " + table + " TO reader_a");
        assert.deepEqual(await get(q), previous);
      }
    });
  await t.test(
    "legitimate column-only grants must read facts on every request",
    async () => {
      const columns = "doc,url,labels,eari_check";
      try {
        await sql(
          "REVOKE SELECT ON osu_history_dev.source FROM reader_a;GRANT SELECT(" +
            columns +
            ") ON osu_history_dev.source TO reader_a",
        );
        calls = 0;
        for (let i = 0; i < 2; i++) assert.deepEqual(await get(), warm);
        assert.equal(calls, 2);
      } finally {
        await sql("GRANT SELECT ON osu_history_dev.source TO reader_a");
      }
    },
  );
  for (const rel of ["source", "section", "title", "enrollment"])
    await t.test("policy changes on " + rel, async () => {
      const q = rel === "title" ? detail : card;
      const table = schema + "." + rel;
      const normal = await get(q);
      try {
        await sql("ALTER TABLE " + table + " ENABLE ROW LEVEL SECURITY");
        calls = 0;
        const hidden = await get(q);
        assert.deepEqual(hidden, await read(fresh(), q));
        if (rel !== "enrollment") assert.notDeepEqual(hidden, normal);
        await sql(
          "CREATE POLICY allowed ON " +
            table +
            " FOR SELECT TO reader_a USING(true)",
        );
        assert.deepEqual(await get(q), normal);
        await sql("ALTER POLICY allowed ON " + table + " USING(false)");
        assert.deepEqual(await get(q), hidden);
        assert.equal(calls, 3);
      } finally {
        await sql(
          "ALTER TABLE " +
            table +
            " DISABLE ROW LEVEL SECURITY;DROP POLICY IF EXISTS allowed ON " +
            table,
        );
        assert.deepEqual(await get(q), normal);
      }
    });
  await t.test("facts dependencies remain guarded", () => {
    const tables = new Set();
    for (const flags of [
      [true, false, true],
      [false, true, false],
      [false, false, false],
    ])
      for (const [, name] of factsSql(schema, ...flags).matchAll(
        /osu_history_dev\.(\w+)/g,
      ))
        tables.add(name);
    assert.deepEqual([...tables].sort(), [
      "enrollment",
      "section",
      "source",
      "title",
    ]);
  });
  await t.test(
    "the whole result graph is private on first and repeat reads",
    async () => {
      for (const q of [detail, card]) {
        const c = fresh();
        const expected = await read(fresh(), q);
        for (let i = 0; i < 2; i++) {
          const result = await read(c, q);
          assert.deepEqual(result, expected);
          const course = result.courses[0];
          const o = course.observations[0];
          o.sources[0].url = "changed";
          if (q.detail) {
            o.locators.push("X");
            o.marks.A = 555;
          } else {
            course.gradeSummary.reported = 555;
            for (const g of course.gradeSeries) {
              g.bands.E = 99;
              g.sources.pop();
              g.otherLabels.push("EN");
            }
          }
          assert.deepEqual(await read(c, q), expected);
        }
      }
    },
  );
  await t.test(
    "version binds the ordered term → archive mapping across campuses",
    async () => {
      await sql(`ALTER VIEW osu_catalog.term_archives RENAME TO unchanged_archives;
      CREATE TABLE osu_catalog.term_archives(term_code text,run_id uuid);
      INSERT INTO osu_catalog.term_archives VALUES ('1258','00000000-0000-0000-0000-000000000001');
      GRANT SELECT ON osu_catalog.term_archives TO reader_a`);
      const first = await get();
      await sql("UPDATE osu_catalog.term_archives SET term_code='1268'");
      const moved = await get();
      assert.notEqual(first.version, moved.version);
      assert.deepEqual(first.courses, moved.courses);
      assert.equal(
        moved.version,
        (await get({ ...card, campus: "MRN" })).version,
      );
    },
  );

  await t.test(
    "abort in the checkout queue must not begin a read or seed the cache",
    async () => {
      const c = await pool.connect();
      const controller = new AbortController();
      const queued = read(pool, card, controller.signal);
      assert.equal(pool.waitingCount, 1);
      controller.abort();
      c.release();
      await assert.rejects(queued, { name: "AbortError" });
      assert.equal((await pool.query("SELECT 1 ok")).rows[0].ok, 1);
      assert.equal(pool.waitingCount, 0);
      assert.deepEqual((await read(pool, card)).courses, warm.courses);
    },
  );
  await t.test("failed reads never fill the shared projection", async () => {
    const isolated = fresh();
    let n = 0;
    const barrier = Promise.withResolvers(),
      resume = Promise.withResolvers();
    const controller = new AbortController();
    const actual = isolated.connect;
    isolated.connect = async () => {
      const client = await actual();
      return {
        release: (bad) => client.release(bad),
        async query(text, args) {
          const r = await client.query(text, args);
          if (text.includes("hits AS") && ++n === 1) {
            barrier.resolve();
            await resume.promise;
          }
          return r;
        },
      };
    };
    const before = read(isolated, card, controller.signal);
    await Promise.race([
      barrier.promise,
      before.then(() => assert.fail("missing facts")),
    ]);
    controller.abort();
    resume.resolve();
    await assert.rejects(before, { name: "AbortError" });
    assert.deepEqual((await read(isolated, card)).courses, warm.courses);
    assert.equal(n, 2);
  });
  assert.equal(pool.idleCount, 1);
});
