import type { Pool, PoolClient } from "pg";
import { validateSandbox } from "../development/validate.ts";
import {
  gradeOutcome,
  letterGrades,
  normalizeReportedGrade,
} from "./final-grades.ts";
import {
  referenceCareerKey,
  referenceCareers,
  type CampusWorkload,
  type ReferenceCareer,
} from "./reference-model.ts";
import {
  refCodeParts,
  referenceEdition,
  type RefTree,
  type Campus,
  type CatalogRule,
  type TermOffering,
  type ProgramCatalog,
  type Requisite,
} from "./reference-model.ts";

type CatalogRow = {
  code: string;
  term: string;
  course_id: string;
  offering_number: string;
  title: string;
  career: string;
  active: string | null;
  lo: string | null;
  hi: string | null;
  fetched_at: Date;
  tags?: string[] | null;
  verified: boolean;
  clauses:
    | {
        kind: string;
        text: string;
        parse: string;
        expression: unknown;
        mentions: string[];
      }[]
    | null;
};
function units(raw: string | null) {
  return raw !== null &&
    /^[0-9]{1,4}(?:\.[0-9]{1,6})?$/.test(raw) &&
    Number(raw) <= 99
    ? Number(raw)
    : null;
}
// An unrecognized minimum still requires review. Removing it would turn the
// prerequisite into an ordinary course with no grade threshold.
function minimumGrade(raw: unknown) {
  const grade =
    typeof raw === "string" ? normalizeReportedGrade(raw) : undefined;
  return grade &&
    letterGrades.some((g) => g === grade) &&
    gradeOutcome(grade) === "earned"
    ? grade
    : "unknown";
}
// Never project a parser's raw metadata into a browser or treat a prose mention as an AND.
function expression(value: unknown, depth = 0): Requisite | null {
  if (!value || typeof value !== "object" || depth > 16) return null;
  const node = value as Record<string, unknown>;
  if (typeof node.op !== "string" || !/^[a-z_]{1,50}$/.test(node.op))
    return null;
  const grade =
    node.grade !== undefined || node.op === "minimum_grade"
      ? { grade: minimumGrade(node.grade) }
      : {};
  if (node.op === "course") {
    if (typeof node.code !== "string") return null;
    if (refCodeParts(node.code))
      return { op: "course", code: node.code, ...grade };
    // ".XX" is a pattern, never an explicit course or a global alias.
    return /^[A-Z][A-Z& ]{1,11} \d{4}\.XX[A-Z]?$/.test(node.code)
      ? { op: "pattern", code: node.code, ...grade }
      : null;
  }
  if (node.arg) {
    const arg = expression(node.arg, depth + 1);
    if (!arg) return null;
    return { op: node.op, arg, ...grade };
  }
  if (node.op === "all" || node.op === "any") {
    if (
      !Array.isArray(node.args) ||
      !node.args.length ||
      node.args.length > 160
    )
      return null;
    const args = node.args.map((a) => expression(a, depth + 1));
    if (args.some((a) => !a)) return null;
    return { op: node.op, args: args as Requisite[] };
  }
  return { op: node.op };
}

export function projectOfferings(
  rows: CatalogRow[],
  campus: Campus,
): TermOffering[] {
  const totals = new Map<string, number>();
  for (const r of rows)
    totals.set(
      r.term + ":" + r.code,
      (totals.get(r.term + ":" + r.code) ?? 0) + 1,
    );
  return rows.map((r) => {
    const min = units(r.lo),
      max = units(r.hi);
    const status =
      totals.get(r.term + ":" + r.code)! > 1
        ? "ambiguous"
        : r.active !== "A"
          ? "inactive"
          : min === null || max === null || max < min
            ? "unknown"
            : min === max
              ? "fixed"
              : "variable";
    const rules: CatalogRule[] = r.verified
      ? (r.clauses ?? []).map((c) => ({
          kind: c.kind,
          text: c.text,
          parse: c.parse,
          mentions: c.mentions ?? [],
          expression: expression(c.expression),
        }))
      : [];
    return {
      term: r.term,
      campus,
      code: r.code,
      courseId: r.course_id,
      offering: r.offering_number,
      title: r.title,
      career: r.career,
      status,
      credits: status === "fixed" ? min : null,
      min,
      max,
      fetchedAt: new Date(r.fetched_at).toISOString(),
      ...(r.tags && {
        tags: [
          ...new Set(
            r.tags.filter((t) =>
              /^(?:CIV|F[1-8]|T[1-8]|H[1-8]|S[12])$/.test(t),
            ),
          ),
        ].sort(),
      }),
      verifiedRules: r.verified,
      rules,
    };
  });
}

