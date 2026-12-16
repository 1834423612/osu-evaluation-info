import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import type { DegreeRow, DegreeState } from "@/lib/planning/degree-check";

type Label = readonly [string, string];
export const areas: Record<string, Label> = {
  survey: ["College survey", "学院入学课"],
  S1: ["GE launch seminar", "通识入门研讨课"],
  S2: ["GE reflection seminar", "通识反思研讨课"],
  connection: ["GE connection seminar", "通识衔接研讨课"],
  embedded: ["Reflection in the major", "专业内的通识反思"],
  legacy: ["Legacy general education", "旧版通识要求"],
  F1: ["Writing and information literacy", "写作与信息素养"],
  F2: [
    "Math, quantitative reasoning or data analysis",
    "数学、定量推理或数据分析",
  ],
  F3: ["Literary, visual and performing arts", "文学、视觉与表演艺术"],
  F4: ["History and culture", "历史与文化研究"],
  F5: ["Natural science", "自然科学"],
  F6: ["Social and behavioral sciences", "社会与行为科学"],
  F7: ["Race, ethnicity and gender diversity", "种族、族裔与性别多样性"],
  F8: ["World language", "外语"],
  T1: ["Citizenship for a diverse and just world", "多元公正世界中的公民身份"],
  T2: ["Lived environments", "生活环境"],
  T3: ["Health and well-being", "健康与福祉"],
  T4: ["Sustainability", "可持续发展"],
  T5: ["Migration, mobility and immobility", "迁移、流动与不流动"],
  T6: ["Number, nature, mind", "数字、自然与心智"],
  T7: ["Origins and evolution", "起源与演化"],
  T8: ["Traditions, cultures and transformations", "传统、文化与变迁"],
  choice: ["Second theme", "自选主题"],
  CIV: ["Ohio civic literacy", "俄亥俄州公民素养"],
  BA: ["Additional BA foundation", "文学学士额外基础课"],
};

const sources: Record<DegreeRow["source"][number], Label> = {
  audit: ["Degree audit", "学位审核"],
  catalog: ["Course catalog", "课程目录"],
  "other-term": ["Another term", "其他学期"],
  survey: ["Survey match", "入学课匹配"],
  student: ["Your entry", "自行填写"],
};
const states: Record<DegreeState, [Label, string, string]> = {
  completed: [["Completed", "已完成"], "lucide:circle-check", "text-success"],
  "in-progress": [["In progress", "在修"], "lucide:clock3", "text-foreground"],
  registered: [
    ["Registered", "已注册"],
    "lucide:calendar-clock",
    "text-foreground",
  ],
  planned: [["Planned", "已安排"], "lucide:calendar-days", "text-foreground"],
  suggested: [
    ["Forecast", "仅预测"],
    "lucide:trending-up",
    "text-muted-foreground",
  ],
  partial: [["Partial", "部分满足"], "lucide:circle-minus", "text-warning"],
  missing: [["Missing", "缺少课程"], "lucide:circle", "text-warning"],
  review: [["Verify", "待核实"], "lucide:circle-help", "text-warning"],
  exempt: [
    ["Exempt", "已选豁免"],
    "lucide:circle-slash",
    "text-muted-foreground",
  ],
};

const sections = {
  seminars: ["Orientation and seminars", "入学课与研讨课"],
  foundations: ["GE foundations", "通识基础课"],
  themes: ["GE themes", "通识主题课"],
  additional: ["Other degree requirements", "其他学位要求"],
} satisfies Record<string, Label>;

function group(key: string): keyof typeof sections {
  if (/^F[1-7]$/.test(key)) return "foundations";
  if (key === "T1" || key === "choice") return "themes";
  if (["survey", "S1", "S2", "embedded", "connection"].includes(key))
    return "seminars";
  return "additional";
}
function complete(row: DegreeRow) {
  return row.state === "completed" && !row.conditional;
}

function guidance(row: DegreeRow, locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  if (row.key === "CIV") {
    if (row.state === "completed" && row.conditional)
      return t(
        "Course completed. Check your final exam result in your degree audit.",
        "已修完课程。请在学位审核中核实期末考试结果。",
      );
    if (row.state === "missing")
      return t(
        "Look for a civic literacy course and check its final exam requirement.",
        "请查找符合公民素养要求的课程，并核实期末考试要求。",
      );
    return row.state === "exempt"
      ? t(
          "Confirm your exemption in your degree audit.",
          "请在学位审核中确认豁免资格。",
        )
      : t(
          "Check the course and final exam result in your degree audit.",
          "请在学位审核中核实课程和期末考试结果。",
        );
  }
  if (row.key === "legacy")
    return t(
      "Check the older GE rules in your degree audit.",
      "请在学位审核中核对旧版通识要求。",
    );
  if (row.key === "embedded")
    return t(
      "Check whether your capstone covers the reflection seminar.",
      "请核实毕业设计能否满足通识反思要求。",
    );
  if (row.key === "connection" && row.conditional)
    return t(
      "Check whether one seminar can cover both launch and reflection.",
      "请核实能否用一门衔接课满足入门和反思两项要求。",
    );
  if (row.key === "F8" && row.state === "review" && !row.codes.length)
    return t(
      "Confirm your proficiency with your college.",
      "请向学院确认语言水平认定结果。",
    );
  if (row.key === "BA" && (row.state === "missing" || row.state === "review"))
    return t(
      "Check which extra foundation course you need alongside civic literacy.",
      "请核实公民素养课之外还需哪门基础课。",
    );
  if (row.state === "missing" || row.state === "partial") {
    if (row.key === "F8")
      return t(
        "Check placement or study one language through 1103.",
        "核对分级结果，或将同一门外语修至 1103。",
      );
    if (row.key === "F5")
      return row.state === "partial"
        ? t(
            "Check which lab goes with this lecture.",
            "请核实这门讲座课配套的实验课。",
          )
        : t(
            "Look for at least 4 credits in one approved course or a lecture and lab pair.",
            "可选至少 4 学分的获批科学课，或配套的讲座课和实验课。",
          );
    if (row.state === "partial" && (row.key === "T1" || row.key === "choice"))
      return t(
        "Look for a 3-credit course in the same theme from a different subject.",
        "可在同一主题中再选一门不同学科的 3 学分课。",
      );
    if (row.key === "survey")
      return t(
        "Look for your college’s first-year survey course.",
        "请查找所在学院的新生入学课。",
      );
    if (row.key === "S1")
      return t(
        "Check your first-year seminar options.",
        "请查看第一学年的入门研讨课。",
      );
    if (row.key === "S2")
      return t(
        "Check your final-year seminar options.",
        "请查看毕业学年的反思研讨课。",
      );
  }
  if (row.source.includes("other-term"))
    return t("Check the catalog for your term.", "请核对修课学期的课程目录。");
  if (row.state === "review" || (row.state === "completed" && row.conditional))
    return t(
      "Check how this course applies in your degree audit.",
      "请在学位审核中核实课程归属。",
    );
  return null;
}

