import { planningTable } from "../planning/namespace.ts";
import { z } from "zod";
import {
  courseEvidence,
  pathwaySummary,
  programEvidence,
  releaseMetadata,
  transferSources,
  transferGuides,
  transferSections,
} from "./pathway-payload.ts";
import type { Pathway } from "./pathway-schedule.ts";
import type { TransferEvidence } from "./pathway-transfer.ts";

type Database = {
  query(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: Record<string, unknown>[] }>;
};

const record = z.object({
  code: z.string(),
  evidence: courseEvidence.nullable(),
  guides: transferGuides,
  sections: transferSections,
});
function evidence(sources: unknown, data: unknown) {
  const transfers: TransferEvidence = {
    sources: transferSources.parse(sources),
    guides: {},
    sections: {},
  };
  const catalog: Pathway["catalog"] = {};
  for (const row of z.array(record).parse(data)) {
    if (row.evidence) catalog[row.code] = row.evidence;
    if (row.guides.length) transfers.guides[row.code] = row.guides;
    if (row.sections.length) transfers.sections[row.code] = row.sections;
  }
  return { catalog, transfers };
}

// Each request reads the current pointer together with all related records in
// one statement. A concurrent activation cannot mix snapshots within a page.
export function pathwayReader(db: Database) {
  const releases = planningTable("pathway_release");
  const current = planningTable("pathway_current");
  const programs = planningTable("pathway_program");
  const courses = planningTable("pathway_course");
  const active = `FROM ${current} a JOIN ${releases} r ON r.id=a.release AND r.format=1`;
  async function one(sql: string, params?: unknown[]) {
    const {
      rows: [row],
    } = await db.query(sql, params);
    if (!row || typeof row.release !== "string")
      throw Error("No published pathway release");
    return row as typeof row & { release: string };
  }
  async function readCourses(codes: string[]) {
    const row = await one(
      `SELECT r.id AS release,r.meta,r.sources,
      (SELECT json_agg(c) FROM ${courses} c WHERE c.release=r.id AND c.code=ANY($1::text[])) AS evidence
      ${active}`,
      [codes],
    );
    return {
      release: row.release,
      meta: releaseMetadata.parse(row.meta),
      ...evidence(row.sources, row.evidence ?? []),
    };
  }
  return {
    async index() {
      const row = await one(`SELECT r.id AS release,r.programs,
        (SELECT json_agg(p.summary ORDER BY p.position) FROM ${programs} p WHERE p.release=r.id) AS entries
        ${active}`);
      const entries = z.array(pathwaySummary).nonempty().parse(row.entries);
      if (entries.length !== row.programs)
        throw Error("Incomplete pathway index");
      return { release: row.release, programs: entries };
    },
    async major(code: string) {
      const row = await one(
        `SELECT r.id AS release,r.meta,r.sources,p.program,
        json_array_length(p.summary->'courses') AS total,
        (SELECT json_agg(c ORDER BY t.n)
          FROM json_array_elements_text(p.summary->'courses') WITH ORDINALITY t(code,n)
          JOIN ${courses} c ON c.release=r.id AND c.code=t.code) AS evidence
        ${active} LEFT JOIN ${programs} p ON p.release=r.id AND p.code=$1`,
        [code],
      );
      if (row.program === null) return { release: row.release, program: null };
      const program: Pathway = {
        ...programEvidence.parse(row.program),
        meta: releaseMetadata.parse(row.meta),
        ...evidence(row.sources, row.evidence),
      };
      if (
        program.code !== code ||
        Object.keys(program.catalog).length !== row.total
      )
        throw Error("Incomplete pathway evidence");
      return { release: row.release, program };
    },
    courses: readCourses,
    async course(code: string) {
      const { catalog, ...data } = await readCourses([code]);
      return {
        ...data,
        code,
        course: Object.hasOwn(catalog, code) ? catalog[code] : null,
      };
    },
  };
}
