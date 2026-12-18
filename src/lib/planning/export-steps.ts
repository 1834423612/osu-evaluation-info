import type { Locale } from "../i18n.ts";
import type { ImportProfile } from "./import-profile.ts";

export type ReportKind = Exclude<ImportProfile, "auto">;
export type Frame =
  | "nav"
  | "download"
  | "format"
  | "privacy"
  | "scope"
  | "print"
  | "version"
  | "expanded"
  | "constraints"
  | "programs"
  | "create"
  | "save";
type Step = { frame: Frame; title: string; detail: string };
export const reportNames = {
  student: "Student Plan",
  official: "Official",
  planned: "Planned",
} as const;

// Checked in BDP on 2026-12-17. The print dialog can default to Planned
// even when the main audit is Official. Expanded hides the Version selector.
export function exportSteps(
  kind: ReportKind,
  locale: Locale,
  standard = false,
): Step[] {
  const t = (en: string, zh: string) => (locale === "zh" ? zh : en);
  const label = reportNames[kind];
  const step = (frame: Frame, title: string, detail: string): Step => ({
    frame,
    title,
    detail,
  });
  if (kind === "student")
    return [
      step(
        "nav",
        t("Open your plan", "打开学期计划"),
        t(
          "In the BDP sidebar, select Plan your Path to see your semesters.",
          "登录 BDP，在左栏点 Plan your Path，进入学期计划。",
        ),
      ),
      step(
        "download",
        t("Select the download arrow", "点击下载箭头"),
        t(
          "At the top right, choose Download Plan, just left of the printer.",
          "在右上角点 Download Plan，它在打印机图标左边。",
        ),
      ),
      step(
        "format",
        t("Keep the Standard layout", "保留标准格式"),
        t(
          "In Export plan to PDF, leave Format set to Standard.",
          "在 Export plan to PDF 窗口中，将 Format 保持为 Standard。",
        ),
      ),
      step(
        "privacy",
        t("Choose what to include", "选择要保留的信息"),
        t(
          "Uncheck profile, activities and notes. Keep Include Grades only if you want grade import.",
          "取消勾选个人资料、活动和笔记。如需导入成绩，保留 Include Grades。",
        ),
      ),
      step(
        "create",
        t("Generate the plan", "生成计划报告"),
        t(
          "Select Create plan report. Wait for BDP to prepare the PDF.",
          "点击 Create plan report，等待 BDP 生成 PDF。",
        ),
      ),
      step(
        "save",
        t("Check the semesters", "核对学期和课程"),
        t(
          "Save the Student Plan PDF with selectable text. Return here and choose it for import.",
          "保存可选中文字的 Student Plan PDF，回到这里选择文件导入。",
        ),
      ),
    ];
  const official = kind === "official";
  return [
    step(
      "nav",
      t("Open your degree audit", "打开学业审核"),
      t(
        "Choose Track Progress in the BDP sidebar. Its printer offers the detailed audit.",
        "在 BDP 左栏点 Track Progress。这里的打印菜单提供详细审核格式。",
      ),
    ),
    step(
      "scope",
      t("Check the " + label + " view", "核对 " + label + " 视图"),
      official
        ? t(
            "On the Progress tab, select Official and expand your declared program to check its requirements.",
            "在 Progress 页签选 Official，展开已申报的专业，核对要求。",
          )
        : t(
            "Select Planned. Expand the intended program and check that its requirements are visible before printing.",
            "选择 Planned，展开目标专业，确认能看到该专业的要求后再打印。",
          ),
    ),
    step(
      "print",
      t("Open print options", "打开打印选项"),
      t(
        "Select the printer at the top right of Track Progress, labelled Print Audit Report.",
        "点 Track Progress 右上角的打印机图标 Print Audit Report。",
      ),
    ),
    step(
      "version",
      t("Verify " + label + " in the dialog", "在打印窗口确认 " + label),
      t(
        "With Format on Standard, select " +
          label +
          " under Version. The dialog can default to Planned.",
        "先保留 Standard，在 Version 选 " +
          label +
          "。打印窗口可能默认选中 Planned。",
      ),
    ),
    ...(standard
      ? [
          step(
            "programs",
            t("Check your programs", "核对要包含的项目"),
            t(
              "Keep Standard. Under Include Programs, check the programs you need. This format gives an overview.",
              "保留 Standard，在 Include Programs 勾选需要的项目。此格式用于查看概览。",
            ),
          ),
        ]
      : [
          step(
            "expanded",
            t("Choose the detailed format", "选择详细格式"),
            t(
              "Change Format to Expanded (Beta). Version disappears. If unavailable, use the Standard guide.",
              "将 Format 改为 Expanded (Beta)，此时 Version 会隐藏。没有该选项时可看 Standard 演示。",
            ),
          ),
          step(
            "constraints",
            t("Include the full rules", "包含完整规则"),
            t(
              "Check Include all constraints to include rules beyond individual courses.",
              "勾选 Include all constraints，以包含单门课程以外的条件。",
            ),
          ),
        ]),
    step(
      "create",
      t("Generate the audit", "生成审核报告"),
      t(
        "Select Create audit report and wait for the preview.",
        "点 Create audit report，等待审核报告预览。",
      ),
    ),
    step(
      "save",
      t("Check the PDF before importing", "保存前再核对一次"),
      t(
        "Confirm " +
          label +
          " and the intended program in the output. Save as PDF with headers and footers off.",
        "核对报告中的 " +
          label +
          " 和目标专业。如出现打印窗口，选另存为 PDF 并关闭页眉页脚。",
      ),
    ),
  ];
}
