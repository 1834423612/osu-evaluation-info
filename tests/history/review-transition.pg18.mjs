import assert from "node:assert/strict";
import test from "node:test";
import { channel } from "node:diagnostics_channel";
import { latest } from "../../src/lib/planning/reference-offerings.ts";
import {
  intercept,
  isolatedReview,
  item,
  journal,
  read,
  seedClaims,
  submit,
} from "./review-fixtures.mjs";

const a = "HXTEST 7000.1";
const b = "HXTEST 7000.10";
const other = "HXTEST 7100.50";
const normal = "HXTEST 0110.02H";
const key = "1268/010101";
const second = "1268/010102";
const opts = { latestBefore: "1272" };
const both = (db, signal) => read(db, [a, b, normal], opts, signal);
const detail = async (db, code) =>
  (await read(db, [code], { detail: true })).courses[0].observations;
const released = (result, visible) => {
  const rows = new Map(result.courses.map((c) => [c.code, c]));
  assert.equal(rows.get(a)?.gradeSummary, undefined);
  assert.equal(rows.get(b)?.gradeSummary?.reported, visible ? 16 : undefined);
  if (rows.has(normal))
    assert.equal(rows.get(normal).gradeSummary.reported, 23);
  assert.doesNotMatch(
    JSON.stringify(result),
    /synthetic-reviewer|Checked both term|010101|digest|decision|events/,
  );
};

const claim = `INSERT INTO osu_catalog.section_snapshot_rows(term_code,class_number,course_id,offering_number,
      campus_code,subject,catalog_number,data,fetched_at,last_seen_run)
    SELECT term_code,'010101','21','3','MNS','HXTEST','7000.10','{"career":"UGRD"}',now(),run_id
    FROM osu_history_dev.catalog_heads WHERE term_code='1268';`;

async function setup(db) {
  await seedClaims(
    db,
    [
      ["010101", "7000.1", "MNS"],
      ["010105", "7000.1", "MNS"],
      ["010102", "7100.5", "COL"],
      ["010103", "7300.1", "MNS"],
      ["010104", "7400.100", "MNS"],
      ["010106", "7500.01", "MNS"],
    ].map(([num, catalog, campus]) => ({ num, catalog, campus, term: "1268" })),
  );
  await db.query(`INSERT INTO osu_history_dev.section(strm,class_number,campus,subject,catalog,grade_doc,
    grade_total,counts,source_lines,batch_id,disputed)
    SELECT 1268,num,campus,'HXTEST',catalog,2,total,ARRAY[total-2,2],ARRAY[2],1,held FROM (VALUES
    ('010101','7000.10','MNS',16,true),('010102','7100.50','COL',19,true),
    ('010103','7300.1000','MNS',24,true),('010104','7400.1','MNS',14,true),
    ('010106','7500.010','MNS',18,true),('010107','0110.02H','MNS',23,false))
      v(num,catalog,campus,total,held);
    ${claim}
    INSERT INTO osu_history_dev.source(doc,kind,url,sha256,eari_check,batch_id)
    VALUES (3,'eari','https://eari.osu.edu/enrollment/queries/PSEnroll4.asp?DPT=HXTEST&YrQtr=20264&strm=1268',
      repeat('c',64),'equal',1);
    INSERT INTO osu_history_dev.enrollment VALUES
    ('COL','HXTEST','7100.50',1268,3,1,'report_current',3,41,48,7,1);
    UPDATE osu_history_dev.publication SET revision=revision+1`);
  const first = await item(db, key);
  assert.equal(first.eligible, true);
  assert.equal(first.claims.length, 2);
  assert.equal(first.state, "pending");
}

