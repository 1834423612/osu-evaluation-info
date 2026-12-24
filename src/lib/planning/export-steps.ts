import type { Locale } from "../i18n.ts";

export const reportNames = {
  student: "Student Plan",
  official: "Official",
  planned: "Planned",
  transfer: "Transfers",
} as const;

export type ReportKind = keyof typeof reportNames;
export type ExportFormat = "Standard" | "Compact" | "Expanded";
export function exportFormats(kind: ReportKind): ExportFormat[] {
  if (kind === "transfer") return [];
  return kind === "student"
    ? ["Standard"]
    : ["Expanded", "Standard", "Compact"];
}

export type Frame =
  | "nav"
  | "download"
  | "format"
  | "compact"
  | "privacy"
  | "scope"
  | "print"
  | "version"
  | "expanded"
  | "constraints"
  | "details"
  | "compactDetails"
  | "programs"
  | "transfers"
  | "transcript"
  | "create"
  | "save";
type Step = { frame: Frame; title: string; detail: string };

// The page and print dialog can disagree. Expanded follows the loaded
// Progress view. Standard and Compact expose a separate Version choice.
export function exportSteps(
  kind: ReportKind,
  locale: Locale,
  format: ExportFormat = exportFormats(kind)[0],
): Step[] {
  const t = (en: string, zh: string) => (locale === "zh" ? zh : en);
  const label = reportNames[kind];
  const step = (frame: Frame, title: string, detail: string): Step => ({
    frame,
    title,
    detail,
  });
  const nav = step(
    "nav",
    t("Open Track Progress", "打开 Track Progress"),
    t(
      "Select Track Progress in the BDP sidebar.",
      "在 BDP 左栏点 Track Progress。",
    ),
  );
  if (kind === "transfer")
    return [
      nav,
      step(
        "transfers",
        t("Find your transfer schools", "找到转学来源"),
        t(
          "Select Transfers to list the schools on your record.",
          "点 Transfers，查看列出的转学来源学校。",
        ),
      ),
      step(
        "transcript",
        t("Choose a school", "选择学校"),
        t(
          "Select Print Transcript beside the school you want to export.",
          "点学校旁边的 Print Transcript。",
        ),
      ),
      step(
        "save",
        t("Save one PDF per school", "一校一份 PDF"),
        t(
          "Save as PDF. Repeat for each school, then import the files together.",
          "选 Save as PDF。为每所学校分别保存，再一起导入。",
        ),
      ),
    ];
  const compact = step(
    "compact",
    t("Select Compact", "选择紧凑版"),
    t("Open Format and select Compact.", "打开 Format，选择 Compact。"),
  );
  if (kind === "student")
    return [
      step(
        "nav",
        t("Open your plan", "打开学期计划"),
        t(
          "Select Plan your Path in the BDP sidebar.",
          "登录 BDP，在左栏点 Plan your Path。",
        ),
      ),
      step(
        "download",
        t("Select the download arrow", "点击下载箭头"),
        t(
          "Choose Download Plan. The printer on its right exports an audit.",
          "点右上角的 Download Plan。右侧打印机导出的是审核报告。",
        ),
      ),
      step(
        "format",
        t("Keep the Standard layout", "保留标准格式"),
        t(
          "Standard is the only layout for Student Plan.",
          "Student Plan 仅提供 Standard 格式。",
        ),
      ),
      step(
        "privacy",
        t("Check all four options", "勾选全部四项"),
        t(
          "Include Grades imports your grades. We discard the profile, activities and notes.",
          "Include Grades 用于导入成绩。本站不保存个人资料、活动或笔记。",
        ),
      ),
      step(
        "create",
        t("Generate the plan", "生成计划报告"),
        t(
          "Select Create plan report and wait for the PDF.",
          "点击 Create plan report，等待生成 PDF。",
        ),
      ),
      step(
        "save",
        t("Check the semesters", "核对学期和课程"),
        t(
          "Save the Student Plan PDF. Keep the original private and import it here.",
          "保存 Student Plan 的 PDF，回到这里导入。请勿公开原件。",
        ),
      ),
    ];
  const expanded = format === "Expanded";
  return [
    nav,
    step(
      "scope",
      t("Select " + label, "选择 " + label),
      t(
        "In Progress, select " +
          label +
          " and wait for the requirements to load.",
        "在 Progress 页签选 " + label + "，等要求全部加载后再打印。",
      ),
    ),
    step(
      "print",
      t("Open print options", "打开打印选项"),
      t(
        "Select Print Audit Report at the top right.",
        "点右上角的打印机图标 Print Audit Report。",
      ),
    ),
    ...(expanded
      ? [
          step(
            "expanded",
            t("Select Expanded (beta)", "选择 Expanded (beta)"),
            t(
              "Version disappears. Expanded follows the " +
                label +
                " view you opened in Progress.",
              "Version 会隐藏，报告沿用 Progress 页的 " + label + " 视图。",
            ),
          ),
          step(
            "constraints",
            t("Include the full rules", "包含完整规则"),
            t(
              "Check Include all constraints. Also export Standard from the same view for declaration details.",
              "勾选 Include all constraints。建议另存同视图的 Standard，用于核对专业申报状态。",
            ),
          ),
        ]
      : [
          ...(format === "Compact" ? [compact] : []),
          step(
            "version",
            t("Set Version to " + label, "将 Version 设为 " + label),
            t(
              "Select " +
                label +
                ". Version can default to Planned even on the Official page.",
              "选择 " +
                label +
                "。即使页面是 Official，打印窗口也可能默认选中 Planned。",
            ),
          ),
          step(
            format === "Compact" ? "compactDetails" : "details",
            format === "Standard"
              ? t("Check all four options", "勾选以下四项")
              : t("Check all three options", "勾选以下三项"),
            [
              "Include Grades",
              "Include Exception Details",
              ...(format === "Standard"
                ? ["Include Graduation Clearance Details"]
                : []),
              "Show Hidden Courses",
            ].join(" · "),
          ),
          step(
            "programs",
            t("Select all programs", "勾选所有项目"),
            t(
              "Under Include Programs, select everything, including GE, language and other graduation requirements.",
              "在 Include Programs 全选，保留 GE、语言及其他毕业要求。",
            ),
          ),
        ]),
    step(
      "create",
      t("Generate the audit", "生成审核报告"),
      t(
        "Choose Create audit report and check " + label + " in the preview.",
        "点 Create audit report，核对预览是否为 " + label + "。",
      ),
    ),
    step(
      "save",
      t("Save as PDF", "另存为 PDF"),
      t(
        "Printing can reset Progress to Official. Select Planned again before the next Planned export.",
        "选 Save as PDF。打印后可能回到 Official，下次导出 Planned 前请重新选择。",
      ),
    ),
  ];
}
