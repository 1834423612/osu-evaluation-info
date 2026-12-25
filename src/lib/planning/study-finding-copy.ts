import type { Finding } from "./study-assessment.ts";
export const sections = {
  entry: ["Eligibility", "修读资格"],
  offerings: ["Offerings and credits", "开课与学分"],
  campus: ["Campus and permission", "校区与许可"],
  degree: ["Degree requirements", "专业要求"],
  meetings: ["Class sections", "班次"],
  search: ["Search limits", "搜索范围"],
} as const;
export type Group = keyof typeof sections;
export const reasons = {
  forecast_only: [
    "offerings",
    "Check the forecast against the next catalog",
    "目录发布后核对预测课程",
  ],
  rule_conflict: ["entry", "Two rules disagree", "核对适用的规则版本"],
  rule_incomplete: ["entry", "Check the course conditions", "核对修读条件"],
  degree_unmapped: [
    "degree",
    "Check which requirements count in BDP",
    "在 BDP 核对学位要求",
  ],
  entry_pending: ["entry", "Confirm college admission", "确认学院录取状态"],
  specialization_pending: [
    "entry",
    "Confirm when your major takes effect",
    "确认专业生效学期",
  ],
  standing_unknown: [
    "entry",
    "Check credits earned before enrollment",
    "核对此前已获学分",
  ],
  visit_review: [
    "campus",
    "Check visiting campus permission",
    "确认跨校选课许可",
  ],
  visit_blocked: ["campus", "Resolve the campus conflict", "处理跨校冲突"],
  hours_unknown: ["offerings", "Check missing credits", "补充未确认的学分"],
  load_exceeded: [
    "offerings",
    "Check space in the term and the credit limit",
    "核对学期余量与学分上限",
  ],
  last_window: [
    "offerings",
    "Check the last available term",
    "核对最后可选学期",
  ],
  no_alternate_found: [
    "offerings",
    "No other term found yet",
    "尚未找到其他可行学期",
  ],
  search_incomplete: [
    "search",
    "More schedules may be possible",
    "搜索未完成，可能还有其他排法",
  ],
  section_unverified: [
    "meetings",
    "Check times, seats and linked sections",
    "核对班次时间、名额和关联实验",
  ],
  existing_conflict: ["entry", "Check the existing schedule", "核对已有安排"],
  transition_review: [
    "campus",
    "Check when the campus change takes effect",
    "核对转校生效学期",
  ],
  prerequisite_unmet: [
    "entry",
    "Check prerequisites and eligibility",
    "核对先修课和修读资格",
  ],
  credit_shortfall: [
    "degree",
    "Review the difference from your credit target",
    "核对距离学分目标的差额",
  ],
  source_unavailable: [
    "offerings",
    "Check missing course information",
    "核对缺失的课程资料",
  ],
} as const satisfies Record<Finding["code"], readonly [Group, string, string]>;
