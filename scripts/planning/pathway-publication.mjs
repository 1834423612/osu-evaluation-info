import {
  planningTable,
  planningSchema,
} from "../../src/lib/planning/namespace.ts";
import { preparePathways, digestRelease } from "./pathway-release.mjs";
import { pathwaySchemaSql } from "./pathway-schema.mjs";

export { preparePathways };
const table = () => ({
  releases: planningTable("pathway_release"),
  current: planningTable("pathway_current"),
  programs: planningTable("pathway_program"),
  courses: planningTable("pathway_course"),
  substitutions: planningTable("pathway_substitution"),
});

export async function pathwayStatus(db) {
  const { releases, current } = table();
  const {
    rows: [{ installed }],
  } = await db.query("SELECT to_regclass($1) IS NOT NULL AS installed", [
    releases,
  ]);
  if (!installed) return { active: null, releases: [] };
  const { rows } =
    await db.query(`SELECT r.id,r.format,r.meta,r.programs,r.courses,r.created_at,
    c.release IS NOT NULL AS active FROM ${releases} r LEFT JOIN ${current} c ON c.release=r.id
    ORDER BY r.created_at DESC,r.id`);
  return { active: rows.find((r) => r.active)?.id ?? null, releases: rows };
}

// Recompute from persisted JSON before switching, including for rollback and
// repeated imports. Never repair or overwrite a retained release in place.
async function verify(db, release) {
  const { releases, programs, courses } = table();
  const {
    rows: [row],
  } = await db.query(
    `SELECT format,meta,sources,programs,courses FROM ${releases} WHERE id=$1`,
    [release],
  );
  if (row?.format !== 1) throw Error("Unknown or incompatible pathway release");
  const majors = await db.query(
    `SELECT code,position,summary,program FROM ${programs} WHERE release=$1 ORDER BY position`,
    [release],
  );
  const records = await db.query(
    `SELECT code,evidence,guides,sections FROM ${courses} WHERE release=$1 ORDER BY code COLLATE "C"`,
    [release],
  );
  const payload = {
    format: row.format,
    meta: row.meta,
    sources: row.sources,
    programs: majors.rows,
    courses: records.rows,
  };
  // A 2.6 release has no substitution row, and its original digest must
  // continue to verify even on a database predating the additive table.
  const { substitutions } = table();
  const {
    rows: [{ installed }],
  } = await db.query("SELECT to_regclass($1) IS NOT NULL AS installed", [
    substitutions,
  ]);
  if (installed) {
    const {
      rows: [snapshot],
    } = await db.query(`SELECT data FROM ${substitutions} WHERE release=$1`, [
      release,
    ]);
    if (snapshot) payload.substitutions = snapshot.data;
  }
  if (
    row.programs !== majors.rows.length ||
    row.courses !== records.rows.length ||
    digestRelease(payload) !== release
  )
    throw Error("Stored pathway release failed integrity check");
}

async function insert(db, release, payload) {
  const { releases, programs, courses } = table();
  const { rows } = await db.query(
    `INSERT INTO ${releases} (id,format,meta,sources,programs,courses)
    VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING RETURNING id`,
    [
      release,
      payload.format,
      JSON.stringify(payload.meta),
      JSON.stringify(payload.sources),
      payload.programs.length,
      payload.courses.length,
    ],
  );
  if (!rows.length) return;
  await db.query(
    `INSERT INTO ${programs} (release,code,position,summary,program)
    SELECT $1,code,position,summary,program
    FROM json_to_recordset($2::json) AS rows(code text,position integer,summary json,program json)`,
    [release, JSON.stringify(payload.programs)],
  );
  await db.query(
    `INSERT INTO ${courses} (release,code,evidence,guides,sections)
    SELECT $1,code,evidence,guides,sections
    FROM json_to_recordset($2::json) AS rows(code text,evidence json,guides json,sections json)`,
    [release, JSON.stringify(payload.courses)],
  );
  if (payload.substitutions)
    await db.query(
      `INSERT INTO ${table().substitutions} (release,data) VALUES ($1,$2)`,
      [release, JSON.stringify(payload.substitutions)],
    );
}

async function switchRelease(db, release, expected, payload) {
  if (
    !/^[a-f0-9]{64}$/.test(release) ||
    (expected !== null && !/^[a-f0-9]{64}$/.test(expected))
  )
    throw Error("Expected a reviewed release digest");
  const { current } = table();
  await db.query("BEGIN");
  try {
    await db.query("SET LOCAL lock_timeout = '3s'");
    await db.query("SET LOCAL statement_timeout = '30s'");
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      planningSchema() + ".pathway_current",
    ]);
    if (payload) {
      const ddl = await pathwaySchemaSql();
      if (db.exec) await db.exec(ddl);
      else await db.query(ddl);
    }
    const { rows } = await db.query(
      `SELECT release FROM ${current} WHERE singleton FOR UPDATE`,
    );
    const previous = rows[0]?.release ?? null;
    if (previous !== expected)
      throw Error("Active pathway release changed; review status again");
    if (payload) await insert(db, release, payload);
    await verify(db, release);
    if (previous !== release)
      await db.query(
        `INSERT INTO ${current}(release) VALUES($1)
        ON CONFLICT(singleton) DO UPDATE SET release=EXCLUDED.release`,
        [release],
      );
    await db.query("COMMIT");
    return { previous, active: release, changed: previous !== release };
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

export function activatePathways(db, release, expected) {
  return switchRelease(db, release, expected);
}
export function publishPathways(db, { release, payload }, expected) {
  if (digestRelease(payload) !== release)
    throw Error("Pathway release changed after validation");
  return switchRelease(db, release, expected, payload);
}
