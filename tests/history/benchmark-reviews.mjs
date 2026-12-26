import assert from "node:assert/strict";
import { seedClaims, submit, journal } from "./review-fixtures.mjs";
import { reviewCase } from "../../src/lib/history/review.ts";
import { reviewSql } from "../../src/lib/history/review-query.ts";

const claims = Array.from({ length: 200 }, (_, i) => ({
  term: "1268",
  num: String(9900001 + i),
  catalog: 7000 + i + ".1",
  campus: "MNS",
}));

// Seed only the history and evaluation base tables. The reader still resolves
// claims through the real active_evaluations and published_sections views.
export async function reviewCases(pool) {
  await pool.query(`
 INSERT INTO osu_eval.subject(code,display_name) VALUES ('HXTEST','Synthetic');
 INSERT INTO osu_history_dev.batch(name,manifest,summary) VALUES('review-load',repeat('a',64),'{}');
 INSERT INTO osu_history_dev.source(doc,kind,url,sha256,labels,batch_id)
 SELECT 99019901123,'A_E_only','https://foia.grades.llc/schools/osu/requests/c995479e',
 repeat('d',64),ARRAY['A','E'],id FROM osu_history_dev.batch WHERE name='review-load';
 INSERT INTO osu_history_dev.section(strm,class_number,campus,subject,catalog,grade_doc,grade_total,counts,source_lines,batch_id,disputed)
 SELECT 1268,(9900001+i)::text,'MNS','HXTEST',(7000+i)||'.10',99019901123,16,ARRAY[14,2],ARRAY[i+1],id,true
 FROM osu_history_dev.batch CROSS JOIN generate_series(0,199) i WHERE name='review-load';
 INSERT INTO ${journal}(case_key,digest,decision,actor,note)
 SELECT '1268/8'||i,repeat('a',64),'hold','fixture','Synthetic historical event' FROM generate_series(1,50000) i;
 UPDATE osu_history_dev.publication SET revision=revision+1;`);
  await seedClaims(pool, claims);
  await pool.query("ANALYZE");
  const keys = claims.map((c) => c.term + "/" + c.num);
  const all = (
    await pool.query(reviewSql("osu_history_dev", true), [keys])
  ).rows.map((row) => reviewCase(row));
  assert.equal(all.filter((c) => c.eligible).length, 200);
  const cases = [];
  for (const size of [0, 1, 50, 200]) {
    for (const percent of size < 2 ? (size ? [0, 100] : [0]) : [0, 10, 100]) {
      const depth = [1, 10, 100][cases.length % 3];
      const visible = (size * percent) / 100;
      const slice = all.slice(0, size);
      const codes = all.map((c, i) =>
        i < size ? c.code : "HXTEST " + (8000 + i),
      );
      cases.push({
        name: "review-" + size + "-pct" + percent + "-events" + depth,
        query: { campus: "MNS", latestBefore: "1272", codes },
        visible,
        async setup() {
          await pool.query(
            "DELETE FROM " + journal + " WHERE case_key=ANY($1::text[])",
            [keys],
          );
          // Filler rows never authorize any disclosure. Every final event, including
          // every release, is committed through the regular transactional writer.
          if (depth > 1 && size)
            await pool.query(
              `INSERT INTO ${journal}(case_key,digest,decision,actor,note)
 SELECT k,repeat('d',64),'hold','fixture','Synthetic older hold' FROM unnest($1::text[]) k CROSS JOIN generate_series(1,$2::int)`,
              [slice.map((c) => c.key), depth - 1],
            );
          const revisions = new Map(
            (
              await pool.query(
                "SELECT case_key,max(id)::text id FROM " +
                  journal +
                  " WHERE case_key=ANY($1::text[]) GROUP BY 1",
                [keys],
              )
            ).rows.map((row) => [row.case_key, row.id]),
          );
          const entries = slice.map((c) => ({
            ...c,
            revision: revisions.get(c.key) ?? "0",
          }));
          for (const [batch, decision] of [
            [entries.slice(0, visible), "release"],
            [entries.slice(visible), "hold"],
          ]) {
            for (let i = 0; i < batch.length; i += 50)
              await submit(pool, decision, ...batch.slice(i, i + 50));
          }
          await pool.query("ANALYZE " + journal);
          const { rows } = await pool.query(
            "SELECT count(*)::int n FROM " +
              journal +
              " WHERE case_key=ANY($1::text[])",
            [keys],
          );
          assert.equal(rows[0].n, size * depth);
        },
      });
    }
  }
  return cases;
}

// Hold five snapshots behind the metadata query. The sixth pooled connection
// can still revoke a release and publish a synthetic revision. After draining
// the old readers, the same cache domain must immediately see that revocation.
export async function changeDuringRead(
  pool,
  builds,
  db,
  observe,
  record,
  scenario,
) {
  assert.equal(scenario.visible, 200);
  const key = "1268/" + claims[0].num;
  for (const driver of builds) {
    await scenario.setup();
    const ready = Promise.withResolvers(),
      resume = Promise.withResolvers();
    let remaining = 5;
    const domain = db.domain(async () => {
      if (--remaining === 0) ready.resolve();
      await resume.promise;
    });
    const read = async (test, mode) => {
      const { row } = await observe(driver, db, domain, test, {
        mode,
        round: 1,
        warmup: false,
      });
      record(row);
    };
    const readers = Array.from({ length: remaining }, () =>
      read(scenario, "snapshot"),
    );
    const timer = setTimeout(
      () => ready.reject(Error("snapshot barrier timeout")),
      15000,
    );
    const changed = { ...scenario, name: "after-hold", visible: 199 };
    try {
      await ready.promise;
      const { rows } = await pool.query(
        "SELECT case_key key,digest,id::text revision FROM " +
          journal +
          " WHERE case_key=$1 ORDER BY id DESC LIMIT 1",
        [key],
      );
      await submit(pool, "hold", rows[0]);
      await pool.query(
        "UPDATE osu_history_dev.publication SET revision=revision+1",
      );
      const { row } = await observe(driver, db, db.domain(), changed, {
        mode: "cold",
        round: 1,
        warmup: false,
      });
      record(row);
    } finally {
      clearTimeout(timer);
      resume.resolve();
      await Promise.all(readers);
    }
    await read(changed, "cold");
    await read(changed, "hot");
  }
}