test("PG18 review transitions with real archive and evaluation views", async (t) =>
  isolatedReview(async (db, peer, fresh) => {
    await setup(db);
    const decide = async (decision, pool = db) =>
      submit(pool, decision, await item(db, key));
    const check = async (expected) => {
      const cold = await both(db);
      released(cold, expected);
      assert.deepEqual(await both(db), cold);
      const [old, target] = await Promise.all([detail(db, a), detail(db, b)]);
      assert.equal(old[0].evalSections, expected ? 1 : 2);
      assert.equal(target[0]?.evalSections ?? 0, expected ? 1 : 0);
      assert.equal(target[0]?.reportedTotal, expected ? 16 : undefined);
      if (expected) assert.deepEqual({ ...target[0].marks }, { A: 14, E: 2 });
      else assert.deepEqual(target, []);
      for (const codes of [[a], [b], [a, b], [b, a, b, a]]) {
        const result = await read(db, codes, opts);
        assert.deepEqual(
          result.courses,
          [...new Set(codes)].map((code) =>
            cold.courses.find((c) => c.code === code),
          ),
        );
      }
      const plan = await read(db, [b], {
        career: "UGRD",
        through: "1268",
        identities: [{ code: b, courseId: "21", offering: "3" }],
      });
      assert.equal(plan.courses[0].identity, "matched");
      assert.deepEqual(plan.courses[0].observations, []);
      return cold.version;
    };
    await t.test(
      "only the last decision controls display, never planning or publication filters",
      async () => {
        const initial = await check(false);
        const actions = [
          "release",
          "hold",
          "release",
          "investigate",
          "reopen",
          "release",
        ];
        const ids = [];
        for (const decision of actions) {
          await decide(decision);
          assert.equal(await check(decision === "release"), initial);
          const current = await item(db, key);
          assert.equal(
            current.state,
            decision === "reopen" ? "pending" : decision,
          );
          const log = (
            await db.query(
              `SELECT id::text FROM ${journal} WHERE case_key=$1 ORDER BY id::bigint`,
              [key],
            )
          ).rows;
          assert.equal(log.length, ids.length + 1);
          ids.push(current.revision);
          assert.deepEqual(
            log.map((e) => e.id),
            ids,
          );
          assert.deepEqual(
            current.events.map((e) => e.id),
            ids.slice(-5).reverse(),
          );
        }
        const pub = await latest(db);
        assert(pub?.complete);
        released(
          await read(db, [a, b], { ...opts, publication: pub.run_id }),
          false,
        );
        await assert.rejects(
          read(db, [a, b], {
            ...opts,
            publication: "00000000-0000-0000-0000-000000000099",
          }),
          /history_stale/,
        );
        const past = await read(db, [b], {
          detail: true,
          asOf: "2001-01-01T00:00:00Z",
        });
        assert.equal(past.courses[0].missingReason, "unknown_at_cutoff");
        assert.deepEqual(past.courses[0].observations, []);
        released(
          await read(db, [b], { ...opts, asOf: "2099-01-01T00:00:00Z" }),
          false,
        );
      },
    );
    await t.test(
      "evidence A → B → A restores only a release with no intervening revocation",
      async () => {
        // A changed source digest must invalidate the old release even if
        // the new evidence would qualify for a *new* release.
        const replaceMarks = (n) =>
          db.query(
            "UPDATE osu_history_dev.section SET counts=ARRAY[$1::int,16-$1] WHERE strm=1268 AND class_number='010101'",
            [n],
          );
        await replaceMarks(12);
        try {
          const changed = await item(db, key);
          assert(changed.changed && changed.eligible);
          assert.equal(changed.state, "pending");
          released(await both(db), false);
          assert.deepEqual(await detail(db, b), []);
        } finally {
          await replaceMarks(14);
        }
        await check(true);
        const change = (campus) =>
          db.query(
            "UPDATE osu_eval.section SET campus_code=$1 WHERE class_number='010101'",
            [campus],
          );
        for (const action of ["release", "hold", "release", "reopen"]) {
          if ((await item(db, key)).state !== action) await decide(action);
          const version = (await item(db, key)).revision;
          await change("COL");
          try {
            const current = await item(db, key);
            assert(current.changed);
            released(await both(db), false);
          } finally {
            await change("MNS");
          }
          assert.equal((await item(db, key)).revision, version);
          await check(action === "release");
        }
        await db.query(
          "UPDATE osu_eval.evaluation_source_state SET active=false WHERE evaluation_id IN (SELECT e.id FROM osu_eval.evaluation e JOIN osu_eval.section s ON e.section_id=s.id WHERE s.class_number='010101')",
        );
        try {
          released(await both(db), false);
          assert.deepEqual(await detail(db, b), []);
          assert.equal((await item(db, key)).eligible, false);
        } finally {
          await db.query(
            "UPDATE osu_eval.evaluation_source_state SET active=true WHERE evaluation_id IN (SELECT e.id FROM osu_eval.evaluation e JOIN osu_eval.section s ON e.section_id=s.id WHERE s.class_number='010101')",
          );
        }
      },
    );
    await t.test(
      "a late read cannot undo either a concurrent release or a revocation",
      async () => {
        for (const [reader, writer, next] of [
          [db, peer, "release"],
          [peer, db, "hold"],
        ]) {
          const previous = next === "hold";
          released(await both(reader), previous);
          released(await both(writer), previous);
          const ready = Promise.withResolvers();
          const proceed = Promise.withResolvers();
          const paused = intercept(reader, async (c, text, args) => {
            const result = await c.query(text, args);
            if (
              text.includes("SAVEPOINT history_decisions") &&
              text.includes("BEGIN")
            ) {
              ready.resolve();
              await proceed.promise;
            }
            return result;
          });
          const old = both(paused);
          await Promise.race([
            ready.promise,
            old.then(() => assert.fail("reader missed barrier")),
          ]);
          try {
            await decide(next, writer);
            released(await both(reader), !previous);
            released(await both(writer), !previous);
          } finally {
            proceed.resolve();
          }
          released(await old, previous);
          released(await both(paused), !previous);
          await check(!previous);
        }
      },
    );
    await t.test(
      "competing writes, stale members and last-moment corrections stay atomic",
      async () => {
        const before = await item(db, key);
        const responses = await raceReview(db, peer, before);
        assert.equal(
          responses.filter((r) => r.status === "fulfilled").length,
          1,
        );
        const failure = responses.find((r) => r.status === "rejected").reason;
        assert.equal(failure.code, "stale");
        assert.equal(failure.status, 409);
        const otherCase = await item(db, second);
        await assert.rejects(submit(peer, "hold", otherCase, before), {
          code: "stale",
          status: 409,
        });
        assert.equal((await item(db, second)).revision, "0");
        await decide("hold");
        // Change a live claim after the final evidence read but before the
        // transaction commits. The journal is not itself proof of eligibility.
        let changed = false;
        const late = intercept(db, async (c, text, args) => {
          if (text === "COMMIT") {
            await peer.query(
              "UPDATE osu_eval.section SET campus_code='COL' WHERE class_number='010101'",
            );
            changed = true;
          }
          return c.query(text, args);
        });
        try {
          await decide("release", late);
          assert(changed);
          const latest = await item(db, key);
          assert.equal(latest.last.decision, "release");
          assert.equal(latest.changed, true);
          released(await both(peer), false);
        } finally {
          await peer.query(
            "UPDATE osu_eval.section SET campus_code='MNS' WHERE class_number='010101'",
          );
        }
        await check(true);
      },
    );
    await t.test(
      "both directions of padding work, but an unqueryable target stays held",
      async () => {
        const invalid = await item(db, "1268/010103");
        assert.equal(invalid.code, "HXTEST 7300.1000");
        assert.equal(invalid.eligible, false);
        await assert.rejects(submit(db, "release", invalid), {
          code: "invalid_decision",
          status: 409,
        });
        assert.equal((await detail(db, "HXTEST 7300.1"))[0].evalSections, 1);
        for (const [num, old, current, total] of [
          ["010104", "7400.100", "7400.1", 14],
          ["010106", "7500.01", "7500.010", 18],
        ]) {
          const candidate = await item(db, "1268/" + num);
          await submit(db, "release", candidate);
          const names = [old, current].map((v) => "HXTEST " + v);
          const out = await read(db, names, opts);
          assert.deepEqual(out.courses[0].observations, []);
          assert.equal(out.courses[1].gradeSummary.reported, total);
          assert.equal((await detail(db, names[1]))[0].evalSections, 1);
        }
      },
    );
    await t.test(
      "collisions with active evidence block release even without catalog classes",
      async () => {
        const candidate = await item(db, second);
        assert(candidate.eligible);
        await submit(db, "release", candidate);
        const summary = async () =>
          (await read(db, [other], { campus: "COL", ...opts })).courses[0]
            .gradeSummary?.reported;
        assert.equal(await summary(), 19);
        // EARI is a term-wide snapshot. Neither count can top up the other.
        const {
          courses: [course],
        } = await read(db, [other], { campus: "COL", detail: true });
        const [row] = course.observations;
        assert.equal(course.observations.length, 1);
        assert.equal(row.eariSections, 3);
        assert.equal(row.eariEnrolled, 41);
        assert.equal(row.gradeSections, 1);
        assert.equal(row.reportedTotal, 19);
        assert.equal(row.identifiedSections, 1);
        assert.deepEqual(row.sources.map((s) => s.kind).sort(), [
          "eari",
          "evaluation",
          "grade",
        ]);
        // Publish a fresh generation instead of mutating or deleting a permanent archive.
        const nextHead = `WITH published AS (
      INSERT INTO osu_catalog.sync_runs(id,status,terms,completed_at,expected_sections,fetched_hits)
      VALUES (gen_random_uuid(),'complete','["1268"]',now(),1,1) RETURNING id
    ) INSERT INTO osu_catalog.snapshot_versions(run_id,published_at) SELECT id,now() FROM published`;
        const sql = [
          [
            "INSERT INTO osu_history_dev.section(strm,class_number,campus,subject,catalog,grade_doc,grade_total,counts,source_lines,batch_id) VALUES (1268,'010108','COL','HXTEST','7100.5',2,12,ARRAY[10,2],ARRAY[8],1)",
            "DELETE FROM osu_history_dev.section WHERE class_number='010108'",
          ],
          [
            "INSERT INTO osu_history_dev.enrollment VALUES ('COL','HXTEST','7100.5',1268,3,2,'report_current',1,25,30,5,1)",
            "DELETE FROM osu_history_dev.enrollment WHERE subject='HXTEST' AND catalog='7100.5'",
          ],
          [
            `INSERT INTO osu_catalog.section_snapshot_rows(term_code,class_number,course_id,offering_number,
        campus_code,subject,catalog_number,data,fetched_at,last_seen_run) SELECT term_code,'010109','22','3','COL','HXTEST','7100.5',
        '{"career":"UGRD"}',now(),run_id FROM osu_history_dev.catalog_heads WHERE term_code='1268'`,
            nextHead,
          ],
          [
            `INSERT INTO osu_catalog.course_snapshot_rows(term_code,course_id,offering_number,campus_code,subject,
        catalog_number,title,description,data,fetched_at,last_seen_run) SELECT term_code,'23','3','COL','HXTEST','7100.5','Synthetic','',
        '{}',now(),run_id FROM osu_history_dev.catalog_heads WHERE term_code='1268'`,
            nextHead,
          ],
        ];
        for (const [insert, remove] of sql) {
          await db.query(insert);
          try {
            const current = await item(db, second);
            assert.equal(current.kind, "ambiguous");
            assert(!current.eligible);
            assert.equal(await summary(), undefined);
          } finally {
            await db.query(remove);
          }
          assert.equal(await summary(), 19);
        }
        // The previous generation still contains a competing course.
        assert.equal(
          (
            await db.query(
              "SELECT count(*)::int n FROM osu_catalog.course_snapshots WHERE subject='HXTEST'",
            )
          ).rows[0].n,
          1,
        );
        await db.query(sql[3][0].replace("'COL'", "'MNS'"));
        await db.query(sql[0][0].replace("1268", "1262"));
        assert((await item(db, second)).eligible);
        assert.equal(await summary(), 19);
        await db.query(claim);
        released(await both(db), true);
      },
    );
    await t.test(
      "review outages roll back the savepoint and emit a redacted degradation event",
      async () => {
        const stream = channel("waho.history.review.degraded");
        const errors = [];
        const event = (value) => errors.push(value);
        stream.subscribe(event);
        try {
          await failureModes(db, peer, errors, fresh);
        } finally {
          stream.unsubscribe(event);
        }
      },
    );
  }));

