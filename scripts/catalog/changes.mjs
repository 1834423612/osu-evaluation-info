import { CATALOG_LOCK, withPageTransaction } from "./database.mjs";
import { courseChangeStateSql } from "./change-state.mjs";
export function parseChangeBackfillOptions(args) {
  const options = { maxBatches: 12, maxSeconds: 180 },
    seen = new Set();
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i],
      value = Number(args[i + 1]);
    if (
      !["--max-batches", "--max-seconds"].includes(key) ||
      seen.has(key) ||
      !Number.isSafeInteger(value) ||
      value < 1 ||
      value > (key === "--max-batches" ? 200 : 1800)
    )
      throw Error("Expected --max-batches 1..200 and --max-seconds 1..1800");
    seen.add(key);
    options[key === "--max-batches" ? "maxBatches" : "maxSeconds"] = value;
  }
  return options;
}

const stageChangesSql = `/* course-change-chunk */
      WITH old AS MATERIALIZED (${courseChangeStateSql("$1", "$2", "$4")}),
      fresh AS MATERIALIZED (${courseChangeStateSql("$3", "$2", "$4")}),
      delta AS (
        SELECT coalesce(b.course_id,a.course_id) course_id,coalesce(b.offering_number,a.offering_number) offering_number,
          coalesce(b.campus_code,a.campus_code) campus_code,coalesce(b.subject,a.subject) subject,
          coalesce(b.catalog_number,a.catalog_number) catalog_number,coalesce(b.title,a.title) title,
          a.facts before_data,b.facts after_data,
          CASE WHEN b.course_id IS NULL THEN 'removed' WHEN a.course_id IS NOT NULL THEN 'changed'
            WHEN EXISTS(SELECT 1 FROM osu_catalog.course_snapshots h JOIN osu_catalog.snapshot_versions v ON v.run_id=h.last_seen_run
              JOIN osu_catalog.sync_runs r ON r.id=v.run_id WHERE v.published_at IS NOT NULL AND r.status='complete'
              AND (v.published_at,v.run_id)<($5,$3) AND h.term_code=$2 AND h.course_id=b.course_id
              AND h.offering_number=b.offering_number AND h.campus_code=b.campus_code) THEN 'restored' ELSE 'added' END kind,
          CASE WHEN a.course_id IS NULL OR b.course_id IS NULL THEN ARRAY['sections'] ELSE osu_catalog.course_change_fields(a.facts,b.facts) END fields
        FROM old a FULL JOIN fresh b USING(course_id,offering_number,campus_code)
        WHERE a.facts IS DISTINCT FROM b.facts
      )
      INSERT INTO osu_catalog.pending_course_changes(run_id,term_code,course_id,offering_number,campus_code,subject,catalog_number,title,kind,fields,before_data,after_data,observed_at)
      SELECT $3,$2,d.course_id,d.offering_number,d.campus_code,d.subject,d.catalog_number,d.title,d.kind,d.fields,d.before_data,d.after_data,$5
      FROM delta d WHERE d.kind<>'changed' OR cardinality(d.fields)>0`;

const eventColumns =
  "run_id,term_code,course_id,offering_number,campus_code,subject,catalog_number,title,kind,fields,before_data,after_data,observed_at";
const candidatesSql = `
  SELECT course_id FROM osu_catalog.course_observations
  WHERE last_seen_run=ANY($1::uuid[]) AND term_code=$2 AND course_id=ANY($3::text[])
  GROUP BY course_id,offering_number,campus_code,subject,catalog_number,title,description,payload_id
  HAVING count(*)<>2 OR payload_id IS NULL
  UNION
  SELECT course_id FROM osu_catalog.section_observations
  WHERE last_seen_run=ANY($1::uuid[]) AND term_code=$2 AND course_id=ANY($3::text[])
  GROUP BY course_id,class_number,offering_number,campus_code,subject,catalog_number,payload_id
  HAVING count(*)<>2 OR payload_id IS NULL`;

const logicalPageSql = `SELECT DISTINCT course_id FROM osu_catalog.course_observations
 WHERE last_seen_run=ANY($1::uuid[]) AND term_code=$2 AND course_id>$3 ORDER BY course_id LIMIT $4`;

// Mirrors migration 009. A key outside any source's first K distinct keys
// already has K predecessors in the union. Keep BOTH arms during compaction.
export const courseIdPageSql = `
SELECT DISTINCT page.course_id FROM unnest($1::uuid[]) active(run_id)
CROSS JOIN LATERAL (
 (SELECT DISTINCT course_id FROM osu_catalog.course_snapshot_rows
  WHERE last_seen_run=active.run_id AND term_code=$2 AND course_id>$3
  ORDER BY course_id LIMIT $4)
 UNION ALL
 (SELECT DISTINCT m.course_id FROM osu_catalog.archive_observations o
  JOIN osu_catalog.course_block_members m USING(block_id,term_code)
  WHERE o.last_seen_run=active.run_id AND o.term_code=$2 AND m.course_id>$3
   AND EXISTS(SELECT 1 FROM osu_catalog.archive_observations z
     WHERE z.last_seen_run=active.run_id AND z.term_code=$2)
  ORDER BY m.course_id LIMIT $4)
) page ORDER BY page.course_id LIMIT $4`;

// All durable chunks for a single (run,term) share a lock. Release before
// selecting another batch so recovery and publication can run in between.
export async function withChangeBatchLock(client, action) {
  const {
    rows: [{ locked }],
  } = await client.query("SELECT pg_try_advisory_lock($1) AS locked", [
    CATALOG_LOCK,
  ]);
  if (!locked)
    throw Object.assign(
      Error("Another catalog maintenance operation is running."),
      { code: "CATALOG_LOCK_BUSY" },
    );
  try {
    return await action();
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [CATALOG_LOCK]);
  }
}

