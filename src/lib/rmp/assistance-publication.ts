import { z } from "zod";
import {
  RmpBatchError,
  rmpDecisionKey,
  type BatchIssue,
} from "./admin-batch.ts";
import type { BatchDecisionItem } from "./admin-input.ts";
import type { RmpAdminRow } from "./admin-types.ts";
import type { AdminQuery } from "./admin-store.ts";
import { lookupOfficialCourseMetadata } from "./official-courses.ts";
import { safeEvidenceUrl } from "./assistance-types.ts";

const courseParts = /^([A-Z]*)([0-9]+(?:\.[0-9]+)?[A-Z]*)$/;
const historicalEvidence = z.object({
  first_review: z.iso.date(),
  last_review: z.iso.date(),
  sources: z.array(safeEvidenceUrl).min(1),
});

function reviewedNumberChange(
  row: RmpAdminRow,
  target: string,
  sourceNumber: string,
  targetNumber: string,
) {
  if (row.automaticState !== "accepted" || row.automaticCourseKey !== target)
    return false;
  if (row.reason === "compact_decimal")
    return (
      targetNumber.includes(".") &&
      sourceNumber === targetNumber.replace(".", "")
    );
  return (
    row.reason === "quarter_course_equivalent" &&
    historicalEvidence.safeParse(row.evidence.course_equivalence).success
  );
}

export async function validateAiPublication(
  query: AdminQuery,
  items: BatchDecisionItem[],
  rows: RmpAdminRow[],
) {
  const current = new Map(rows.map((row) => [rmpDecisionKey(row), row]));
  const issues: BatchIssue[] = [];
  const aliases: BatchDecisionItem[] = [];
  const teachingChecks: {
    professorId: string;
    campus: string;
    token: string;
    number: string;
    username: string;
    target: string;
  }[] = [];
  const flag = (
    identity: { professorId: string; campus: string; token: string },
    code: string,
    reason: string,
  ) => {
    const { professorId, campus, token } = identity;
    issues.push({ professorId, campus, token, code, reason });
  };
  for (const item of items) {
    const row = current.get(rmpDecisionKey(item))!;
    const source = courseParts.exec(item.token);
    // The publish input requires bind and a valid official target.
    const target = item.courseKey!;
    const [, targetSubject, number] = courseParts.exec(target)!;
    if (!source || source[2] !== number) {
      if (!source?.[1] || !reviewedNumberChange(row, target, source[2], number))
        flag(
          item,
          "ai_course_number_change_unverified",
          "The course number, decimal or suffix differs without an accepted deterministic equivalence. Submit for human review.",
        );
      continue;
    }
    if (source[1]) {
      if (source[1] === targetSubject) continue;
      // Explicit matcher rules include reviewed renames whose abbreviations have
      // very different spellings. A previous human target never grants this path.
      if (
        row.automaticState === "accepted" &&
        row.automaticCourseKey === target &&
        [
          "subject_alias",
          "renamed_course_subject",
          "verified_legacy_shorthand",
        ].includes(row.reason)
      )
        continue;
      const prefixMatches =
        source[1].length >= 2 && targetSubject.startsWith(source[1]);
      const listed = row.candidates.includes(target);
      const compatible = listed || (prefixMatches && !row.candidates.length);
      if (
        !compatible ||
        (row.automaticState === "accepted" && row.automaticCourseKey !== target)
      ) {
        flag(
          item,
          "ai_course_subject_unverified",
          "The source subject does not support this target. A shared course number cannot establish an alias. Submit for human review.",
        );
        continue;
      }
      aliases.push(item);
      const department = row.department.toUpperCase().replace(/[^A-Z]/g, "");
      if (prefixMatches && department === targetSubject) continue;
    }
    if (row.identityState !== "accepted" || !row.username) {
      flag(
        item,
        "ai_verified_instructor_required",
        "This label needs an accepted instructor identity to verify an official teaching match. Submit for human review.",
      );
      continue;
    }
    teachingChecks.push({
      number,
      professorId: item.professorId,
      campus: item.campus,
      token: item.token,
      username: row.username,
      target,
    });
  }

  if (aliases.length) {
    // A real same-campus literal cannot be reinterpreted as another subject
    // solely from a prefix, a department label or the teacher's other classes.
    const literal = new Set(
      (
        await lookupOfficialCourseMetadata(
          query,
          aliases.map((item) => ({ campus: item.campus, key: item.token })),
        )
      ).map((course) => course.campus + ":" + course.key),
    );
    for (const item of aliases) {
      if (
        literal.has(item.campus + ":" + item.token) &&
        !issues.some((issue) => rmpDecisionKey(issue) === rmpDecisionKey(item))
      )
        flag(
          item,
          "ai_course_subject_unverified",
          "The source label already names a different official course at this campus. Submit for human review.",
        );
    }
  }
  if (teachingChecks.length) {
    // The export contains a bounded teaching sample. Check every active official fact
    // for these instructors, campuses and exact catalog numbers in one database query.
    const result = await query(
      `WITH requests AS (
      SELECT * FROM jsonb_to_recordset($1::jsonb) AS r("professorId" text,campus text,token text,number text,username text,target text)
    ) SELECT r."professorId",r.campus,r.token,r.target,
      count(DISTINCT ic.course_key)::int AS count, bool_or(ic.course_key=r.target) AS taught
      FROM requests r LEFT JOIN osu_rmp.instructor_course ic ON ic.name_dot_number=r.username AND ic.campus_code=r.campus
      AND ic.catalog_number=r.number AND ic.active AND ic.source IN ('official_catalog','official_evaluation')
      GROUP BY r."professorId",r.campus,r.token,r.target`,
      [JSON.stringify(teachingChecks)],
    );
    for (const row of result.rows) {
      const identity = {
        professorId: String(row.professorId),
        campus: String(row.campus),
        token: String(row.token),
      };
      if (
        issues.some(
          (issue) => rmpDecisionKey(issue) === rmpDecisionKey(identity),
        )
      )
        continue;
      if (Number(row.count) > 1)
        flag(
          identity,
          "ai_teaching_number_ambiguous",
          "Official teaching records list multiple courses with this exact number at the campus. Submit for human review.",
        );
      else if (row.taught !== true)
        flag(
          identity,
          "ai_teaching_target_unverified",
          "No active official teaching record links this instructor to the exact target at this campus. Submit for human review.",
        );
    }
  }
  if (issues.length) throw new RmpBatchError("batch_invalid", issues);
}