// Stop writer 1 after it owns the advisory lock. Let it commit only
// once PostgreSQL itself confirms writer 2 is queued behind that lock.
async function raceReview(db, peer, before) {
  const ready = Promise.withResolvers();
  const proceed = Promise.withResolvers();
  const holder = intercept(db, async (c, sql, args) => {
    const result = await c.query(sql, args);
    if (sql.includes("pg_advisory_xact_lock(")) {
      ready.resolve(c);
      await proceed.promise;
    }
    return result;
  });
  const first = submit(holder, "release", before);
  const owner = await Promise.race([
    ready.promise,
    first.then(() => assert.fail("writer never locked the review journal")),
  ]);
  const started = Promise.withResolvers();
  const follower = intercept(peer, (c, sql, args) => {
    if (sql.includes("pg_advisory_xact_lock(")) started.resolve(c.processID);
    return c.query(sql, args);
  });
  const second = submit(follower, "release", before);
  const settled = Promise.allSettled([first, second]);
  try {
    const pid = await Promise.race([
      started.promise,
      second.then(() => assert.fail("writer did not request a lock")),
    ]);
    await waitForBlock(owner, pid);
  } finally {
    proceed.resolve();
    await settled;
  }
  return settled;
}

async function waitForBlock(blocker, pid) {
  const end = Date.now() + 1800;
  while (Date.now() < end) {
    const { rows } = await blocker.query(
      "SELECT pg_backend_pid()=ANY(pg_blocking_pids($1)) ready",
      [pid],
    );
    if (rows[0].ready) return;
  }
  assert.fail("expected a blocked PostgreSQL session");
}

