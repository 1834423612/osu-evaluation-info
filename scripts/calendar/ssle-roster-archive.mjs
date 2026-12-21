import { createHash } from "node:crypto";
import { z } from "zod";
import { planningSchema } from "../../src/lib/planning/namespace.ts";
import { ssleRosterSchemaSql } from "../planning/ssle-roster-schema.mjs";
import { noPublishedSsleRoster } from "./ssle-roster-source.mjs";

const label = z.string().min(1);
const partition = z.object({
  campus: label,
  department: label.nullable(),
  rowCount: z.number().int().nonnegative(),
});
const record = z.object({
  campus: label,
  department: label.nullable(),
  subject: label,
  catalogNumber: label,
  component: label,
  classNumber: z.string().regex(/^\d+$/),
  firstName: z.string(),
  lastName: z.string(),
  activationDate: z.iso.date(),
  comments: z.string(),
  accurateAsOf: z.iso.date(),
});
const roster = z.object({
  term: z.string().regex(/^(Autumn|Spring|Summer) \d{4}$/),
  sourceUrl: z.literal(
    "https://registrar-apps.osu.edu/ssle/onlinesslelist2.asp",
  ),
  accurateAsOf: z.iso.date(),
  campuses: z.array(label).nonempty(),
  departments: z.array(label).nonempty(),
  partitions: z.array(partition).nonempty(),
  rows: z.array(record).nonempty(),
});
const key = (campus, department) => JSON.stringify([campus, department]);

export function prepareSsleRoster(input) {
  const { rows, partitions, campuses, departments, ...source } =
    roster.parse(input);
  const campusSet = new Set(campuses);
  const departmentSet = new Set(departments);
  if (
    campusSet.size !== campuses.length ||
    departmentSet.size !== departments.length
  )
    throw Error("Duplicate campus or department in the published roster form");
  const counts = new Map();
  for (const { campus, department, rowCount } of partitions) {
    const id = key(campus, department);
    if (
      !campusSet.has(campus) ||
      (department !== null && !departmentSet.has(department)) ||
      counts.has(id)
    )
      throw Error("Unexpected or repeated SSLE partition: " + id);
    counts.set(id, rowCount);
  }
  for (const campus of campuses) {
    const wholeCampus = counts.has(key(campus, null));
    for (const department of departments) {
      if (counts.has(key(campus, department)) === wholeCampus)
        throw Error(
          "Incomplete or overlapping SSLE partitions: " +
            key(campus, department),
        );
    }
  }
  for (const row of rows) {
    if (row.accurateAsOf !== source.accurateAsOf)
      throw Error("Mixed accurate-as-of dates in SSLE roster");
    const id = key(row.campus, row.department);
    if (!counts.has(id))
      throw Error("SSLE row outside its published partition: " + id);
    counts.set(id, counts.get(id) - 1);
  }
  for (const [id, remaining] of counts)
    if (remaining !== 0)
      throw Error("SSLE partition row count mismatch: " + id);

  // Canonical ordering ignores response order but preserves duplicate source rows.
  const rowJson =
    "[" +
    rows
      .map((row) => JSON.stringify(row))
      .sort()
      .join(",") +
    "]";
  const metadata = {
    ...source,
    campuses: campuses.sort(),
    departments: departments.sort(),
    partitions: partitions.sort((a, b) => {
      const left = key(a.campus, a.department),
        right = key(b.campus, b.department);
      return left < right ? -1 : left > right ? 1 : 0;
    }),
  };
  const snapshotId = createHash("sha256")
    .update(JSON.stringify(metadata))
    .update("\n")
    .update(rowJson)
    .digest("hex");
  return { metadata, rowCount: rows.length, snapshotId, rowJson };
}

async function latestRevision(db, schemaName) {
  return (
    await db.query(
      `SELECT coalesce(max(revision),0)::text AS revision FROM ${schemaName}.ssle_roster_publication`,
    )
  ).rows[0].revision;
}

export async function applySsleRoster(db, schema, fetchRoster) {
  const name = '"' + planningSchema({ PLANNING_SCHEMA: schema }) + '"';
  for (let attempt = 0; attempt < 3; attempt++) {
    const exists = await db.query("SELECT to_regclass($1) AS name", [
      name + ".ssle_roster_publication",
    ]);
    const before = exists.rows[0].name ? await latestRevision(db, name) : null;
    const roster = await fetchRoster();
    if (roster === noPublishedSsleRoster) return roster;
    const { metadata, rowCount, snapshotId, rowJson } =
      prepareSsleRoster(roster);
    const { term, sourceUrl, accurateAsOf, campuses, departments, partitions } =
      metadata;
    await db.query("BEGIN");
    try {
      await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        "ssle-roster:" + schema,
      ]);
      if (before === null) {
        const sql = await ssleRosterSchemaSql(schema);
        if (db.exec) await db.exec(sql);
        else await db.query(sql);
      }
      // A concurrent first publisher may have created the schema since the
      // HTTP read started. Compare its actual revision after initialization.
      if ((await latestRevision(db, name)) !== (before ?? "0")) {
        await db.query("ROLLBACK");
        continue;
      }
      const current = (
        await db.query(
          `SELECT s.id, s.accurate_as_of::text AS date FROM ${name}.ssle_roster_current h
         JOIN ${name}.ssle_roster_snapshot s ON s.id=h.snapshot_id WHERE h.term=$1`,
          [term],
        )
      ).rows[0];
      if (current && current.date > accurateAsOf)
        throw Error("Refusing an older SSLE source date for " + term);
      const changed = current?.id !== snapshotId;
      if (changed) {
        const inserted = await db.query(
          `INSERT INTO ${name}.ssle_roster_snapshot (id,term,source_url,accurate_as_of,row_count,campuses,departments,partitions)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb) ON CONFLICT (id) DO NOTHING RETURNING id`,
          [
            snapshotId,
            term,
            sourceUrl,
            accurateAsOf,
            rowCount,
            campuses,
            departments,
            JSON.stringify(partitions),
          ],
        );
        if (inserted.rows.length) {
          await db.query(
            `INSERT INTO ${name}.ssle_roster_row
             (snapshot_id,ordinal,campus,department,subject,catalog_number,component,class_number,first_name,last_name,activation_date,comments)
             SELECT $1,ordinality,r->>'campus',r->>'department',r->>'subject',r->>'catalogNumber',r->>'component',
                    r->>'classNumber',r->>'firstName',r->>'lastName',(r->>'activationDate')::date,r->>'comments'
             FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS incoming(r,ordinality)`,
            [snapshotId, rowJson],
          );
        }
        await db.query(
          `INSERT INTO ${name}.ssle_roster_publication (term,snapshot_id) VALUES ($1,$2)`,
          [term, snapshotId],
        );
      }
      await db.query("COMMIT");
      return {
        changed,
        term,
        accurateAsOf,
        rowCount,
        partitions: partitions.length,
        snapshotId,
      };
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
  }
  throw Error(
    "SSLE archive changed during three fetches; retry with a fresh roster",
  );
}
