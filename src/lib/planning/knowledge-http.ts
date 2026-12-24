import { z } from "zod";
import { planningSchema, planningTable as t } from "./namespace.ts";
import { knowledgeScope, knowledgeKinds, termOrdinal } from "./knowledge.ts";
import { publicUrl } from "./curriculum.ts";

const terms = {
  先修: "eligibility",
  学位: "degree requirement",
  录取: "admission",
  校区: "campus change",
  负担: "workload",
  示例: "example sequence",
  建议: "advisory",
} as const;
const query = knowledgeScope.extend({
  term: z.string().regex(/^(SP|SU|AU)20\d\d$/),
  course: z
    .string()
    .regex(/^[A-Z][A-Z&]{1,11} \d{4}(?:\.\d{1,2})?[A-Z]?$/)
    .optional(),
  kind: z.enum(knowledgeKinds).optional(),
  release: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  keyword: z.enum([...Object.keys(terms), ...Object.values(terms)]).optional(),
  page: z
    .string()
    .regex(/^[1-9]\d{0,2}$/)
    .optional(),
});
type Filters = z.infer<typeof query>;
type Reader = (input: Filters) => Promise<unknown>;
type ReaderDb = {
  query: (
    sql: string,
    values: unknown[],
  ) => Promise<{ rows: Record<string, unknown>[] }>;
};
export async function readKnowledge(request: Request, read: Reader) {
  const params = new URL(request.url).searchParams;
  const input = query.safeParse(Object.fromEntries(params));
  const response = (status: number, body: unknown) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  if (!input.success || params.size !== new Set(params.keys()).size)
    return response(400, { error: "invalid-query" });
  try {
    const data = await read(input.data);
    return data
      ? response(200, data)
      : response(503, { status: "unavailable" });
  } catch {
    return response(503, { status: "unavailable" });
  }
}

export async function searchKnowledge(db: ReaderDb, filters: Filters) {
  const { term, course, kind, release, keyword, page, ...scope } =
    query.parse(filters);
  const search =
    keyword && Object.hasOwn(terms, keyword)
      ? terms[keyword as keyof typeof terms]
      : keyword;
  const statement = [
    "SELECT a.release_id,r.manifest->>'referenceEdition' AS edition,r.manifest->>'catalogPublication' AS publication,results.*",
    "FROM " +
      t("knowledge_active") +
      " a JOIN " +
      t("knowledge_release") +
      " r USING(release_id)",
    "LEFT JOIN LATERAL (SELECT c.claim_id,c.kind,c.course,c.scope,m.state,c.predicate->\'rule\'->>\'before\' AS before_course,c.predicate->\'rule\'->>\'term\' AS workload_term,c.predicate->\'rule\'->>\'classNumber\' AS class_number,c.predicate->\'rule\'->\'weeklyHours\' AS weekly_hours,c.predicate->>'from' AS starts,c.predicate->>'until' AS ends,",
    "s.canonical_url,b.locator,CASE WHEN s.policy->>'excerpt'='true' THEN b.excerpt END AS excerpt,v.reviewed_at,",
    "ts_rank(to_tsvector('english',c.search_text),plainto_tsquery('english',$6)) AS rank",
    "FROM " +
      t("knowledge_member") +
      " m JOIN " +
      t("academic_claim") +
      " c USING(claim_id)",
    "JOIN " +
      t("claim_review") +
      " v ON v.review_id=m.review_id AND v.claim_id=c.claim_id AND v.digest=c.claim_id",
    "JOIN " + t("academic_source") + " s USING(source_key)",
    "JOIN " +
      t("claim_evidence") +
      " e ON e.claim_id=c.claim_id AND e.relation='supports'",
    "JOIN " + t("evidence_span") + " b USING(span_id)",
    "JOIN " +
      t("source_extraction") +
      " x ON x.id=b.extraction_id AND x.source_id=s.last_success_document_id",
    "WHERE m.release_id=a.release_id AND c.scope=$1::jsonb AND c.effective_from<=$2 AND c.until_exclusive>$2",
    "AND (c.kind!='workload' OR (c.predicate->'rule'->>'term'=$8 AND " +
      planningSchema() +
      ".workload_current(c.predicate->'rule'->'archive')))",
    "AND s.status='available' AND s.next_check_at>now() AND s.policy->>'display'='true'",
    "AND v.decision='approved' AND v.reviewed_at<=now() AND NOT EXISTS (SELECT 1 FROM " +
      t("claim_review") +
      " later WHERE later.claim_id=c.claim_id AND later.reviewed_at>v.reviewed_at)",
    "AND ($3::text IS NULL OR c.course=$3) AND ($4::text IS NULL OR c.kind=$4)",
    "AND ($6::text IS NULL OR to_tsvector('english',c.search_text) @@ plainto_tsquery('english',$6))",
    "ORDER BY rank DESC,c.claim_id LIMIT 25 OFFSET $7) results ON true",
    "WHERE a.channel='development' AND ($5::text IS NULL OR a.release_id=$5)",
    "ORDER BY results.rank DESC,results.claim_id",
  ].join(" ");
  const { rows } = await db.query(statement, [
    JSON.stringify(scope),
    termOrdinal(term),
    course ?? null,
    kind ?? null,
    release ?? null,
    search ?? null,
    24 * (Number(page ?? 1) - 1),
    term,
  ]);
  if (!rows.length) return null;
  const first = rows[0];
  return {
    scope,
    term,
    knowledgeRelease: first.release_id,
    referenceEdition: first.edition,
    catalogPublication: first.publication,
    hasMore: rows.length > 24,
    items: rows
      .filter((row) => row.claim_id)
      .slice(0, 24)
      .map((row) => {
        const loc = z
          .strictObject({
            block: z.number().int(),
            start: z.number().int(),
            end: z.number().int(),
          })
          .parse(row.locator);
        const excerpt = z
          .string()
          .regex(/^[A-Z0-9&(),. ]{1,240}$/i)
          .nullable()
          .parse(row.excerpt);
        const projected =
          row.state === "review"
            ? { kind: "conflict", status: "review" }
            : row.kind === "example_sequence"
              ? {
                  kind: row.kind,
                  before: query.shape.course.unwrap().parse(row.before_course),
                  status: "approved",
                }
              : row.kind === "workload"
                ? {
                    kind: row.kind,
                    term,
                    classNumber: z
                      .string()
                      .regex(/^\d{1,12}$/)
                      .parse(row.class_number),
                    weeklyHours: z
                      .number()
                      .min(0)
                      .max(168)
                      .parse(row.weekly_hours),
                    status: "approved",
                  }
                : { kind: row.kind, status: "approved" };
        return {
          ...projected,
          claim: row.claim_id,
          course: row.course,
          scope: knowledgeScope.parse(row.scope),
          from: row.starts,
          untilExclusive: row.ends,
          source: publicUrl.parse(row.canonical_url),
          locator: loc,
          excerpt,
          reviewedAt: row.reviewed_at,
        };
      }),
  };
}
