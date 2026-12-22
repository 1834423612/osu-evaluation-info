import { ChoiceSelect } from "@/components/ui/choice-select";
import { campusOptions, text, type Locale } from "@/lib/i18n";
import { entryYears } from "@/lib/lists/pathway-comparison";
import type { Pathway, Variant } from "@/lib/lists/pathway-schedule";
import { areas } from "@/components/planning/degree-checklist";
import { Iconify } from "@/components/ui/icons";
import { PathwayPanel } from "./pathway-panel";

export function EntryControls({
  data,
  locale,
  onChange,
}: {
  data: Pathway;
  locale: Locale;
  onChange: (key: string, value: string) => void;
}) {
  const t = (a: string, b: string) => text(locale, a, b);
  const style =
    "min-h-9 min-w-[min(8.5rem,100%)] cursor-pointer justify-between rounded-md border border-[#ded8d2] bg-white px-2 text-meta font-medium text-foreground hover:border-primary";
  return (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      <ChoiceSelect
        className={style}
        aria-label={t("Planning campus", "规划校区")}
        value={data.target?.campus}
        onValueChange={(value) => onChange("campus", value)}
      >
        {campusOptions.map((c) => (
          <option key={c.value} value={c.value.toUpperCase()}>
            {c[locale]}
            {c.value === "col" ? t(" · Main", " · 主校区") : ""}
          </option>
        ))}
      </ChoiceSelect>
      <ChoiceSelect
        className={style}
        aria-label={t("Entry year", "入学年份")}
        value={data.target?.entry}
        onValueChange={(value) => onChange("entry", value)}
      >
        {entryYears.map((y) => (
          <option key={y} value={y}>
            {t("Autumn " + y, y + " 秋入学")}
          </option>
        ))}
      </ChoiceSelect>
    </div>
  );
}
export function ContextNotice({
  data,
  locale,
}: {
  data: Pathway;
  locale: Locale;
}) {
  const t = (a: string, b: string) => text(locale, a, b);
  const fisher = data.college === "Business";
  const newCore = (data.target?.entry ?? 0) >= 2027;
  if (!data.target?.shifted && !fisher) return null;
  return (
    <aside className="grid gap-1.5 rounded-lg border-l-[3px] border-[#d4973c] bg-[#fff2d9] px-3 py-2 text-meta leading-relaxed text-[#624219]">
      {fisher && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <b>
            {newCore
              ? t(
                  "Fisher · New curriculum from Autumn 2027",
                  "Fisher · 2027 秋起采用新培养方案",
                )
              : t(
                  "Fisher · Check when you start the BSBA",
                  "Fisher · 以进入 BSBA 的时间为准",
                )}
          </b>
          <span>
            {newCore
              ? t(
                  "Earlier business courses, applied projects and AI & data skills. Course list pending. This is the earlier model.",
                  "商科课提前，增加实践项目、AI 与数据分析。新课表待公布，当前沿用旧版示例。",
                )
              : t(
                  "The new core rolls out in Autumn 2027. Check your BSBA start term.",
                  "2027 秋调整核心课，晚入读请核对版本。",
                )}
          </span>
          <a
            href="https://fisher.osu.edu/undergraduate/academics/curriculum-requirements"
            target="_blank"
            rel="noreferrer"
            className="font-medium underline underline-offset-2"
          >
            {t("Requirements", "官方要求")}
          </a>
          <a
            href="https://fisher.osu.edu/news/built-whats-next-fishers-mission-disrupt-undergraduate-education"
            target="_blank"
            rel="noreferrer"
            className="font-medium underline underline-offset-2"
          >
            {t("What changes", "改革内容")}
          </a>
        </div>
      )}
      {data.target?.shifted && (
        <p>
          {t(
            "Dates and campus apply to your draft. Classes and requirements still reference the original plan. Check local availability.",
            "已调整草稿的时间和校区。开课证据、学位要求沿用原版，请核对当地班次。",
          )}{" "}
          {data.target.campus !== "COL" && (
            <a
              className="underline"
              target="_blank"
              rel="noreferrer"
              href="https://campuschange.osu.edu/faqs.html"
            >
              {t("Check if a campus change is needed", "确认是否需转校区")}
            </a>
          )}
        </p>
      )}
    </aside>
  );
}
export function Legend({
  variant,
  locale,
}: {
  variant: Variant;
  locale: Locale;
}) {
  const t = (a: string, b: string) => text(locale, a, b);
  const tags = [...new Set(["F2", "S1", ...variant.degree.map((d) => d.tag)])];
  return (
    <PathwayPanel
      title={t("Course key", "课程图例")}
      description={t(
        "Examples from this plan · verify in your degree audit",
        "课单中的标记示例 · 实际认定以个人审核为准",
      )}
      initial="labels"
      panels={[
        {
          id: "labels",
          label: t("Labels", "标记"),
          body: (
            <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-4 text-control">
              <dt className="rounded bg-indigo-50 px-2 py-1 font-medium text-indigo-800">
                BDP
              </dt>
              <dd>
                {t(
                  "Buckeye Degree Planner · major or degree requirement",
                  "Buckeye Degree Planner · 学位规划中的专业或学位要求",
                )}
              </dd>
              <dt className="rounded bg-emerald-50 px-2 py-1 font-medium text-emerald-800">
                GE
              </dt>
              <dd>
                {t(
                  "General Education · F = Foundation, S = Seminar",
                  "通识教育 · F 代表基础领域，S 代表研讨课",
                )}
              </dd>
              {tags.map((tag) => {
                const d = variant.degree.find((a) => a.tag === tag);
                const label = areas[tag] ?? areas[d?.key ?? ""];
                return (
                  <div className="contents" key={tag}>
                    <dt className="rounded bg-emerald-50 px-2 py-1 font-medium text-emerald-800">
                      {d?.key === "survey"
                        ? t("Survey", "入学")
                        : tag === "CIV"
                          ? t("Civic", "公民")
                          : "GE · " + tag}
                    </dt>
                    <dd>
                      {label ? t(...label) : d?.key}
                      {d?.codes[0] && (
                        <div className="text-meta text-muted-foreground">
                          {d.codes[0]}
                        </div>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          ),
        },
      ]}
    >
      <button className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1 px-1 text-meta font-medium hover:text-primary">
        <Iconify iconify="lucide:info" size={16} />
        {t("Key", "图例")}
      </button>
    </PathwayPanel>
  );
}
