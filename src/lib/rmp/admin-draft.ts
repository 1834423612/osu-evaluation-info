import type { BatchIssue } from "./admin-batch";
type Identity = Pick<RmpAdminRow, "professorId" | "campus" | "token">;
import type { RmpAdminRow } from "./admin-types";
import type { BatchDecisionItem } from "./admin-input";

export type GridAction = "" | BatchDecisionItem["action"];
export type GridFields = {
  action: GridAction;
  course: string;
  reason: string;
  links: string;
};
export type GridDraft = { row: RmpAdminRow; fields: GridFields };
export const gridKey = (
  row: Pick<RmpAdminRow, "professorId" | "campus" | "token">,
) => JSON.stringify([row.professorId, row.campus, row.token]);
export const GRID_LIMIT = 100;
export const courseCode = (s: string) =>
  s.trim().toUpperCase().replace(/\s+/g, "");
export function gridFields(row: RmpAdminRow): GridFields {
  return {
    action:
      row.state === "rejected"
        ? "reject"
        : row.state === "unbound"
          ? "unbind"
          : row.courseKey
            ? "bind"
            : "",
    course: row.courseKey ?? "",
    reason: row.manualReason ?? "",
    links: row.evidenceUrls.join("\n"),
  };
}
export function updateFields(
  row: RmpAdminRow,
  previous: GridFields,
  patch: Partial<GridFields>,
): GridFields {
  const next = { ...previous, ...patch };
  if (patch.action === "unbind" || patch.action === "reject") next.course = "";
  else if (patch.course !== undefined && patch.action === undefined) {
    if (courseCode(next.course)) next.action = "bind";
    else if (!row.courseKey && previous.action === "bind")
      next.action = gridFields(row).action;
  }
  return next;
}
export function editedFields(row: RmpAdminRow, fields: GridFields) {
  const before = gridFields(row);
  return (Object.keys(before) as (keyof GridFields)[]).filter((k) =>
    k === "course"
      ? courseCode(before.course) !== courseCode(fields.course)
      : before[k].trim() !== fields[k].trim(),
  );
}
export function draftIssue({ row, fields }: GridDraft) {
  if (!row.recordFingerprint) return "evidence_changed";
  if (!fields.action) return "missing_action";
  if (
    fields.action === "bind" &&
    !/^[A-Z]{2,20}\d{3,5}(?:\.\d{1,3})?[A-Z]{0,2}$/.test(
      courseCode(fields.course),
    )
  )
    return "invalid_course";
  if (fields.reason.trim().length < 3 || fields.reason.trim().length > 2000)
    return "invalid_reason";
  const links = fields.links
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (
    links.length > 12 ||
    links.some((link) => {
      try {
        const url = new URL(link);
        return (
          url.protocol !== "https:" ||
          !!url.username ||
          !!url.password ||
          link.length > 2000
        );
      } catch {
        return true;
      }
    })
  )
    return "invalid_links";
  return null;
}
export function decisionItem({ row, fields }: GridDraft): BatchDecisionItem {
  if (!fields.action || !row.recordFingerprint)
    throw Error("incomplete_decision");
  return {
    professorId: row.professorId,
    campus: row.campus as BatchDecisionItem["campus"],
    token: row.token,
    expectedVersion: row.version,
    recordFingerprint: row.recordFingerprint,
    action: fields.action,
    courseKey: fields.action === "bind" ? courseCode(fields.course) : null,
    reason: fields.reason.trim(),
    evidenceUrls: fields.links
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean),
  };
}
export const gridStates: Record<string, [string, string]> = {
  all: ["All binding states", "全部绑定状态"],
  pending: ["Unresolved, ambiguous or stale", "未解析、有歧义或来源已变"],
  accepted: ["Auto-matched", "自动匹配"],
  ambiguous: ["Ambiguous", "有歧义"],
  unresolved: ["Unresolved", "未解析"],
  stale: ["Stale source", "来源已变"],
  bound: ["Bound", "已绑定"],
  unbound: ["Unbound", "已解绑"],
  rejected: ["Rejected", "已拒绝"],
};
export const gridReviewStates = {
  all: ["All review states", "全部核对状态"],
  unreviewed: ["No review decision", "未核对（无决定）"],
  reviewed: ["Administrator reviewed", "管理员已核对"],
  ai: ["AI published", "AI 已发布"],
} as const;
export function gridError(code: string, zh: boolean) {
  const errors: Record<string, [string, string]> = {
    version_conflict: [
      "Decision changed. Compare the latest record.",
      "绑定已被修改，请对照最新记录。",
    ],
    evidence_changed: [
      "Evidence changed. Compare the latest record.",
      "证据已变化，请对照最新记录。",
    ],
    unknown_official_course: [
      "Course not found on this campus.",
      "该校区未找到此课程。",
    ],
    missing_source: [
      "Source record is no longer available.",
      "来源记录已不存在。",
    ],
    invalid_course: [
      "Enter an official course code.",
      "请填写完整的官方课号。",
    ],
    invalid_reason: [
      "Enter a reason (3–2,000 characters).",
      "请填写 3–2,000 字的理由。",
    ],
    invalid_links: [
      "Use up to 12 HTTPS links, one per line.",
      "最多 12 个 HTTPS 链接，每行一个。",
    ],
    missing_action: ["Choose a binding action.", "请选择绑定操作。"],
    unavailable: [
      "Request failed. Your edits are still here.",
      "请求失败，修改已保留。",
    ],
    capacity: [
      "One save supports up to 100 changed rows.",
      "每次最多可提交 100 行修改。",
    ],
    paste_range: [
      "Paste one column within the visible editable rows.",
      "请在当前页可编辑行内粘贴单列数据。",
    ],
    forbidden: ["Administrator access required.", "需要管理员权限。"],
  };
  return (errors[code === "unknown_label" ? "missing_source" : code] ??
    errors.unavailable)[zh ? 1 : 0];
}

/** Editing fixes input errors; an evidence/version conflict still needs a reload. */
export function retainRmpDraftIssues(
  issues: readonly BatchIssue[],
  changed: readonly Identity[],
): BatchIssue[] {
  const keys = new Set(changed.map(gridKey));
  return issues.filter(
    (issue) =>
      !keys.has(gridKey(issue)) ||
      ["version_conflict", "evidence_changed"].includes(issue.code),
  );
}
