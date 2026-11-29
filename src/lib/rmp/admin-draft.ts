import type { BatchIssue } from "./admin-batch";
type Identity = { professorId: string; campus: string; token: string };
const key = (row: Identity) =>
  JSON.stringify([row.professorId, row.campus, row.token]);
/** Editing fixes input errors; an evidence/version conflict still needs a reload. */
export function retainRmpDraftIssues(
  issues: readonly BatchIssue[],
  changed: readonly Identity[],
): BatchIssue[] {
  const keys = new Set(changed.map(key));
  return issues.filter(
    (issue) =>
      !keys.has(key(issue)) ||
      ["version_conflict", "evidence_changed"].includes(issue.code),
  );
}
