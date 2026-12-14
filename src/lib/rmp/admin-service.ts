import type { PublicationRecorder } from "../user-data/publication.ts";
import { getDatabasePool } from "../db.ts";
import {
  adminRowsSQL,
  adminListSQL,
  adminRowFields,
  adminSourceFingerprint,
  reviewCountSQL,
} from "./admin-queries.ts";
import { rmpRecordFingerprint } from "./admin-fingerprint.ts";
import { rmpAdminTable } from "./admin-namespace.ts";
import {
  writeCourseDecision,
  RmpDecisionError,
  type AdminQuery,
} from "./admin-store.ts";
import type { AdminFilters, CourseDecisionInput } from "./admin-input.ts";
import type {
  RmpAdminRow,
  RmpAdminDetail,
  RmpAdminIdentityCandidate,
} from "./admin-types.ts";
import {
  loadOfficialCourseReferences,
  lookupOfficialCourseMetadata,
  type OfficialCourseReference,
  findExactOfficialCourseReferences,
  filterOfficialCourseReferences,
} from "./official-courses.ts";
let referenceCache: {
  expires: number;
  rows: OfficialCourseReference[];
} | null = null;
let referencePending: Promise<OfficialCourseReference[]> | null = null;
async function officialReferences() {
  if (!referenceCache || referenceCache.expires <= Date.now()) {
    if (!referencePending)
      referencePending = loadOfficialCourseReferences((sql, values) =>
        getDatabasePool().query(sql, values),
      )
        .then((rows) => {
          referenceCache = { expires: Date.now() + 60000, rows };
          return rows;
        })
        .finally(() => {
          referencePending = null;
        });
    await referencePending;
  }
  return referenceCache!.rows;
}
const escaped = (value: string) => value.replace(/[\\%_]/g, "\\$&");
export async function listRmpAdmin(input: AdminFilters) {
  const result = await getDatabasePool().query<{
    total: number;
    items: RmpAdminRow[];
  }>(adminListSQL(input.sort, input.direction), [
    escaped(input.course),
    escaped(input.professor),
    input.status,
    input.campus,
    escaped(input.keyword),
    input.pageSize,
    (input.page - 1) * input.pageSize,
    escaped(input.q),
    input.review,
  ]);
  return {
    ...result.rows[0],
    items: result.rows[0].items.map((row) => ({
      ...row,
      recordFingerprint: rmpRecordFingerprint(row),
    })),
    page: input.page,
    pageSize: input.pageSize,
  };
}
// Only these public-facing facts from a mapping may appear in the private inspector.
const evidenceStrings = (value: string) => `ARRAY(SELECT left(v #>> '{}',200)
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(${value})='array' THEN ${value} ELSE '[]'::jsonb END) v
  WHERE jsonb_typeof(v)='string' LIMIT 12)`;