// One cheap header read invalidates the per-process cache immediately after a publication.
export async function latest(client: Pick<PoolClient, "query">) {
  const pub = await client.query<{
    run_id: string;
    published_at: Date;
    terms: string[];
    complete: boolean;
  }>(`
     SELECT v.run_id,v.published_at,s.terms,(s.expected_sections=s.fetched_hits AND s.fetched_hits>0) complete
       FROM osu_catalog.snapshot_versions v JOIN osu_catalog.sync_runs s ON s.id=v.run_id
       WHERE s.status='complete' AND s.completed_at IS NOT NULL AND v.published_at IS NOT NULL
         AND v.published_at<=transaction_timestamp()
       ORDER BY v.published_at DESC,v.run_id DESC LIMIT 1`);
  return pub.rows[0];
}
export async function publicationKey(db: Pool) {
  try {
    const head = await latest(db);
    return head?.complete
      ? head.run_id + ":" + head.published_at.toISOString()
      : "unavailable";
  } catch (error) {
    if (["42P01", "3F000"].includes((error as { code?: string }).code ?? ""))
      return "unavailable";
    throw error;
  }
}

export async function loadReferenceOfferings(
  db: Pool,
  tree: RefTree,
  campus: Campus,
): Promise<ProgramCatalog> {
  const base: ProgramCatalog = {
    edition: referenceEdition,
    programId: tree.program.id,
    versionId: tree.version.id,
    campus,
    status: "unavailable",
    publication: null,
    publishedAt: null,
    terms: [],
    offerings: [],
  };
  const level = referenceCareerKey(tree.program);
  if (!tree.version.treeId || !level) return base;
  const codes = Array.from(
    new Set(tree.nodes.flatMap((n) => n.options)),
  ).flatMap((code) => refCodeParts(code) ?? []);
  return { ...base, ...(await batch(db, campus, level, { codes })) };
}

export async function loadCampusWorkload(
  db: Pool,
  campus: Campus,
  term: string,
  career: ReferenceCareer,
): Promise<CampusWorkload> {
  const { publication, offerings } = await batch(db, campus, career, { term });
  // The release02 development sandbox mirrors only selected sections. Its
  // immutable reference tables can still substantiate units for existing work
  // in exactly this semester. Do not extend the active catalog or report seats.
  let referenceHours: Record<string, number> | undefined;
  if (
    publication &&
    process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_WAHO_SANDBOX === "1" &&
    process.env.NEXT_PUBLIC_WAHO_REFERENCE_SOURCE === "archive"
  ) {
    validateSandbox(process.env);
    const result = await db.query<{ code: string; hours: string }>(
      `
      SELECT d.code, min(d.credits_min)::text AS hours
      FROM osu_planning_reference_20261212.course_offering o
      JOIN osu_planning_reference_20261212.course_definition d USING(definition_id)
      WHERE o.term_code=$1 AND o.campus_code=$2 AND d.career=$3
      GROUP BY d.code
      HAVING count(*)=1
        AND bool_and(o.verification='exact_match' AND d.status='A'
          AND o.course_id IS NOT NULL AND o.offering_number IS NOT NULL
          AND d.credits_min=d.credits_max AND d.credits_min>0 AND d.credits_min<=99)
      ORDER BY d.code`,
      [term, campus, referenceCareers[career]],
    );
    const present = new Set(offerings.map((row) => row.code));
    referenceHours = Object.fromEntries(
      result.rows.flatMap(({ code, hours }) => {
        const n = units(hours);
        return n !== null && n > 0 && refCodeParts(code) && !present.has(code)
          ? [[code, n]]
          : [];
      }),
    );
  }
  return {
    edition: referenceEdition,
    publication,
    campus,
    term,
    career,
    offerings,
    ...(referenceHours && { referenceHours }),
  };
}

