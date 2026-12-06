import { rmpAdminTable } from "./admin-namespace.ts";
import {
  courseDecisionInput,
  type CourseDecisionInput,
} from "./admin-input.ts";
export class RmpDecisionError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}
export type AdminQuery = (
  sql: string,
  values?: unknown[],
) => Promise<{ rows: Record<string, unknown>[] }>;
type AppliedDecision = Pick<
  CourseDecisionInput,
  "professorId" | "campus" | "token"
> & { version: number };

/** Both arms use compare-and-swap. Only successful rows fire the existing audit trigger. */
export async function writeCourseDecisionRows(
  query: AdminQuery,
  items: CourseDecisionInput[],
  actor: string,
  env: NodeJS.ProcessEnv,
  proposalId?: string,
): Promise<AppliedDecision[]> {
  const table = rmpAdminTable("course_decision", env);
  const result = await query(
    `WITH requested AS MATERIALIZED (
      SELECT * FROM jsonb_to_recordset($1::jsonb) AS r("professorId" bigint,campus text,token text,action text,
        "courseKey" text,reason text,"evidenceUrls" jsonb,"expectedVersion" integer)
    ), inserted AS (
      INSERT INTO ${table} (professor_id,campus_code,raw_course_token,action,course_key,reason,evidence_urls,decided_by,proposal_id)
      SELECT "professorId",campus,token,action,"courseKey",reason,"evidenceUrls",$2,$3 FROM requested WHERE "expectedVersion"=0
      ON CONFLICT(professor_id,campus_code,raw_course_token) DO NOTHING
      RETURNING professor_id,campus_code,raw_course_token,version
    ), updated AS (
      UPDATE ${table} d SET action=r.action,course_key=r."courseKey",reason=r.reason,evidence_urls=r."evidenceUrls",
        decided_by=$2,proposal_id=$3,version=d.version+1,updated_at=now() FROM requested r
      WHERE r."expectedVersion">0 AND (d.professor_id,d.campus_code,d.raw_course_token)=(r."professorId",r.campus,r.token)
        AND d.version=r."expectedVersion" RETURNING d.professor_id,d.campus_code,d.raw_course_token,d.version
    )
    SELECT professor_id::text "professorId",campus_code campus,raw_course_token token,version
    FROM (SELECT * FROM inserted UNION ALL SELECT * FROM updated) applied`,
    [JSON.stringify(items), actor, proposalId ?? null],
  );
  return result.rows as AppliedDecision[];
}
export async function writeCourseDecision(
  query: AdminQuery,
  raw: CourseDecisionInput,
  actor: string,
  env: NodeJS.ProcessEnv = process.env,
  provenance: { proposalId?: string } = {},
) {
  const input = courseDecisionInput.parse(raw);
  const [applied] = await writeCourseDecisionRows(
    query,
    [input],
    actor,
    env,
    provenance.proposalId,
  );
  if (!applied) throw new RmpDecisionError("conflict");
  return { version: applied.version };
}
