import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { SeasonMark, SubjectMark } from "./semester-visuals";
import { PlanningEvidence } from "./planning-evidence";
import { text, type Locale } from "@/lib/i18n";
import type {
  SampleDetail,
  RefProgram,
  SampleCourseRef,
  SampleNumber,
} from "@/lib/planning/reference-model";
import {
  category,
  sampleKind,
  sampleLabel,
  sampleYear,
  placement,
} from "./sample-evidence";
import { oldSubjectNumber, hasQuarters } from "@/lib/planning/public-samples";
export type ExampleDestination = {
  control: React.ReactNode;
  label: string;
  existing: ReadonlyMap<string, string>;
};
export type ProgramLink = (id: number, versionId?: number) => void;
export type AddCourse = (code: { subject: string; number: string }) => void;

export function ProgramActions({
  locale,
  program,
  onProgram,
  onPlanProgram,
  versionId,
}: {
  locale: Locale;
  program: RefProgram;
  onProgram?: ProgramLink;
  onPlanProgram?: (programId: number) => void;
  versionId?: number;
}) {
  return (
    <>
      {!program.hold && onPlanProgram && (
        <Button
          className="h-auto min-h-11 max-w-full whitespace-normal"
          onClick={() => onPlanProgram(program.id)}
        >
          {text(locale, "Plan from requirements", "按专业要求规划")}
        </Button>
      )}
      {onProgram && (
        <Button
          variant="link"
          className="h-auto min-h-11 max-w-full px-0 whitespace-normal"
          onClick={() => onProgram(program.id, versionId)}
        >
          {text(locale, "View program requirements", "查看专业要求")}
        </Button>
      )}
    </>
  );
}

const bulletin =
  "https://registrar.osu.edu/media/1cojczyq/course-offerings-bulletin-2025-2026-final.pdf";