async function failureModes(db, peer, errors, fresh) {
  const check = async (pool, code) => {
    released(await both(pool), false);
    assert.deepEqual(errors.splice(0), [{ code }]);
  };
  const session = await peer.connect();
  try {
    await session.query(`ALTER TABLE ${journal} RENAME TO synthetic_offline`);
    try {
      await check(db, "42P01");
    } finally {
      await session.query(
        "ALTER TABLE osu_identity_dev.synthetic_offline RENAME TO course_conflict_review",
      );
    }
    await session.query(`CREATE ROLE synthetic_reader;
      GRANT USAGE ON SCHEMA osu_identity_dev,osu_history_dev,osu_catalog TO synthetic_reader;
      GRANT SELECT ON ALL TABLES IN SCHEMA osu_history_dev,osu_catalog TO synthetic_reader;
      GRANT SELECT ON ${journal} TO synthetic_reader`);
    const reader = fresh();
    try {
      await reader.query("SET ROLE synthetic_reader");
      released(await both(reader), true);
      await session.query(`REVOKE SELECT ON ${journal} FROM synthetic_reader`);
      await check(reader, "42501");
      await session.query(`GRANT SELECT ON ${journal} TO synthetic_reader`);
      released(await both(reader), true);
    } finally {
      await reader.end();
    }
    const onReview = (action) =>
      intercept(db, (c, text, args) =>
        text.includes("course_conflict_review")
          ? action(c, text, args)
          : c.query(text, args),
      );
    // PostgreSQL normally reports 42P01 for an absent relation, even when
    // its schema is missing. Inject 3F000 inside the actual savepoint.
    await check(
      onReview((c) =>
        c.query("DO $fault$ BEGIN RAISE invalid_schema_name; END $fault$"),
      ),
      "3F000",
    );
    await session.query(
      `BEGIN; LOCK TABLE ${journal} IN ACCESS EXCLUSIVE MODE`,
    );
    try {
      await check(db, "55P03");
      const timeout = onReview(async (c, text, args) => {
        await c.query("SET LOCAL statement_timeout='30ms'");
        return c.query(text, args);
      });
      await check(timeout, "57014");
      const abort = new AbortController();
      const cancelled = onReview(async (c, text, args) => {
        const wait = c.query(text, args).catch((e) => e);
        await waitForBlock(session, c.processID);
        abort.abort();
        await session.query("SELECT pg_cancel_backend($1)", [c.processID]);
        const error = await wait;
        assert.equal(error.code, "57014");
        throw error;
      });
      await assert.rejects(both(cancelled, abort.signal), {
        name: "AbortError",
      });
      assert(abort.signal.aborted);
      assert.deepEqual(errors, []);
    } finally {
      await session.query("ROLLBACK");
    }
    await assert.rejects(both(onReview((c) => c.query("SELECT 1/0"))), {
      code: "22012",
    });
    assert.deepEqual(errors, []);
    released(await both(db), true);
    assert.equal(db.idleCount, db.totalCount);
  } finally {
    session.release();
  }
}