/** Caller holds the session-level catalog lock across short, durable transactions. */
export async function captureCourseChanges(
  client,
  target,
  term,
  { chunkSize = 200, deadline = Infinity, onProgress } = {},
) {
  if (!Number.isSafeInteger(chunkSize) || chunkSize < 1 || chunkSize > 1000)
    throw Error("Invalid change chunk size");
  const key = [target, term];
  let size = chunkSize,
    progress = 0;
  const check = () => {
    if (performance.now() >= deadline)
      throw Object.assign(Error("Course change budget reached"), {
        code: "CATALOG_CHANGE_BUDGET",
        processedCourses: progress,
      });
  };
  check();
  if (
    (
      await client.query(
        "SELECT 1 FROM osu_catalog.change_batches WHERE run_id=$1 AND term_code=$2",
        key,
      )
    ).rowCount
  )
    return 0;
  const {
    rows: [snapshot],
  } = await client.query(
    `SELECT v.published_at::text AS published_at,
    (SELECT bool_and(has_table_privilege(rel,'SELECT') AND NOT row_security_active(rel))
      FROM unnest(ARRAY['osu_catalog.course_snapshot_rows'::regclass,
        'osu_catalog.course_block_members'::regclass,'osu_catalog.archive_observations'::regclass]) rel) AS direct_read,
    (SELECT p.run_id FROM osu_catalog.snapshot_versions p JOIN osu_catalog.sync_runs pr ON pr.id=p.run_id
      WHERE pr.status='complete' AND pr.terms ? $2 AND (p.published_at,p.run_id)<(v.published_at,v.run_id)
      ORDER BY p.published_at DESC,p.run_id DESC LIMIT 1) previous
    FROM osu_catalog.snapshot_versions v JOIN osu_catalog.sync_runs r ON r.id=v.run_id
    WHERE v.run_id=$1 AND v.published_at IS NOT NULL AND r.status='complete' AND r.terms ? $2`,
    key,
  );
  if (!snapshot)
    throw Error("Changes require a complete published term snapshot");
  const { previous, published_at: observed } = snapshot;
  const priorWork = await withPageTransaction(client, async () => {
    await client.query(
      "DELETE FROM osu_catalog.change_work WHERE run_id=$1 AND term_code=$2 AND previous_run_id IS DISTINCT FROM $3",
      [...key, previous],
    );
    if (!previous) {
      await client.query(
        "INSERT INTO osu_catalog.change_batches(run_id,term_code,previous_run_id,observed_at) VALUES($1,$2,$3,$4)",
        [...key, previous, observed],
      );
      return null;
    }
    await client.query(
      "INSERT INTO osu_catalog.change_work VALUES($1,$2,$3,'',0) ON CONFLICT DO NOTHING",
      [...key, previous],
    );
    const {
      rows: [work],
    } = await client.query(
      "SELECT last_course_id,processed_courses FROM osu_catalog.change_work WHERE run_id=$1 AND term_code=$2",
      key,
    );
    return work;
  });
  if (!priorWork) return 0;
  let cursor = priorWork.last_course_id;
  progress = priorWork.processed_courses;
  for (;;) {
    check();
    try {
      const result = await withPageTransaction(client, async () => {
        check();
        const statementMs = Math.max(
          1,
          Math.min(
            size === 1 ? 90000 : 30000,
            Math.ceil(deadline - performance.now()),
          ),
        );
        await client.query("SELECT set_config('statement_timeout',$1,true)", [
          String(statementMs),
        ]);
        await client.query("SET LOCAL jit=off");
        const { rows } = await client.query(
          snapshot.direct_read ? courseIdPageSql : logicalPageSql,
          [[previous, target], term, cursor, size],
        );
        const ids = rows.map((row) => row.course_id);
        if (ids.length) {
          const changed = await client.query(candidatesSql, [
            [previous, target],
            term,
            ids,
          ]);
          if (changed.rows.length)
            await client.query(stageChangesSql, [
              previous,
              term,
              target,
              changed.rows.map((row) => row.course_id),
              observed,
            ]);
          await client.query(
            "UPDATE osu_catalog.change_work SET last_course_id=$3,processed_courses=processed_courses+$4 WHERE run_id=$1 AND term_code=$2",
            [...key, ids.at(-1), ids.length],
          );
        }
        if (ids.length === size) return { ids };
        await client.query(
          "INSERT INTO osu_catalog.change_batches(run_id,term_code,previous_run_id,observed_at) VALUES($1,$2,$3,$4)",
          [...key, previous, observed],
        );
        const events = await client.query(
          `INSERT INTO osu_catalog.course_changes(${eventColumns}) SELECT ${eventColumns} FROM osu_catalog.pending_course_changes WHERE run_id=$1 AND term_code=$2 ORDER BY course_id,offering_number,campus_code`,
          key,
        );
        await client.query(
          "DELETE FROM osu_catalog.change_work WHERE run_id=$1 AND term_code=$2",
          key,
        );
        return { ids, count: events.rowCount };
      });
      cursor = result.ids.at(-1) ?? cursor;
      progress += result.ids.length;
      onProgress?.({ processedCourses: progress, lastCourse: cursor });
      if (result.count !== undefined) return result.count;
    } catch (error) {
      if (error.code !== "57014") throw error;
      check();
      if (size === 1)
        throw Object.assign(
          Error(
            `Course change comparison stalled after course ${cursor || "(start)"} for ${target}/${term}`,
            { cause: error },
          ),
          { code: "CATALOG_CHANGE_STALLED" },
        );
      size = Math.max(1, Math.floor(size / 2));
      console.warn(
        `Course change query timed out; retrying from the committed cursor with ${size} courses.`,
      );
    }
  }
}
