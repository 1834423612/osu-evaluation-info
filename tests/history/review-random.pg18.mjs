import test from "node:test";
import assert from "node:assert/strict";
import {
  isolatedReview,
  read,
  seedClaims,
  submit,
} from "./review-fixtures.mjs";
import { listHistoryReview } from "../../src/lib/history/review-store.ts";

const periods = ["1268", "1262", "1258"];
const values = Array.from({ length: 100 }, (_, i) => i + 1);
const code = (catalog) => "HXTEST " + catalog;
const spellings = (seed) => [5000 + seed + ".10", 5000 + seed + ".1"];
const physical = (row) => row.term + "/" + row.num;

// Each seed is a stand-alone three-term case. Reuse exact class numbers
// between terms, never within one term. Two instructors and two datasets
// per class must not double either evaluation or grade counts.
function scenario(seed) {
  let state = seed;
  function next() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state;
  }
  const [target, alias] = spellings(seed);
  const live = [];
  const history = [];
  const release = next() % 3 !== 0;
  for (const term of periods) {
    for (const n of [0, 1]) {
      const num = String(800000 + seed * 10 + n);
      const contested = n === 0 && term === "1268";
      const cancelled = term === "1262" && next() % 4 === 1;
      const inferred = term === "1262" && !cancelled && next() % 7 === 1;
      const doc = Number(term) * 1_000_000 + Number(num);
      const url =
        "https://foia.grades.llc/schools/osu/requests/" +
        doc.toString(16).padStart(8, "0");
      const withdrawals = next() % 4;
      const en = next() % 2;
      const counts = [14 - withdrawals - en, 0, null, 2, withdrawals, en];
      history.push({
        term,
        num,
        catalog: target,
        campus: "MNS",
        contested,
        cancelled,
        inferred,
        counts,
        doc,
        url,
        seed,
        disputed: contested && seed % 2 === 0,
      });
      live.push({
        term,
        num,
        catalog: contested ? alias : target,
        campus: "MNS",
      });
    }
  }
  live.push({
    term: "1268",
    num: String(800000 + seed * 10 + 2),
    catalog: alias,
    campus: "MNS",
  });
  return {
    seed,
    history,
    live,
    release,
    order: next(),
    key: physical(history[0]),
  };
}

// Public source URLs in this synthetic dataset identify physical keys
// one-to-one. No class-number exposure is needed in the reader.
function expected(sample) {
  const classes = new Map(sample.history.map((row) => [physical(row), row]));
  const claims = new Map(sample.live.map((row) => [physical(row), row]));
  const details = [];
  const series = [];
  const [target] = spellings(sample.seed);
  if (sample.release)
    claims.set(sample.key, { ...claims.get(sample.key), catalog: target });
  for (const term of periods) {
    const termRows = [...classes.values()].filter((r) => r.term === term);
    const rows = termRows.filter((r) => !r.contested || sample.release);
    const held = termRows.length !== rows.length;
    const evaluations = [...claims.values()].filter(
      (e) => e.term === term && e.catalog === target,
    );
    const sum = (i) => rows.reduce((n, r) => n + r.counts[i], 0);
    const sources = rows.map((r) => r.url).sort();
    details.push({
      term,
      identifiedSections: rows.length,
      gradeSections: rows.length,
      evalSections: held ? 0 : evaluations.length,
      catalogSections: held ? 0 : termRows.length,
      conflictedSections: held ? 1 : undefined,
      reportedTotal: 16 * rows.length,
      marks: { A: sum(0), B: 0, C: null, E: sum(3), W: sum(4), EN: sum(5) },
      sources,
    });
    if (!held && !rows.some((r) => r.cancelled || r.inferred)) {
      series.push({
        term,
        sources,
        sections: rows.length,
        reported: 16 * rows.length,
        bands: { A: sum(0), B: 0, C: null, D: null, E: sum(3) },
        withdrawals: sum(4),
        includesW: true,
        other: sum(5),
        otherLabels: sum(5) ? ["EN"] : [],
      });
    }
  }
  return { details, series, aliases: sample.release ? 1 : 2 };
}