function RequirementItem({ row, locale }: { row: DegreeRow; locale: Locale }) {
  const translate = (pair: Label) => text(locale, ...pair);
  const [state, icon, tone] =
    states[row.state === "completed" && row.conditional ? "review" : row.state];
  const area = areas[row.key];
  // An empty choice may carry a placeholder theme even before a student picks one.
  const detail =
    ((row.key === "choice" && row.codes.length > 0) || row.key === "BA") &&
    areas[row.tag];
  const note = guidance(row, locale);
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1 py-2 @min-[560px]/checklist:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_7rem]">
      <span className="font-medium wrap-anywhere">
        {area ? translate(area) : row.key}
        {detail && " · " + translate(detail)}
      </span>
      <span
        className={
          "col-start-2 row-start-1 inline-flex items-center gap-1 justify-self-end text-meta whitespace-nowrap @min-[560px]/checklist:col-start-3 " +
          tone
        }
      >
        <Iconify iconify={icon} size={15} />
        {translate(state)}
      </span>
      {(row.codes.length > 0 || note) && (
        <div className="col-span-2 min-w-0 space-y-1 text-meta wrap-anywhere text-muted-foreground @min-[560px]/checklist:col-span-1 @min-[560px]/checklist:col-start-2 @min-[560px]/checklist:row-start-1">
          {row.codes.map((code, i) => (
            <div key={code}>
              <span className="font-medium text-foreground tabular-nums">
                {code}
              </span>
              {row.source[i] && " · " + translate(sources[row.source[i]])}
            </div>
          ))}
          {note && <div>{note}</div>}
        </div>
      )}
    </li>
  );
}

function sectionNote(key: string, items: DegreeRow[], locale: Locale) {
  if (!items.some((row) => row.state === "missing" && row.key !== "F5"))
    return null;
  if (key === "foundations")
    return text(
      locale,
      "Choose one approved course of at least 3 credits for each area except natural science.",
      "除自然科学外，每个类别各选一门至少 3 学分的获批课程。",
    );
  if (key === "themes")
    return text(
      locale,
      "For each theme, look for one 4-credit high-impact course or two 3-credit courses from different subjects.",
      "每个主题可选一门 4 学分的高影响力实践课，或两门不同学科的 3 学分课。",
    );
  return null;
}

export function DegreeChecklist({
  rows,
  locale,
}: {
  rows: DegreeRow[];
  locale: Locale;
}) {
  if (!rows.length) return null;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const done = rows.filter(complete).length;
  return (
    <section
      className="@container/checklist min-w-0 text-control"
      data-degree-checklist
    >
      <header className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="m-0 text-card-title font-semibold">
          {t("Degree checklist", "毕业要求清单")}
        </h3>
        <span className="text-meta text-muted-foreground tabular-nums">
          {t(`${done} completed`, `${done} 项已完成`)}
        </span>
      </header>
      <p className="mt-0 mb-3 text-meta text-muted-foreground">
        {t(
          "Forecasts show possible courses and carry no earned credit. Confirm requirements in your degree audit.",
          "预测仅列出备选课程，不计入已修学分。毕业要求以学位审核为准。",
        )}
      </p>
      {Object.entries(sections).map(([key, heading]) => {
        const items = rows.filter((r) => group(r.key) === key);
        if (!items.length) return null;
        const count = items.filter(complete).length;
        const note = sectionNote(key, items, locale);
        return (
          <details
            key={key}
            className="group/check border-t border-border"
            open={count !== items.length}
          >
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-sm font-semibold hover:text-primary focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
              <Iconify
                iconify="lucide:chevron-down"
                size={15}
                className="shrink-0 -rotate-90 group-open/check:rotate-0"
              />
              {t(...heading)}
              <span className="ms-auto shrink-0 text-meta font-normal text-muted-foreground tabular-nums">
                <span className="sr-only">{t("Completed", "已完成")}</span>{" "}
                {count} / {items.length}
              </span>
            </summary>
            {note && (
              <p className="mt-0 mb-2 text-meta text-muted-foreground">
                {note}
              </p>
            )}
            <ul className="m-0 list-none divide-y divide-border/65 p-0">
              {items.map((row) => (
                <RequirementItem key={row.key} row={row} locale={locale} />
              ))}
            </ul>
          </details>
        );
      })}
    </section>
  );
}
