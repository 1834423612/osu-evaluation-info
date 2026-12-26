import type { CSSProperties } from "react";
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
const states: Record<DegreeState, [Label, string]> = {
  completed: [["Completed", "已完成"], "lucide:circle-check"],
  "in-progress": [["In progress", "在修"], "lucide:clock3"],
  registered: [["Registered", "已注册"], "lucide:calendar-clock"],
  planned: [["Planned", "已安排"], "lucide:calendar-days"],
  suggested: [["Forecast", "仅预测"], "lucide:trending-up"],
  partial: [["Partial", "部分满足"], "lucide:circle-minus"],
  missing: [["Missing", "缺少课程"], "lucide:circle"],
  review: [["Verify", "待核实"], "lucide:circle-help"],
  exempt: [["Exempt", "已选豁免"], "lucide:circle-slash"],
};

const sections = {
  foundations: ["GE foundations", "通识基础课"],
  seminars: ["Orientation and seminars", "入学课与研讨课"],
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

// Keep suggested courses, enrollment and completed work separate. A claimed
// exemption or a conditional match still needs a check in the degree audit.
function progress(row: DegreeRow) {
  if (complete(row)) return "done";
  if (row.state === "registered" || row.state === "in-progress")
    return "taking";
  if (row.state === "planned" || row.state === "suggested") return "planned";
  return "check";
}

const tones = {
  done: { bar: "bg-success", label: "bg-success-soft text-success" },
  taking: { bar: "bg-[#44779a]", label: "bg-[#e9f2fa] text-[#245777]" },
  planned: { bar: "bg-[#8d7bab]", label: "bg-[#f0ecfa] text-[#604883]" },
  check: { bar: "bg-[#cf963f]", label: "bg-warning-soft text-warning" },
};

function RequirementItem({ row, locale }: { row: DegreeRow; locale: Locale }) {
  const translate = (pair: Label) => text(locale, ...pair);
  const [state, icon] =
    states[row.state === "completed" && row.conditional ? "review" : row.state];
  const area = areas[row.key];
  // An empty choice may carry a placeholder theme even before a student picks one.
  const detail =
    ((row.key === "choice" && row.codes.length > 0) || row.key === "BA") &&
    areas[row.tag];
  const note = guidance(row, locale);
  const phase = progress(row);
  return (
    <li
      data-degree-state={phase}
      className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1 px-1 py-3 wrap-anywhere @min-[420px]/checklist:gap-x-3 @min-[420px]/checklist:px-2"
    >
      <div className="min-w-0 font-semibold">
        {area ? translate(area) : row.key}
        {detail && (
          <span className="block text-meta text-muted-foreground">
            {translate(detail)}
          </span>
        )}
      </div>
      <span
        className={
          "inline-flex min-h-6 items-center gap-1 rounded-md px-1.5 py-0.5 text-meta font-medium whitespace-nowrap " +
          tones[phase].label
        }
      >
        <Iconify iconify={icon} size={15} strokeWidth={2} />
        {translate(state)}
      </span>
      {row.codes.length > 0 && (
        <div className="col-span-full grid min-w-0 gap-1 text-meta tabular-nums">
          {row.codes.map((code, i) => (
            <div
              key={code}
              className="flex flex-wrap items-baseline justify-between gap-x-2"
            >
              <span className="font-medium">{code}</span>
              {row.source[i] && (
                <span className="text-muted-foreground">
                  <span className="sr-only"> · </span>
                  {translate(sources[row.source[i]])}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      {note && (
        <p
          className={
            "col-span-full m-0 max-w-prose text-meta leading-relaxed " +
            (phase === "check" ? "text-warning" : "text-muted-foreground")
          }
        >
          {note}
        </p>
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
  const breakdown = (["done", "taking", "planned", "check"] as const).map(
    (phase) => {
      const count = rows.filter((row) => progress(row) === phase).length;
      const label = {
        done: t("completed", "项已完成"),
        taking: t("registered or in progress", "项已注册或在修"),
        planned: t("planned or forecast", "项计划或预测"),
        check: t("to check", "项需处理"),
      }[phase];
      return { count, label, bar: tones[phase].bar };
    },
  );
  const groups = Object.entries(sections).flatMap(([key, heading]) => {
    const items = rows.filter((row) => group(row.key) === key);
    if (!items.length) return [];
    const priority = items.filter((row) => progress(row) === "check");
    const rest = items.filter((row) => progress(row) !== "check");
    return [
      {
        key,
        heading,
        items: [...priority, ...rest],
        priority: priority.length,
      },
    ];
  });
  const completed = rows.filter(complete).length;
  return (
    <section
      className="@container/checklist min-w-0 text-control"
      data-degree-checklist
    >
      <header className="mb-4 grid items-center gap-x-6 gap-y-3 rounded-xl bg-muted/50 p-3 @min-[800px]/checklist:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @min-[800px]/checklist:p-4">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="d-radial-progress shrink-0 text-success ring-4 ring-border/50 ring-inset"
            role="progressbar"
            aria-label={t("Requirements completed", "已完成要求")}
            aria-valuenow={completed}
            aria-valuemin={0}
            aria-valuemax={rows.length}
            style={
              {
                "--d-value": Math.round((100 * completed) / rows.length),
                "--d-size": "4rem",
                "--d-thickness": "4px",
              } as CSSProperties
            }
          >
            <span className="text-card-title font-semibold text-foreground tabular-nums">
              {completed}
              <span className="text-meta font-normal text-muted-foreground">
                {" "}
                / {rows.length}
              </span>
            </span>
          </span>
          <div>
            <h3 className="m-0 text-section-title font-semibold">
              {t("Degree checklist", "毕业要求清单")}
            </h3>
            <p className="m-0 mt-1 max-w-prose text-meta text-muted-foreground">
              {t(
                "Forecasts carry no earned credit. Confirm each requirement in your degree audit.",
                "预测课程不计入已修学分。各项毕业要求请以学位审核为准。",
              )}
            </p>
          </div>
        </div>
        <div className="grid min-w-0 gap-2">
          <div
            className="flex h-3 gap-1 overflow-hidden rounded-sm"
            aria-hidden="true"
          >
            {breakdown.map(({ count, bar }) =>
              Array.from({ length: count }, (_, i) => (
                <span
                  key={bar + i}
                  className={"min-w-0 flex-1 rounded-xs " + bar}
                />
              )),
            )}
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-meta tabular-nums @min-[1040px]/checklist:grid-cols-[1fr_1.4fr_1.4fr_1fr]">
            {breakdown.map(({ label, bar, count }) => (
              <div
                key={bar}
                className="flex min-w-0 items-baseline gap-1.5 text-pretty text-muted-foreground"
              >
                <span
                  className={"size-2 shrink-0 rounded-sm " + bar}
                  aria-hidden="true"
                />
                <span>
                  <strong className="text-card-title font-semibold text-foreground">
                    {count}
                  </strong>{" "}
                  {label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </header>
      <div
        className={
          groups.length > 1
            ? "gap-6 @min-[840px]/checklist:columns-2"
            : undefined
        }
      >
        {groups.map(({ key, heading, items, priority }) => {
          const count = items.filter(complete).length;
          const note = sectionNote(key, items, locale);
          return (
            <details
              key={key}
              data-degree-group={key}
              className="group/check break-inside-avoid-column pb-4"
              open={count < items.length}
            >
              <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-lg bg-[#e8f2f0] px-2 py-2 text-[#154f48] hover:bg-[#ddece8] focus-visible:outline-2 focus-visible:outline-ring @min-[420px]/checklist:px-3 [&::-webkit-details-marker]:hidden">
                <span className="grid min-w-0 flex-1 gap-0.5 wrap-anywhere">
                  <span className="text-card-title font-semibold text-pretty">
                    {t(...heading)}
                  </span>
                  {priority > 0 && (
                    <span className="text-meta font-medium text-warning tabular-nums">
                      {t(priority + " to check", priority + " 项需处理")}
                    </span>
                  )}
                </span>
                <span
                  className={
                    "grid min-w-14 shrink-0 justify-items-end gap-1 text-meta font-medium tabular-nums " +
                    (count === items.length
                      ? "text-success"
                      : "text-muted-foreground")
                  }
                >
                  <span>
                    <span className="@max-[300px]/checklist:sr-only">
                      {t("Completed", "已完成")}{" "}
                    </span>
                    {count} / {items.length}
                  </span>
                  <span
                    className="flex h-1.5 w-full gap-0.5"
                    aria-hidden="true"
                  >
                    {items.map((row) => (
                      <span
                        key={row.key}
                        className={
                          "flex-1 rounded-xs " + tones[progress(row)].bar
                        }
                      />
                    ))}
                  </span>
                </span>
                <Iconify
                  iconify="lucide:chevron-down"
                  size={16}
                  className="shrink-0 -rotate-90 text-muted-foreground group-open/check:rotate-0"
                />
              </summary>
              {note && (
                <p className="m-0 px-2 pt-2 text-meta leading-relaxed text-muted-foreground">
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
      </div>
    </section>
  );
}