// A program or a single public semester. Never accept personal course lists.
async function batch(
  db: Pool,
  campus: Campus,
  level: ReferenceCareer,
  filter:
    | { codes: NonNullable<ReturnType<typeof refCodeParts>>[] }
    | { term: string },
): Promise<
  Pick<
    ProgramCatalog,
    "publication" | "publishedAt" | "status" | "terms" | "offerings"
  >
> {
  const base = {
    status: "unavailable" as const,
    publication: null,
    publishedAt: null,
    terms: [],
    offerings: [],
  };
  const codes = "codes" in filter ? filter.codes : null;
  const client = await db.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const head = await latest(client);
    if (!head?.complete || !Array.isArray(head.terms)) {
      await client.query("COMMIT");
      return { ...base, status: "no_complete_publication" };
    }
    const terms = head.terms
      .filter(
        (t) =>
          /^1\d{2}[248]$/.test(t) && (!("term" in filter) || filter.term === t),
      )
      .sort();
    const career = referenceCareers[level];
    const { rows } =
      (!codes || codes.length) && career && terms.length
        ? await client.query<CatalogRow>(
            `
    WITH live AS MATERIALIZED (
      SELECT s.term_code,s.campus_code,s.course_id,s.offering_number,s.title,s.fetched_at,
        s.subject||' '||s.catalog_number code,s.data->>'academicCareer' career,
        s.data->>'minUnits' lo,s.data->>'maxUnits' hi,s.data->>'effectiveStatus' active,
        s.data->>'description' description,
        ARRAY(SELECT a->>'value' FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(s.data->'courseAttributes')='array'
               THEN s.data->'courseAttributes' ELSE '[]'::jsonb END) a
          WHERE (a->>'name'='GE2' AND a->>'value' ~ '^[FTSH][1-8]$')
             OR (a->>'name'='CIV' AND a->>'value'='CIV')) tags
      FROM osu_catalog.course_snapshots s
      ${codes ? "JOIN jsonb_to_recordset($1::jsonb) AS w(subject text,number text) ON s.subject=w.subject AND s.catalog_number=w.number" : ""}
      WHERE ${codes ? "" : "s.term_code=$1 AND "}s.last_seen_run=$2 AND s.term_code=ANY($3::text[]) AND s.campus_code=$4 AND s.data->>'academicCareer'=$5
    ), identity_match AS (
      SELECT l.*,d.definition_id FROM live l
      LEFT JOIN osu_planning_reference_20261212.course_offering o
        ON o.term_code=l.term_code AND o.campus_code=l.campus_code AND o.course_id=l.course_id
          AND o.offering_number=l.offering_number AND o.verification='exact_match'
      LEFT JOIN osu_planning_reference_20261212.course_definition d
        ON d.definition_id=o.definition_id AND d.code=l.code AND d.career=l.career AND d.title=l.title
          AND d.description=l.description AND d.status=l.active
    )
    SELECT m.code,m.tags,m.term_code AS term,m.course_id,m.offering_number,m.title,m.fetched_at,m.career,m.lo,m.hi,m.active,
      m.definition_id IS NOT NULL AS verified,
      (SELECT jsonb_agg(jsonb_build_object('kind',c.category,'text',c.literal,'parse',c.parse_status,'expression',c.expression,
         'mentions',ARRAY(SELECT DISTINCT x.mentioned_code FROM osu_planning_reference_20261212.course_mention x
           WHERE x.definition_id=c.definition_id AND x.clause_no=c.ordinal AND x.mentioned_code IS NOT NULL ORDER BY 1))
         ORDER BY c.ordinal)
       FROM osu_planning_reference_20261212.course_clause c WHERE c.definition_id=m.definition_id
        AND c.category NOT IN ('grading','cross_listing','recommendation','ge','repeat')) clauses
    FROM identity_match m ORDER BY m.term_code,m.code,m.course_id,m.offering_number`,
            [
              codes ? JSON.stringify(codes) : terms[0],
              head.run_id,
              terms,
              campus,
              career,
            ],
          )
        : { rows: [] as CatalogRow[] };
    await client.query("COMMIT");
    return {
      ...base,
      status: "published",
      publication: head.run_id,
      publishedAt: head.published_at.toISOString(),
      terms,
      offerings: projectOfferings(rows, campus),
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (["42P01", "3F000"].includes((error as { code?: string }).code ?? ""))
      return base;
    throw error;
  } finally {
    client.release();
  }
}
