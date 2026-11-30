"use client";
import { CampusLabel } from "@/components/ui/campus-label";
import { SearchField } from "@/components/ui/search-field";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { useEffect, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import type { z } from "zod";
import type { curriculumSchema } from "@/lib/planning/curriculum";
import { creditLabel } from "@/lib/planning/course-catalog";
import { text, type Locale } from "@/lib/i18n";
type Code = {
  subject: string;
  number: string;
};
type Sample = Omit<z.infer<typeof curriculumSchema>, "semesters"> & {
  college: string;
  comparison: string | null;
  downloadUrl: string | null;
  semesters: {
    label: string;
    credits: {
      min: number;
      max: number;
    } | null;
    entries: {
      evidence: string;
      credits: {
        min: number;
        max: number;
      } | null;
      courses: Code[];
    }[];
  }[];
};
export function SampleGallery({
  locale,
  addCourse,
}: {
  locale: Locale;
  addCourse: (course: Code) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [query, setQuery] = useState("");
  const [college, setCollege] = useState("");
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/planning/curricula?gallery=1", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!controller.signal.aborted) {
          setSamples(data.samples);
          setError(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [attempt]);
  const selected = samples.find((sample) => sample.id === selectedId);
  const years = selected
    ? Array.from(new Set(selected.semesters.map((s) => s.label.split(":")[0])))
    : [];
  const visible = samples.filter(
    (sample) =>
      (!college || sample.college === college) &&
      `${sample.program} ${sample.college} ${sample.specialization ?? ""}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <section className="min-w-0" data-analytics-area="planning_examples">
      <header className="mb-5.5 flex items-center justify-between gap-4.5 max-[600px]:block">
        <div>
          <h2 className="m-[0_0_8px] text-section-title tracking-[-0.025em]">
            {t("Four-year sample schedules", "四年示例课表")}
          </h2>
          <p className="m-0 text-control leading-[1.6] text-muted-foreground">
            {t(
              "Explore semester-by-semester sequencing. Use your BDP audit for your own degree requirements.",
              "参考各学期的课程顺序，个人毕业要求以导入的 BDP 审核为依据。",
            )}
          </p>
        </div>
        <span className="text-meta whitespace-nowrap text-muted-foreground max-[600px]:mt-2.5 max-[600px]:block">
          {samples.length} {t("samples available", "份可用示例")}
        </span>
      </header>
      {error && (
        <button
          onClick={() => setAttempt((n) => n + 1)}
          className="inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent px-[9px] py-1.5 text-foreground transition-colors hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55"
        >
          {t("Retry loading examples", "重新加载示例")}
        </button>
      )}
      {!samples.length && !error && (
        <p role="status">{t("Loading examples…", "正在加载示例…")}</p>
      )}
      {selected ? (
        <>
          <button
            className="mb-[15px] inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent px-[9px] py-1.5 text-foreground transition-colors hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55"
            onClick={() => setSelectedId("")}
          >
            <Iconify iconify="lucide:arrow-left" size={16} />
            {t("All examples", "所有示例")}
          </button>
          <div className="flex items-start justify-between gap-5 rounded-[8px] bg-card p-[18px_20px] [border:1px_solid_var(--line)] max-[600px]:flex-col max-[600px]:gap-3 max-[600px]:p-3.5">
            <div>
              <p className="m-[4px_0] text-meta text-muted-foreground">
                {selected.college}
              </p>
              <h3 className="m-[6px_0] text-card-title">{selected.program}</h3>
              {selected.specialization && (
                <p className="m-[4px_0] text-meta text-muted-foreground">
                  {selected.specialization}
                </p>
              )}
              <p className="m-[4px_0] text-meta text-muted-foreground">
                {selected.academicYear}{" "}
                <CampusLabel value={selected.campus} locale={locale} />{" "}
                {selected.scheduleScope === "major-sequence"
                  ? t("Major course sequence", "专业课程顺序示例")
                  : ""}
              </p>
              <span className="text-meta text-muted-foreground">
                {selected.geSystem ??
                  t("GE version unspecified", "未注明 GE 版本")}{" "}
                · {t("Retrieved", "获取于")}{" "}
                {selected.source.fetchedAt.slice(0, 10)}
              </span>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <a
                className="flex items-center gap-1 text-meta text-primary"
                href={selected.source.url}
                target="_blank"
                rel="noreferrer"
              >
                {t("Official source", "官方来源")}
                <Iconify iconify="lucide:arrow-up-right" size={15} />
              </a>
              {selected.downloadUrl && (
                <a
                  className="flex items-center gap-1 text-meta text-primary"
                  href={selected.downloadUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t("Download original", "下载原件")}
                  <Iconify iconify="lucide:arrow-up-right" size={15} />
                </a>
              )}
            </div>
          </div>
          {selected.comparison && (
            <p className="course-credits preview-summary-label helper-text m-[16px_0] text-meta leading-[1.6] text-muted-foreground">
              <strong>{t("Source difference: ", "原件差异：")}</strong>
              {selected.comparison}
            </p>
          )}
          <p className="course-credits preview-summary-label helper-text m-[16px_0] text-meta leading-[1.6] text-muted-foreground">
            {t(
              "Source totals may include conditional choices. Confirm prerequisites, your catalog year and remaining BDP requirements before adding courses.",
              "来源总学分可能包含条件选项。添加前请核对先修要求、适用年份和 BDP 中尚未满足的要求。",
            )}
          </p>
          {years.map((year) => (
            <section className="m-[24px_0]" key={year}>
              <h3 className="m-[0_0_10px] text-card-title font-semibold">
                {year}
              </h3>
              <div className="grid grid-cols-[repeat(2,_minmax(0,_1fr))] items-start gap-4 max-[600px]:grid-cols-[1fr]">
                {selected.semesters
                  .filter((s) => s.label.split(":")[0] === year)
                  .map((semester) => (
                    <section
                      key={semester.label}
                      className="overflow-hidden rounded-[7px] bg-card [border:1px_solid_var(--line)]"
                    >
                      <header className="flex items-center justify-between gap-2 p-[11px_14px] [background:var(--subtle-surface)] [border-bottom:1px_solid_var(--line)]">
                        <h4 className="m-0 text-card-title">
                          {semester.label
                            .split(":")
                            .slice(1)
                            .join(":")
                            .trim() || semester.label}
                        </h4>
                        <span className="text-meta text-muted-foreground">
                          {creditLabel(semester.credits)}{" "}
                          {t("source credits", "原表学分")}
                        </span>
                      </header>
                      <ul className="m-0 p-[0_14px] [list-style:none]">
                        {semester.entries.map((entry, index) => (
                          <li
                            className="p-[10px_0] [border-bottom:1px_solid_var(--line)] last:[border-bottom:0]"
                            key={index}
                          >
                            <div className="flex justify-between gap-3">
                              <p className="m-0 text-meta leading-[1.5] wrap-anywhere">
                                {entry.evidence.replace(
                                  /\s*[—–]\s*\d+(?:\.\d+)?\s+hours?$/i,
                                  "",
                                )}
                              </p>
                              <span className="shrink-0 text-meta text-muted-foreground tabular-nums">
                                {creditLabel(entry.credits)}
                              </span>
                            </div>
                            {entry.courses.length > 0 && (
                              <div className="mt-[5px] flex flex-wrap gap-1">
                                {entry.courses.map((course) => (
                                  <button
                                    key={course.subject + course.number}
                                    className="inline-flex min-h-6 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-border bg-transparent p-[2px_5px] text-meta text-primary transition-colors [background:color-mix(in_srgb,_var(--primary)_5%,_var(--surface))] hover:bg-[var(--subtle-surface)] disabled:cursor-default disabled:opacity-55 max-sm:min-h-11"
                                    onClick={() => addCourse(course)}
                                    aria-label={`${t("Add", "添加")} ${course.subject} ${course.number}`}
                                  >
                                    <Iconify iconify="lucide:plus" size={13} />
                                    {course.subject} {course.number}
                                  </button>
                                ))}
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
              </div>
            </section>
          ))}
          <details className="course-credits preview-summary-label helper-text p-3.5 text-meta leading-[1.7] wrap-anywhere text-muted-foreground [border-top:1px_solid_var(--line)]">
            <summary className="cursor-pointer">
              {t("Source structure & version", "来源结构与版本")}
            </summary>
            {selected.evidence.map((line, index) => (
              <p key={index}>{line}</p>
            ))}
            <code>{selected.version}</code>
          </details>
        </>
      ) : (
        <>
          <div className="mb-4.5 flex items-center gap-3 max-[600px]:flex-wrap">
            <label className="flex min-w-0 [flex:1] items-center gap-2.5 rounded-[8px] bg-card p-[0_12px] text-muted-foreground [border:1px_solid_var(--line)] max-[600px]:[flex-basis:100%] [&:focus-within]:border-primary [&:focus-within]:[box-shadow:0_0_0_2px_color-mix(in_srgb,_var(--primary)_12%,_transparent)]">
              <Iconify iconify="lucide:search" size={17} />
              <SearchField
                className="w-full bg-transparent p-[10px_0] [outline:0] [border:0] focus-visible:outline-none!"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("Find a major or college", "搜索专业或学院")}
                aria-label={t("Find a sample schedule", "查找示例课表")}
              />
            </label>
            <ChoiceSelect
              className="max-w-75 max-[600px]:w-full max-[600px]:max-w-none"
              aria-label={t("College", "学院")}
              value={college}
              onValueChange={setCollege}
            >
              <option value="">{t("All colleges", "全部学院")}</option>
              {Array.from(new Set(samples.map((s) => s.college)))
                .sort()
                .map((c) => (
                  <option value={c} key={c}>
                    {c}
                  </option>
                ))}
            </ChoiceSelect>
          </div>
          {!visible.length && !!samples.length && (
            <p className="course-credits preview-summary-label helper-text m-[16px_0] text-meta leading-[1.6] text-muted-foreground">
              {t("No matching examples.", "没有符合条件的示例。")}
            </p>
          )}
          <div className="grid grid-cols-[repeat(3,_minmax(0,_1fr))] gap-3 max-[1000px]:grid-cols-[repeat(2,_minmax(0,_1fr))] max-[600px]:grid-cols-[1fr] min-[1500px]:grid-cols-[repeat(4,_minmax(0,_1fr))]">
            {visible.map((sample) => (
              <button
                key={sample.id}
                className="ui-components-planning-sample-gallery-sample flex min-h-8 min-w-0 cursor-pointer flex-col items-start justify-center gap-[5px] rounded-[8px] border border-border bg-card p-[15px_16px_12px] text-left text-foreground transition-colors [border:1px_solid_var(--line)] hover:bg-[var(--subtle-surface)] hover:[box-shadow:0_3px_12px_#00000008] hover:[background:color-mix(in_srgb,_var(--primary)_3%,_var(--surface))] disabled:cursor-default disabled:opacity-55"
                onClick={() => setSelectedId(sample.id)}
              >
                <span className="course-credits preview-summary-label helper-text text-meta text-muted-foreground">
                  {sample.college}
                </span>
                <h3 className="m-[2px_0] text-card-title leading-[1.4] font-semibold">
                  {sample.program}
                </h3>
                {sample.specialization && (
                  <p className="m-0 text-meta leading-[1.4] text-muted-foreground">
                    {sample.specialization}
                  </p>
                )}
                <p className="m-0 text-meta leading-[1.4] text-muted-foreground">
                  {sample.academicYear} {sample.geSystem}{" "}
                  {sample.scheduleScope === "major-sequence"
                    ? t("Major sequence", "专业课顺序")
                    : ""}
                </p>
                {sample.evidence.find((line) => /^Example \d/.test(line)) && (
                  <p className="m-0 text-meta leading-[1.4] text-muted-foreground">
                    {sample.evidence.find((line) => /^Example \d/.test(line))}
                  </p>
                )}
                <footer className="mt-auto flex w-full items-center justify-between gap-3 pt-3 text-meta text-muted-foreground">
                  <span className="flex items-center gap-1 last:text-primary">
                    <Iconify iconify="lucide:calendar-days" size={15} />
                    {sample.semesters.length} {t("semesters", "个学期")}
                  </span>
                  <span className="flex items-center gap-1 last:text-primary">
                    {t("View schedule", "查看课表")}
                    <Iconify iconify="lucide:arrow-up-right" size={15} />
                  </span>
                </footer>
              </button>
            ))}
          </div>
          <p className="course-credits preview-summary-label helper-text m-[16px_0] text-meta leading-[1.6] text-muted-foreground">
            {t(
              "Coverage is expanding. Majors without an inspected semester schedule are omitted from this gallery.",
              "示例正在持续补充，当前列表仅展示已检查且具有明确学期安排的专业。",
            )}
          </p>
        </>
      )}
    </section>
  );
}