async function seedHistory(db, cases) {
  const rows = cases.flatMap((c) => c.history);
  await seedClaims(
    db,
    cases.flatMap((c) => c.live),
  );
  const args = [JSON.stringify(rows)];
  await db.query(
    `INSERT INTO osu_history_dev.source(doc,kind,url,sha256,labels,batch_id)
      SELECT doc,'reported_all_marks',url,encode(sha256(convert_to(url,'UTF8')),'hex'),
        ARRAY['A','B','C','E','W','EN'],1
      FROM jsonb_to_recordset($1::jsonb) AS v(doc bigint,url text)`,
    args,
  );
  await db.query(
    `INSERT INTO osu_history_dev.section(strm,class_number,campus,subject,catalog,
      grade_doc,grade_total,counts,source_lines,batch_id,disputed,original_strm)
      SELECT term::int,num,'MNS','HXTEST',catalog,doc,16,counts,ARRAY[1],1,disputed,
        CASE WHEN inferred THEN 1258 END
      FROM jsonb_to_recordset($1::jsonb)
      AS v(term text,num text,catalog text,doc bigint,counts int[],disputed boolean,inferred boolean)`,
    args,
  );
  for (const term of periods) {
    await db.query(
      `WITH missing AS (
      INSERT INTO osu_catalog.sync_runs(id,status,terms,completed_at,expected_sections,fetched_hits)
      SELECT gen_random_uuid(),'complete',jsonb_build_array($1::text),now(),200,200
      WHERE NOT EXISTS (SELECT FROM osu_history_dev.catalog_heads WHERE term_code=$1)
      RETURNING id
    ) INSERT INTO osu_catalog.snapshot_versions(run_id,published_at) SELECT id,now() FROM missing`,
      [term],
    );
  }
  const published = await db.query(
    `INSERT INTO osu_catalog.section_snapshot_rows(
      term_code,class_number,course_id,offering_number,campus_code,subject,catalog_number,
      data,fetched_at,last_seen_run)
    SELECT term,num,seed::text,'1','MNS','HXTEST',catalog,
      jsonb_build_object('career','UGRD','classStatus',CASE WHEN cancelled THEN 'C' ELSE 'A' END),now(),run_id
    FROM jsonb_to_recordset($1::jsonb) AS v(term text,num text,catalog text,seed int,cancelled boolean)
    JOIN osu_history_dev.catalog_heads h ON h.term_code=v.term`,
    args,
  );
  assert.equal(published.rowCount, rows.length);
  await db.query("UPDATE osu_history_dev.publication SET revision=revision+1");
  const byKey = new Map(
    (await listHistoryReview(db)).items.map((i) => [i.key, i]),
  );
  const release = cases.filter((c) => c.release).map((c) => byKey.get(c.key));
  assert(release.length > 0 && release.length < cases.length);
  for (let i = 0; i < release.length; i += 50)
    await submit(db, "release", ...release.slice(i, i + 50));
}

function project(entry) {
  const {
    term,
    identifiedSections,
    gradeSections,
    evalSections,
    catalogSections,
    conflictedSections,
    reportedTotal,
    marks,
  } = entry;
  return {
    term,
    identifiedSections,
    gradeSections,
    evalSections,
    catalogSections,
    conflictedSections,
    reportedTotal,
    marks: { ...marks },
    sources: entry.sources
      .filter((s) => s.kind === "grade")
      .map((s) => s.url)
      .sort(),
  };
}

async function compareKeys(db, expectedKeys, actualKeys) {
  // EXCEPT ALL keeps duplicates visible, including repeats in both outputs.
  const { rows } = await db.query(
    `WITH expected AS (SELECT unnest($1::text[]) AS k),
      actual AS (SELECT unnest($2::text[]) AS k)
    (SELECT * FROM expected EXCEPT ALL SELECT * FROM actual) UNION ALL
    (SELECT * FROM actual EXCEPT ALL SELECT * FROM expected)`,
    [expectedKeys, actualKeys],
  );
  assert.deepEqual(rows, []);
}

test("PG18: 100 seeded physical-class controls, grades, cancellations and reordered requests", async () =>
  isolatedReview(async (db) => {
    const cases = values.map(scenario).sort((a, b) => a.order - b.order);
    await seedHistory(db, cases);
    const names = cases.flatMap((c) => spellings(c.seed).map(code));
    const card = async (codes, latestBefore = "1272") => {
      const result = await read(db, codes, { latestBefore });
      assert.deepEqual(
        result.courses.map((c) => c.code),
        [...new Set(codes)],
      );
      return new Map(result.courses.map((c) => [c.code, c]));
    };
    const first = await card(names);
    const reverse = await card(names.toReversed());
    const prior = await card(names, "1268");
    const duplicates = await card(names.slice(0, 100).flatMap((c) => [c, c]));
    const keys = [];
    const observed = [];
    const urls = new Map(
      cases.flatMap((c) => c.history.map((r) => [r.url, physical(r)])),
    );
    for (const c of cases) {
      const [target, alias] = spellings(c.seed).map(code);
      const label = "seed=" + c.seed;
      const expectedRows = expected(c);
      for (const name of [target, alias]) {
        assert.deepEqual(first.get(name), reverse.get(name), label);
        if (duplicates.has(name))
          assert.deepEqual(duplicates.get(name), first.get(name), label);
      }
      const { series, details, aliases } = expectedRows;
      const single = async (name) =>
        (await read(db, [name], { detail: true })).courses[0].observations;
      const actual = (await single(target)).map(project);
      assert.deepEqual(actual, details, label);
      for (const entry of details)
        for (const url of entry.sources)
          keys.push(target + "/" + urls.get(url));
      for (const entry of actual)
        for (const url of entry.sources)
          observed.push(target + "/" + urls.get(url));
      const old = await single(alias);
      assert.equal(old.length, 1, label);
      assert.equal(old[0].evalSections, aliases, label);
      assert.equal(old[0].reportedTotal, null, label);
      assert.equal(first.get(alias).gradeSummary, undefined, label);
      for (const [cards, eligible] of [
        [first, series],
        [prior, series.filter((e) => e.term < "1268")],
      ]) {
        const course = cards.get(target);
        assert.deepEqual(course.gradeSummary, eligible[0], label);
        assert.deepEqual(
          course.gradeSeries,
          eligible.length > 1 ? eligible : undefined,
          label,
        );
        if (course.gradeSeries)
          assert.deepEqual(course.gradeSeries[0], course.gradeSummary, label);
      }
    }
    await compareKeys(db, keys, observed);
  }));
