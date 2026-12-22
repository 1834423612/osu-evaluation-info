import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import {
  SeasonMark,
  SubjectMark,
} from "@/components/planning/semester-visuals";
import { text, type Locale } from "@/lib/i18n";
import { semesterLabel } from "@/lib/planning/workspace";
import { letterGrades } from "@/lib/planning/final-grades";
import {
  displayGpa,
  gradePoints,
  type calculateGpa,
  type GpaRow,
  type GpaTerm,
} from "@/lib/gpa/calculation";

function rowNote(row: GpaRow, locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  if (row.issue === "conflict")
    return t("Conflicting records", "成绩或学分冲突");
  if (row.issue === "hours") return t("Hours unknown", "学分待核实");
  if (row.issue === "term") return t("Term unknown", "学期待核实");
  if (row.issue === "grade") return t("Grade missing", "未录入成绩");
  if (row.source === "exam") return t("Exam credit", "考试学分");
  if (row.source === "transfer") return t("Transfer", "转学分");
  return [
    row.repeated ? t("Repeat", "重修") : null,
    row.source === "manual" ? t("Self-reported", "手动录入") : null,
    gradePoints(row.grade) === null ? t("Outside GPA", "不计 GPA") : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function CourseTable({
  rows,
  locale,
  title,
}: {
  rows: GpaRow[];
  locale: Locale;
  title: string;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <table
      aria-label={title}
      className="w-full table-fixed text-left text-control tabular-nums"
    >
      <thead className="text-meta text-muted-foreground">
        <tr className="[&>th]:pb-2 [&>th]:font-normal">
          <th scope="col">{t("Course", "课程")}</th>
          <th scope="col" className="w-14 text-right sm:w-20">
            {t("Hours", "学分")}
          </th>
          <th scope="col" className="w-14 text-right sm:w-20">
            {t("Grade", "成绩")}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const note = rowNote(row, locale);
          return (
            <tr key={row.code} className="border-t border-border/75">
              <th scope="row" className="py-3 pr-1 font-normal">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 hidden sm:inline-flex">
                    <SubjectMark subject={row.code.split(" ")[0]} size={32} />
                  </span>
                  <span className="min-w-0 wrap-anywhere">
                    <strong className="font-semibold">{row.code}</strong>
                    {row.title && row.title !== row.code && (
                      <span className="block text-meta text-muted-foreground">
                        {row.title}
                      </span>
                    )}
                    {note && (
                      <span
                        className={
                          "block text-meta " +
                          (row.issue
                            ? "text-amber-800"
                            : "text-muted-foreground")
                        }
                      >
                        {note}
                      </span>
                    )}
                  </span>
                </div>
              </th>
              <td className="text-right">{row.hours ?? "—"}</td>
              <td className="text-right text-card-title font-semibold">
                {row.grade ?? "—"}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function TermRecord({ record, locale }: { record: GpaTerm; locale: Locale }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { term, rows, summary, cumulative } = record;
  const title = semesterLabel(term, locale);
  return (
    <article
      data-grade-term={term}
      className="rounded-2xl border border-border bg-card"
    >
      <div className="px-4 sm:px-5">
        <h2 className="flex items-center gap-2.5 py-4 text-card-title font-semibold">
          <SeasonMark term={term} size={32} />
          {title}
        </h2>
        <CourseTable rows={rows} locale={locale} title={title} />
      </div>
      <footer className="grid grid-cols-2 divide-x divide-border rounded-b-2xl border-t border-border bg-muted/60 py-3 text-control tabular-nums">
        {[summary, cumulative].map((stat, i) => (
          <div key={i} className="px-3 sm:px-5">
            <h3 className="flex flex-wrap items-baseline justify-between gap-x-2 text-meta">
              {i === 0
                ? t("Semester GPA", "学期 GPA")
                : t("Cumulative GPA", "累计 GPA")}
              <strong className="text-section-title font-semibold">
                {displayGpa(stat.gpa)}
              </strong>
            </h3>
            <p className="text-meta text-muted-foreground">
              {stat.units} {t("GPA hours", "GPA 学分")}
            </p>
          </div>
        ))}
      </footer>
    </article>
  );
}

export function Transcript({
  grades,
  locale,
  planning,
  onTry,
}: {
  grades: ReturnType<typeof calculateGpa>;
  locale: Locale;
  planning: string;
  onTry: () => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const other = t("Outside the GPA calculation", "未计入 GPA 的其他记录");
  return (
    <div className="grid min-w-0 gap-4">
      {!!grades.incomplete && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-control text-amber-900">
          {t(
            "Some records need review. Only grades with a known term and hours count toward GPA.",
            "部分记录待核实。仅学期和学分明确、成绩无冲突的课程计入 GPA。",
          )}
        </p>
      )}
      {grades.repeated && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-control text-amber-900">
          {t(
            "Repeated courses include both grades and earn credit once here. If OSU approved grade forgiveness, use your transcript totals for projections.",
            "重修课按各次成绩计算，已获学分只统计一次。如获学校批准的成绩宽免，请用成绩单上的累计数据进行预测。",
          )}
        </p>
      )}
      {!grades.terms.length && (
        <section className="grid justify-items-start gap-3 rounded-2xl border border-border bg-card p-5 sm:p-7">
          <h2 className="text-section-title font-semibold">
            {t("Start with a semester", "从一个学期开始")}
          </h2>
          <p className="text-control text-muted-foreground">
            {t(
              "Enter grades in Semester planning to see your record here, or try a set of grades without saving them.",
              "在学期规划中录入成绩后，这里会显示各学期明细。也可以先试算一组成绩。",
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={onTry}>
              {t("Try grades", "模拟成绩")}
              <Iconify iconify="lucide:arrow-right" />
            </Button>
            <Button asChild variant="outline">
              <a href={planning}>{t("Record grades", "录入成绩")}</a>
            </Button>
          </div>
        </section>
      )}
      {grades.terms.toReversed().map((term) => (
        <TermRecord key={term.term} record={term} locale={locale} />
      ))}
      {!!grades.other.length && (
        <section className="rounded-2xl border border-border bg-card px-4 pb-2 sm:px-5">
          <h2 className="py-4 text-card-title font-semibold">{other}</h2>
          <CourseTable rows={grades.other} locale={locale} title={other} />
        </section>
      )}
    </div>
  );
}

export function GpaRules({ locale }: { locale: Locale }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <aside className="grid gap-3 text-control lg:pt-2">
      <h2 className="text-card-title font-semibold">
        {t("How OSU calculates GPA", "OSU 的 GPA 算法")}
      </h2>
      <p>
        {t(
          "Multiply grade points by course hours, add the results, then divide by total GPA hours.",
          "每门课的绩点乘以学分，合计后除以 GPA 学分总数。",
        )}
      </p>
      <dl className="grid grid-cols-3 gap-x-4 rounded-xl border border-border bg-card px-4 py-1 tabular-nums">
        {letterGrades.map((grade, i) => (
          <div
            key={grade}
            className={
              "flex justify-between gap-1 py-2 " +
              (i > 2 ? "border-t border-border/75" : "")
            }
          >
            <dt className="font-semibold">{grade}</dt>
            <dd>{gradePoints(grade)?.toFixed(1)}</dd>
          </div>
        ))}
      </dl>
      <p className="text-muted-foreground">
        {t(
          "E and EN count as zero. Passing marks such as PA and S, transfer credits and exams may add earned hours without affecting GPA.",
          "E 和 EN 以零分计入 GPA。PA、S 等通过成绩以及转学、考试学分可计入已获学分，不影响 GPA。",
        )}
      </p>
      <p className="text-meta text-muted-foreground">
        {t(
          "This estimate uses one undergraduate record. Check repeats, grade forgiveness and mixed careers against your OSU transcript.",
          "此处按一份本科记录估算。重修、成绩宽免或跨培养层次的情况请核对 OSU 成绩单。",
        )}
      </p>
      <div className="grid justify-items-start border-t border-border pt-2">
        {[
          [
            t("Grade points", "绩点对照"),
            "https://codes.ohio.gov/ohio-administrative-code/rule-3335-8-25",
          ],
          [
            t("GPA formula", "GPA 计算规则"),
            "https://codes.ohio.gov/ohio-administrative-code/rule-3335-8-26",
          ],
          [
            t("Transcript key", "成绩单符号"),
            "https://registrar.osu.edu/student-hub/transcripts-and-verifications/transcript-key/",
          ],
          [
            t("Repeats and forgiveness", "重修与成绩宽免"),
            "https://www.ugeducation.osu.edu/advising/students/grades-grade-forgiveness",
          ],
        ].map(([label, href]) => (
          <a
            key={href}
            className="inline-flex min-h-9 items-center gap-1 text-primary underline-offset-4 hover:underline"
            href={href}
            target="_blank"
            rel="noreferrer"
          >
            {label}
            <Iconify iconify="lucide:arrow-up-right" size={14} />
          </a>
        ))}
      </div>
    </aside>
  );
}
