import { planningTable } from "../planning/namespace.ts";
import { z } from "zod";
import {
  programEvidence,
  courseCode,
  courseEvidence,
} from "./pathway-payload.ts";
import {
  substitutionSchema,
  type SubstitutionQuery,
} from "./substitution-schema.ts";
import { optionsForVariant } from "./substitution-options.ts";

type Database = {
  query(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: Record<string, unknown>[] }>;
};

// One immutable release per database client. Always read the active pointer
// first and key the second read by that exact digest, including after rollback.
const cache = new WeakMap<
  Database,
  { release: string; data: ReturnType<typeof load> }
>();
const publicMetrics = z.record(
  courseCode,
  courseEvidence.pick({ metrics: true, peer: true }),
);
async function load(db: Database, release: string) {
  const {
    rows: [row],
  } = await db.query(
    `SELECT data,
      (SELECT json_object_agg(c.code,json_strip_nulls(json_build_object(
        'metrics',c.evidence->'metrics','peer',c.evidence->'peer')))
       FROM ${planningTable("pathway_course")} c
       WHERE c.release=s.release AND c.evidence IS NOT NULL) AS metrics
     FROM ${planningTable("pathway_substitution")} s WHERE release=$1`,
    [release],
  );
  return {
    data: substitutionSchema.parse(row?.data),
    metrics: publicMetrics.parse(row?.metrics),
  };
}
async function snapshotFor(
  db: Database,
  release: string,
  publication: unknown,
) {
  let snapshot = cache.get(db);
  if (snapshot?.release !== release) {
    const data = load(db, release);
    snapshot = { release, data };
    cache.set(db, snapshot);
    data.catch(() => {
      if (cache.get(db)?.data === data) cache.delete(db);
    });
  }
  const { data, metrics } = await snapshot.data;
  if (publication !== data.publication)
    throw Error("Incompatible pathway release");
  return { data, metrics };
}

// Load the shared observations only for an open builder or a restored custom
// swap. A cached, rolled-back publication cannot become an accidental archive.
export async function readBundleCatalog(db: Database, release: string) {
  const {
    rows: [row],
  } = await db.query(
    `SELECT r.meta->>'publication' AS publication
 FROM ${planningTable("pathway_current")} a JOIN ${planningTable("pathway_release")} r ON r.id=a.release AND r.format=1
 WHERE a.release=$1`,
    [release],
  );
  if (!row) return null;
  const { data, metrics } = await snapshotFor(db, release, row.publication);
  return { release, courses: data.catalog, metrics };
}

export async function readSubstitutions(
  db: Database,
  query: SubstitutionQuery,
) {
  const {
    rows: [row],
  } = await db.query(
    `SELECT a.release,p.program,r.meta->>'publication' AS publication
 FROM ${planningTable("pathway_current")} a JOIN ${planningTable("pathway_release")} r ON r.id=a.release AND r.format=1
 LEFT JOIN ${planningTable("pathway_program")} p ON p.release=a.release AND p.code=$1`,
    [query.major],
  );
  if (typeof row?.release !== "string") throw Error("No published pathways");
  if (!row.program) return null;
  const release = row.release;
  const { data, metrics } = await snapshotFor(db, release, row.publication);
  const batch = optionsForVariant(
    release,
    programEvidence.parse(row.program),
    data,
    query,
    metrics,
  );
  return query.course ? (batch?.results[query.course] ?? null) : batch;
}
