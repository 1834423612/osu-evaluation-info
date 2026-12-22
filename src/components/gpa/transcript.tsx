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
  const awards = grades.other.filter(
    (row) => row.source === "transfer" || row.source === "exam",
  );
  const undated = grades.other.filter(
    (row) => row.source !== "transfer" && row.source !== "exam",
  );
  const outside = t("Transfer and exam credit", "转学与考试学分");
  const other = t("Term unknown", "学期待核实");
  return (
    <div className="grid min-w-0 gap-4">
      <Button
        className="-my-2 justify-self-start text-primary lg:hidden"
        variant="ghost"
        size="sm"
        aria-controls="gpa-grade-scale"
        onClick={() => {
          const target = document.getElementById("gpa-grade-scale");
          target?.focus({ preventScroll: true });
          target?.scrollIntoView({ block: "start" });
        }}
      >
        {t("Grading scale and rounding", "查看分数线与进位规则")}
        <Iconify iconify="lucide:arrow-down" size={14} />
      </Button>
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
            {awards.length
              ? t("No OSU course grades yet", "还没有校内课程成绩")
              : t("Start with a semester", "从一个学期开始")}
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
      {!!awards.length && (
        <section
          data-credit-awards
          className="rounded-2xl border border-border bg-card px-4 pb-2 sm:px-5"
        >
          <h2 className="pt-4 text-card-title font-semibold">{outside}</h2>
          <p className="mt-1 mb-4 text-meta text-muted-foreground">
            {t(
              "Transfer credit and exams such as AP, IB or CLEP can satisfy requirements. Their posting dates are not OSU course dates.",
              "转学分及 AP、IB、CLEP 等考试学分可用于满足学位要求。入账学期不代表在 OSU 修读过这些课程。",
            )}
          </p>
          <CourseTable rows={awards} locale={locale} title={outside} />
        </section>
      )}
      {!!undated.length && (
        <section className="rounded-2xl border border-border bg-card px-4 pb-2 sm:px-5">
          <h2 className="py-4 text-card-title font-semibold">{other}</h2>
          <CourseTable rows={undated} locale={locale} title={other} />
        </section>
      )}
    </div>
  );
}

// AU25 COMM 1100 (Davidson), p. 8. These cutoffs illustrate one syllabus.
// GPA calculations always use the actual final mark, never a percentage.
const example: Record<(typeof letterGrades)[number], string> = {
  A: "93–100%",
  "A-": "90–<93%",
  "B+": "87–<90%",
  B: "83–<87%",
  "B-": "80–<83%",
  "C+": "77–<80%",
  C: "73–<77%",
  "C-": "70–<73%",
  "D+": "67–<70%",
  D: "60–<67%",
  E: "<60%",
  EN: "—",
};

export function GpaRules({ locale }: { locale: Locale }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const link =
    "font-medium text-primary underline underline-offset-2 hover:decoration-2";
  return (
    <aside
      id="gpa-grade-scale"
      tabIndex={-1}
      aria-label={t("Grading scale and rounding", "分数线与进位规则")}
      className="grid min-w-0 scroll-mt-28 gap-3 text-control lg:pt-2"
    >
      <h2 className="text-card-title font-semibold">
        {t("Letter grades and points", "成绩等级与绩点")}
      </h2>
      <p>
        {t("OSU sets grade points. ", "OSU 规定各等级的绩点，")}
        <a
          className={link}
          href="https://teaching.resources.osu.edu/toolsets/simple-syllabus/guides/simple-syllabus-instructors"
          target="_blank"
          rel="noreferrer"
        >
          {t("Percentage cutoffs vary", "百分比分界线因课而异")}
        </a>
        {t(
          " by course. The example below uses COMM 1100, Autumn 2025.",
          "。下表百分比取自 2025 年秋季 COMM 1100。",
        )}
      </p>
      <div className="overflow-hidden rounded-xl border border-border bg-card px-3">
        <table
          data-grade-scale
          aria-label={t(
            "Official points and sample percentages",
            "官方绩点和百分比示例",
          )}
          className="w-full text-right text-meta tabular-nums"
        >
          <thead className="text-muted-foreground">
            <tr className="[&>th]:py-2.5 [&>th]:font-medium">
              <th scope="col" className="text-left">
                {t("Grade", "等级")}
              </th>
              <th scope="col">{t("OSU points", "OSU 绩点")}</th>
              <th scope="col">{t("Example", "百分比示例")}</th>
            </tr>
          </thead>
          <tbody>
            {letterGrades.map((grade) => (
              <tr key={grade} className="border-t border-border/75">
                <th scope="row" className="py-1.5 text-left font-semibold">
                  {grade}
                </th>
                <td className="font-medium">
                  {gradePoints(grade)?.toFixed(1)}
                </td>
                <td className="text-muted-foreground">{example[grade]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-2 rounded-xl bg-muted/65 p-3 text-control">
        <h3 className="font-semibold">
          {t("Does 92.50% become an A?", "92.50% 会进位到 A 吗？")}
        </h3>
        <p>
          <a
            className={link}
            href="https://comm.osu.edu/sites/default/files/2025-09/AU25%20Comm%201100%20Syllabus%20Davidson.pdf#page=8"
            target="_blank"
            rel="noreferrer"
          >
            COMM 1100 · AU25
          </a>
          {t(
            " keeps the score as earned. 92.50% is an A−.",
            " 不进位，92.50% 为 A−。",
          )}
        </p>
        <p>
          <a
            className={link}
            href="https://comm.osu.edu/sites/default/files/2023-09/au23_comm_3668_syllabus_henry.pdf#page=4"
            target="_blank"
            rel="noreferrer"
          >
            COMM 3668 · AU23
          </a>
          {t(
            " rounds the final percentage to a whole number. 92.50% becomes 93%, an A.",
            " 按最终百分比四舍五入到整数，92.50% 变为 93%，即 A。",
          )}
        </p>
        <p className="text-meta text-muted-foreground">
          {t(
            "Check the syllabus for your section. Enter the final letter grade in the calculator.",
            "请查阅自己班次的教学大纲。计算器使用最终字母成绩。",
          )}
        </p>
      </div>
      <h3 className="font-semibold">
        {t("How GPA is calculated", "GPA 如何计算")}
      </h3>
      <p className="text-muted-foreground">
        {t(
          "Multiply grade points by course hours, add the results, then divide by GPA hours. E and EN (failure due to nonattendance) count as zero.",
          "每门课的绩点乘以学分，合计后除以 GPA 学分总数。E 和 EN（未出勤导致不及格）按零分计入。",
        )}
      </p>
      <p className="text-meta text-muted-foreground">
        {t(
          "PA and S, transfer credit (K) and exam credit (EM) carry no GPA weight. For repeats, grade forgiveness or multiple academic careers, check your OSU transcript.",
          "PA、S、转学分（K）和考试学分（EM）不计 GPA。重修、成绩宽免或跨培养层次的情况请核对 OSU 成绩单。",
        )}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 border-t border-border pt-2">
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
            t("Exam credit", "考试学分"),
            "https://registrar.osu.edu/prior-learning-assessment/examination-credit",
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