function NumberComparison({
  number,
  locale,
  showPrinted,
}: {
  number: SampleNumber;
  locale: Locale;
  showPrinted: boolean;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <div className="w-full min-w-0 text-meta leading-relaxed text-muted-foreground">
      {(showPrinted || number.matches.length > 1) && (
        <p className="m-0 font-medium text-foreground">
          {[
            showPrinted && number.printed,
            number.matches.length > 1 &&
              t("Multiple guide entries", "指南列有多个对应课号"),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      <ul className="m-0 list-none p-0">
        {number.matches.map(({ catalog, semester, page, conditional }) => {
          const updated = oldSubjectNumber(semester);
          return (
            <li
              key={semester + "-" + page}
              className="flex flex-wrap items-baseline gap-x-2"
            >
              {catalog ? (
                <>
                  <strong className="font-mono text-control font-semibold text-foreground">
                    {catalog}
                  </strong>
                  <span>{t("In catalog", "目录已收录")}</span>
                </>
              ) : (
                <>
                  <span className="font-mono">{updated ?? semester}</span>
                  <span>{t("Catalog match unverified", "当前目录未核实")}</span>
                </>
              )}
              {conditional && (
                <span>{t("Check conditions", "需核对条件")}</span>
              )}
              {page && (
                <a
                  className="inline-flex min-h-9 items-center text-primary underline underline-offset-4"
                  target="_blank"
                  rel="noreferrer"
                  href={
                    "https://registrar.osu.edu/media/1526/q2s_guide.pdf#page=" +
                    page
                  }
                >
                  {t("Guide p. " + page, "转换指南第 " + page + " 页")}
                  {updated ? " · " + semester : ""}
                </a>
              )}
              {updated && (
                <a
                  className="inline-flex min-h-9 items-center text-primary underline underline-offset-4"
                  target="_blank"
                  rel="noreferrer"
                  href={
                    bulletin +
                    "#page=" +
                    (updated.startsWith("GENED ") ? 211 : 77)
                  }
                >
                  {t("2025–26 bulletin", "2025–26 课程手册")}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function caveat(course: SampleCourseRef, locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  if (course.relation === "contextual_mention")
    return t("Context only", "仅上下文提及");
  if (course.relation !== "example_placement")
    return t("Unresolved identity", "身份未确定");
  if (course.status === "confirmed")
    return (
      t(
        "Code confirmed for this track and version only",
        "已确认该路径课号，仅适用于所列方向和版本",
      ) +
      " " +
      [course.code, course.route, course.versionId].filter(Boolean).join(" · ")
    );
  if (course.status === "not_in_observed_terms")
    return t("No observed offering", "观察学期内未开课");
  if (course.status === "as_printed_number_only")
    return t("Printed number only", "仅原文课号");
  return t("Check course number", "需核对课号");
}
export function SampleTimeline({
  detail,
  program,
  locale,
  addCourse,
  onProgram,
  onPlanProgram,
  destination,
}: {
  detail: SampleDetail;
  program?: RefProgram;
  locale: Locale;
  addCourse: AddCourse;
  onProgram?: ProgramLink;
  onPlanProgram?: (programId: number) => void;
  destination?: ExampleDestination;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const s = detail.sample;
  const version = program?.versions.find((v) => v.id === s.verifiedVersion);
  const years = Array.from(new Set(detail.periods.map((p) => p.year)));
  const archive = detail.edition === "archive";
  const usable = !archive && !program?.hold && category(s) === "candidate";
  return (
    <div className="min-w-0">
      <div className="my-2 border-y border-border bg-card px-3 py-3 sm:px-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-control">
          <span className="font-semibold text-primary">
            {sampleLabel(s, locale)} · {sampleKind(s, locale)}
          </span>
          <span>{[s.campus, sampleYear(s)].filter(Boolean).join(" · ")}</span>
        </div>
        <p className="mt-2 mb-0 text-control leading-relaxed">
          {version
            ? t("Linked audit version", "关联审核版本") + " · " + version.label
            : t(
                "No verified link to an audit version. Check the dates, campus and track with an advisor.",
                "未核实与学业审核版本的对应关系。请向顾问核对年份、校区和方向。",
              )}
        </p>
        <p className="mt-1 mb-0 text-meta leading-relaxed text-muted-foreground">
          {usable
            ? t(
                "Adding a course copies its code only. Check prerequisites and current credits in the catalog for your target term and campus.",
                "手动添加只带入课号。请按目标学期和校区实时核对目录学分及先修条件。",
              )
            : hasQuarters(s)
              ? t(
                  "This source covers the quarter system. Semester course numbers are for comparison only. Check the guide for conditions and your degree audit for credit.",
                  "原资料涉及季度制。学期制课号仅供对照，适用条件请查转换指南，学分以个人学业审核为准。",
                )
              : t(
                  "Read only. This source does not affect course recommendations.",
                  "仅供查阅，这份资料不会用于课程推荐。",
                )}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-meta">
          {/^https:\/\//.test(s.url) && (
            <a
              className="inline-flex min-h-10 items-center gap-1 font-semibold text-primary underline-offset-4 hover:underline"
              href={s.url}
              target="_blank"
              rel="noreferrer"
            >
              {t("Official source", "学校原文")}
              <Iconify iconify="lucide:external-link" size={14} />
            </a>
          )}
          {s.checkedAt && (
            <span className="text-muted-foreground">
              {t("Checked", "核对日期")} · {s.checkedAt.slice(0, 10)}
            </span>
          )}
          {program && (
            <ProgramActions
              locale={locale}
              program={program}
              versionId={version?.id}
              onProgram={onProgram}
              onPlanProgram={usable ? undefined : onPlanProgram}
            />
          )}
        </div>
        {usable && destination && (
          <div className="my-2 border-t pt-3">{destination.control}</div>
        )}
        {!archive && (
          <PlanningEvidence
            title={t("Source status and version", "来源状态与版本")}
            description={sampleLabel(s, locale)}
          >
            <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 pb-2 wrap-anywhere">
              {[
                [t("Edition", "数据版本"), detail.edition],
                [t("Source version", "来源版本"), s.version ?? "—"],
                [t("General education", "通识制度"), s.geSystem ?? "—"],
                [t("Document", "文件类型"), s.type],
                [t("Publication", "发布状态"), s.publication],
                [t("Review", "核查状态"), s.review],
                [t("Use", "适用范围"), s.usage.join(" · ")],
              ].map(([label, value]) => (
                <div key={label} className="contents">
                  <dt>{label}</dt>
                  <dd className="m-0">{value || "—"}</dd>
                </div>
              ))}
            </dl>
          </PlanningEvidence>
        )}
      </div>
      {!years.length && (
        <p role="status">
          {t(
            "No period breakdown. Check the original document.",
            "暂无分学期安排，请查看学校原文。",
          )}
        </p>
      )}
      {years.map((year) => (
        <section key={year ?? "other"} className="mt-5 min-w-0">
          {year !== null && (
            <h4 className="mb-2 text-card-title font-semibold">
              {locale === "zh" ? "第 " + year + " 年" : "Year " + year}
            </h4>
          )}
          <div className="grid min-w-0 items-start gap-4 @min-[42rem]/gallery:grid-cols-2">
            {detail.periods
              .filter((p) => p.year === year)
              .map((period) => (
                <section
                  key={period.order}
                  className="min-w-0 rounded-2xl border border-slate-200 bg-white px-3 pb-1 shadow-xs sm:px-4"
                >
                  <h5 className="flex min-h-16 items-center gap-2.5 border-b border-slate-200 py-2.5 text-card-title font-semibold wrap-anywhere text-slate-900">
                    <SeasonMark term={period.season ?? ""} />
                    {period.label}
                  </h5>
                  <ol className="m-0 list-none divide-y divide-slate-200 p-0">
                    {period.items.map((item) => (
                      <li
                        key={item.order}
                        className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3 text-control wrap-anywhere"
                      >
                        <div className="flex min-w-0 flex-1 basis-44 items-start gap-2.5">
                          <SubjectMark
                            subject={item.courses[0]?.code?.split(" ")[0] ?? ""}
                            size={32}
                          />
                          <div className="min-w-0">
                            <span className="leading-snug font-medium text-slate-900">
                              {item.label}
                            </span>
                            {item.locator && (
                              <p className="mt-0.5 text-meta leading-snug text-slate-600">
                                <span className="sr-only">
                                  {t("Source location", "原文位置")}
                                </span>
                                <span>{item.locator}</span>
                              </p>
                            )}
                          </div>
                        </div>
                        {item.numbers?.map((n) => (
                          <NumberComparison
                            key={n.printed}
                            number={n}
                            showPrinted={(item.numbers?.length ?? 0) > 1}
                            locale={locale}
                          />
                        ))}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 empty:hidden">
                          {item.courses.map((ref, i) => {
                            if (
                              item.numbers?.some(
                                (n) => n.printed === ref.printed,
                              ) &&
                              !ref.code
                            )
                              return null;
                            const code = placement(detail, ref, program);
                            const existing =
                              ref.code && destination?.existing.get(ref.code);
                            return code ? (
                              <Button
                                key={i}
                                variant="outline"
                                className="h-auto min-h-11 max-w-full flex-wrap rounded-lg border-slate-200 bg-white font-semibold whitespace-normal text-primary max-sm:h-auto"
                                aria-label={
                                  t("Add to plan", "添加到规划") +
                                  " " +
                                  ref.code +
                                  " · " +
                                  (existing || destination?.label || "")
                                }
                                title={existing || destination?.label}
                                disabled={!!existing}
                                onClick={() => addCourse(code)}
                              >
                                <Iconify
                                  iconify={
                                    existing ? "lucide:check" : "lucide:plus"
                                  }
                                  size={14}
                                />
                                {ref.code}
                                {existing && (
                                  <span className="font-sans text-meta">
                                    {existing}
                                  </span>
                                )}
                              </Button>
                            ) : (
                              <span
                                key={i}
                                className="text-meta text-muted-foreground"
                              >
                                {ref.printed} · {caveat(ref, locale)}
                              </span>
                            );
                          })}
                          {!item.courses.length &&
                            !item.numbers?.length &&
                            !archive && (
                              <span className="text-meta text-muted-foreground">
                                {t("Check source wording", "请核对原文")}
                              </span>
                            )}
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}