export async function listIdentityCandidates(
  query: AdminQuery,
  professorId: string,
) {
  const result = await query(
    `SELECT m.name_dot_number username,i.display_name name,m.state,
    coalesce(nullif(m.evidence->>'reviewer',''),m.method) method,m.score,
    ${evidenceStrings("m.evidence->'campus_codes'")} campuses,
    ${evidenceStrings("i.departments")} departments,${evidenceStrings("m.evidence->'official_sources'")} sources,
    ${evidenceStrings("m.evidence->'course_matches'")} AS "courseMatches"
    FROM osu_rmp.professor_identity_map m JOIN osu_rmp.instructor_identity i USING(name_dot_number)
    WHERE m.professor_id=$1::bigint ORDER BY CASE m.state WHEN 'accepted' THEN 0 WHEN 'candidate' THEN 1
      WHEN 'rejected' THEN 2 ELSE 3 END,m.score DESC,m.name_dot_number LIMIT 12`,
    [professorId],
  );
  return result.rows as RmpAdminIdentityCandidate[];
}
export async function rmpAdminDetail(
  professorId: string,
  campus: string,
  token: string,
  options: { inspector?: boolean } = {},
): Promise<RmpAdminDetail | null> {
  const db = getDatabasePool();
  const item = await db.query<RmpAdminRow>(
    `${adminRowsSQL(process.env, "detail")} SELECT ${adminRowFields},${reviewCountSQL("rows")} AS "reviewCount",${adminSourceFingerprint("rows")} AS "sourceFingerprint" FROM rows`,
    [professorId, campus, token],
  );
  const row = item.rows[0];
  if (!row) return null;
  row.recordFingerprint = rmpRecordFingerprint(row);
  const [teaching, reviews, history, identityCandidates, candidateCourses] =
    await Promise.all([
      db.query<RmpAdminDetail["teaching"][number]>(
        `SELECT source,source_record_key,course_key,latest_term,campus_code FROM osu_rmp.instructor_course WHERE name_dot_number=$1 AND active ORDER BY campus_code,course_key,latest_term DESC LIMIT 300`,
        [row.username],
      ),
      db.query<RmpAdminDetail["reviews"][number]>(
        `SELECT legacy_id::text id,class_name course,coalesce(comment,'') comment,date_text date FROM osu_rmp.review WHERE professor_id=$1::bigint AND active AND osu_rmp.review_course_token(class_name)=$2 ORDER BY legacy_id DESC LIMIT 5`,
        [professorId, token],
      ),
      db.query<RmpAdminDetail["history"][number]>(
        `SELECT id::text,previous_decision,decision,recorded_at::text FROM ${rmpAdminTable("course_decision_audit")} WHERE professor_id=$1::bigint AND campus_code=$2 AND raw_course_token=$3 ORDER BY id DESC LIMIT 30`,
        [professorId, campus, token],
      ),
      options.inspector
        ? listIdentityCandidates(
            (sql, values) => db.query(sql, values),
            professorId,
          )
        : [],
      options.inspector && row.candidates.length
        ? lookupOfficialCourseMetadata(
            (sql, values) => db.query(sql, values),
            row.candidates.map((key) => ({ campus, key })),
          )
        : [],
    ]);
  return {
    row,
    identityCandidates,
    candidateCourses,
    teaching: teaching.rows,
    reviews: reviews.rows,
    history: history.rows,
  };
}
export async function searchOfficialCourses(
  search: string,
  campus: string = "ALL",
) {
  const exact = await findExactOfficialCourseReferences(
    (sql, values) => getDatabasePool().query(sql, values),
    search,
    campus,
  );
  if (exact !== null) return exact;
  return filterOfficialCourseReferences(
    await officialReferences(),
    search,
    campus,
  );
}
export async function decideRmpCourse(
  input: CourseDecisionInput,
  actor: string,
  audit: PublicationRecorder,
) {
  const db = await getDatabasePool().connect();
  try {
    await db.query("BEGIN");
    // Share the rebuild's advisory lock so its derived evidence cannot change
    // between validation and the audited decision. Source tables remain intact.
    await db.query("SET LOCAL lock_timeout='3s'");
    await db.query("SELECT pg_advisory_xact_lock(7241102917::bigint)");
    const exists = await db.query(
      `SELECT 1 FROM osu_rmp.course_identity_match WHERE professor_id=$1::bigint AND campus_code=$2 AND raw_course_token=$3`,
      [input.professorId, input.campus, input.token],
    );
    if (!exists.rows.length) throw new RmpDecisionError("unknown_label");
    if (input.action === "bind") {
      const official = await lookupOfficialCourseMetadata(
        (sql, values) => db.query(sql, values),
        [{ campus: input.campus, key: input.courseKey! }],
      );
      if (!official.length)
        throw new RmpDecisionError("unknown_official_course");
    }
    const result = await writeCourseDecision(
      (sql, values) => db.query(sql, values),
      input,
      actor,
    );
    await audit(
      db,
      "rmp.publish",
      input.professorId,
      [input.campus, input.token, input.action, input.expectedVersion].join(
        ":",
      ),
    );
    await db.query("COMMIT");
    return result;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}
