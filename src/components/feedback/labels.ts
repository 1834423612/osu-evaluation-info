import type { Feedback, FeedbackStatus } from "@/lib/feedback/protocol";
export function categoryLabel(category: Feedback["category"], zh: boolean) {
  return {
    bug: zh ? "运行问题" : "Bug",
    feature: zh ? "功能建议" : "Feature request",
    correction: zh ? "数据纠错" : "Data correction",
    report: zh ? "内容举报" : "Report content",
    other: zh ? "其他反馈" : "Other",
  }[category];
}
export function statusLabel(status: FeedbackStatus, zh: boolean) {
  return {
    new: zh ? "待处理" : "New",
    reviewing: zh ? "处理中" : "In review",
    resolved: zh ? "已解决" : "Resolved",
  }[status];
}
