import { z } from "zod";
import { adminDetailSchema } from "./admin-input.ts";
import { assistanceKey, type AssistanceGroup } from "./assistance-types.ts";
import { AssistanceError } from "./assistance-store.ts";
import type { AdminQuery } from "./admin-store.ts";
import type { CatalogCourse } from "../catalog/types";
import {
  PUBLIC_RMP_PROFILE_SOURCE_SQL,
  PUBLIC_RMP_REVIEW_SOURCE_SQL,
} from "./library-queries.ts";

// Deliberately limited to facts that existing unauthenticated public APIs serve.
// No private identity-map records, account IDs, emails, audit actors or raw payloads.
export const assistanceSourceKinds = ["profile", "reviews", "courses"] as const;
export const publicCourseSourceFields = [
  "subject",
  "catalogNumber",
  "title",
  "description",
  "campusCode",
  "termCode",
] as const satisfies readonly (keyof CatalogCourse)[];
export const assistanceSourceFields = {
  profile: Object.keys(PUBLIC_RMP_PROFILE_SOURCE_SQL),
  reviews: Object.keys(PUBLIC_RMP_REVIEW_SOURCE_SQL),
  courses: publicCourseSourceFields,
};
const inputSchema = adminDetailSchema
  .extend({
    kind: z.enum(assistanceSourceKinds),
    offset: z.coerce.number().int().min(0).max(10_000_000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
export const accessSourceInput = inputSchema.extend({ recordFingerprint:z.string().regex(/^[a-f0-9]{64}$/) }).strict();
export type AssistanceSourceInput = z.infer<typeof inputSchema>;
export function parseAssistanceSourceInput(params: URLSearchParams) {
  return inputSchema.parse(Object.fromEntries(params));
}
type Group = Pick<
  AssistanceGroup,
  "professorId" | "campus" | "token" | "username"
> & {
  candidates?: { key: string }[];
  currentCourseKey?: string | null;
  teaching?: { courseKey: string }[];
};
const fields = (columns: Record<string, string>) =>
  Object.entries(columns)
    .map(([key, sql]) => `${sql} AS "${key}"`)
    .join(",");

/** Complete public facts within one human-created job group, with bounded pages. */
export async function readAssistanceSourcePage(
  query: AdminQuery,
  raw: AssistanceSourceInput,
  group: Group,
) {
  const input = inputSchema.parse(raw);
  if (assistanceKey(input) !== assistanceKey(group))
    throw new AssistanceError("scope");
  let sql: string, order: string;
  const values: unknown[] = [input.professorId, input.token];
  switch (input.kind) {
    case "reviews":
      sql = `SELECT ${fields(PUBLIC_RMP_REVIEW_SOURCE_SQL)} FROM osu_rmp.review
        WHERE professor_id=$1::bigint AND osu_rmp.review_course_token(class_name)=$2`;
      order = "id::bigint DESC";
      break;
    case "profile":
      sql = `SELECT ${fields(PUBLIC_RMP_PROFILE_SOURCE_SQL)} FROM osu_rmp.professor p
        WHERE p.legacy_id=$1::bigint AND $2::text IS NOT NULL`;
      order = "id";
      break;
    case "courses": {
      // Keys are frozen in the already-authorized job manifest. Never traverse
      // private identity mappings or expand the bearer capability to new people.
      const keys = [
        ...new Set([
          ...(group.candidates ?? []).map((item) => item.key),
          ...(group.teaching ?? []).map((item) => item.courseKey),
          ...(group.currentCourseKey ? [group.currentCourseKey] : []),
        ]),
      ];
      values.push(group.campus, keys);
      sql = `SELECT DISTINCT c.subject,c.catalog_number AS "catalogNumber",c.title,c.description,
        c.campus_code AS "campusCode",c.term_code AS "termCode" FROM osu_catalog.course_snapshots c
        JOIN osu_catalog.snapshot_versions v ON v.run_id=c.last_seen_run AND v.published_at IS NOT NULL
        JOIN osu_catalog.sync_runs r ON r.id=v.run_id AND r.status='complete'
        WHERE c.campus_code=$3 AND $1::bigint IS NOT NULL AND $2::text IS NOT NULL
          AND replace(c.subject,'-','')||c.catalog_number=ANY($4::text[])`;
      order = '"termCode" DESC,subject,"catalogNumber",title,description';
      break;
    }
  }
  const limitIndex = values.push(input.limit),
    offsetIndex = values.push(input.offset);
  const result = await query(
    `WITH matching AS MATERIALIZED (${sql}), page AS (
    SELECT * FROM matching ORDER BY ${order} LIMIT $${limitIndex} OFFSET $${offsetIndex}
  ) SELECT (SELECT count(*)::int FROM matching) total,
    coalesce(jsonb_agg(to_jsonb(page) ORDER BY ${order}),'[]'::jsonb) items FROM page`,
    values,
  );
  const row = result.rows[0] as {
    total: number;
    items: Record<string, unknown>[];
  };
  return {
    kind: input.kind,
    professorId: input.professorId,
    campus: input.campus,
    token: input.token,
    total: row.total,
    offset: input.offset,
    limit: input.limit,
    nextOffset:
      input.offset + row.items.length < row.total
        ? input.offset + row.items.length
        : null,
    fields: assistanceSourceFields[input.kind],
    items: row.items,
  };
}
