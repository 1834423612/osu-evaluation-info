import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { TermRibbon } from "./planner-paper";
import { text, type Locale } from "@/lib/i18n";
import type {
  SampleDetail,
  RefProgram,
  SampleCourseRef,
} from "@/lib/planning/reference-model";
import { sampleKind, sampleLabel, placement } from "./sample-evidence";
export type ExampleDestination = {
  control: React.ReactNode;
  label: string;
  existing: ReadonlyMap<string, string>;
};
export type ProgramLink = (id: number, versionId?: number) => void;
export type AddCourse = (code: { subject: string; number: string }) => void;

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
  destination,
}: {
  detail: SampleDetail;
  program?: RefProgram;
  locale: Locale;
  addCourse: AddCourse;
  onProgram?: ProgramLink;
  destination?: ExampleDestination;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const s = detail.sample;
  const version = program?.versions.find((v) => v.id === s.verifiedVersion);
  const years = Array.from(new Set(detail.periods.map((p) => p.year)));
  const archive = detail.edition === "archive";
  return (
    <div className="min-w-0">
      <div className="my-2 border-y border-border bg-card px-3 py-3 sm:px-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-control">
          <span className="font-semibold text-primary">
            {sampleLabel(s, locale)} · {sampleKind(s, locale)}
          </span>
          <span>{[s.campus, s.year].filter(Boolean).join(" · ")}</span>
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
          {s.candidate
            ? t(
                "Adding a course copies its code only. Check prerequisites and current credits in the catalog for your target term and campus.",
                "手动添加只带入课号。请按目标学期和校区实时核对目录学分及先修条件。",
              )
            : t(
                "Read-only source. Check course numbers and current credits in the catalog for your term and campus.",
                "这份资料仅供查阅。课号与学分请按目标学期和校区实时核验。",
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
          {program && onProgram && (
            <Button
              variant="link"
              className="min-h-10 px-0"
              onClick={() => onProgram(program.id, version?.id)}
            >
              {t("View program requirements", "查看专业要求")}
            </Button>
          )}
        </div>
        {!archive && s.candidate && destination && (
          <div className="my-2 border-t pt-3">{destination.control}</div>
        )}
        {!archive && (
          <details className="border-t border-border text-meta text-muted-foreground">
            <summary className="cursor-pointer py-2 font-medium">
              {t("Source status and version", "来源状态与版本")}
            </summary>
            <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 pb-2 wrap-anywhere">
              {[
                [t("Edition", "数据版本"), detail.edition],
                [t("Source version", "来源版本"), s.version ?? "—"],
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
          </details>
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
                  className="min-w-0 border-t-2 border-border bg-card px-3 pb-1 sm:px-4"
                >
                  <h5 className="m-0 flex min-h-12 items-center justify-between gap-3 text-body font-semibold wrap-anywhere">
                    {period.label}
                    {period.season && <TermRibbon term={period.season} />}
                  </h5>
                  <ol className="m-0 list-none divide-y divide-border p-0">
                    {period.items.map((item) => (
                      <li
                        key={item.order}
                        className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-control wrap-anywhere"
                      >
                        <span className="min-w-0 leading-relaxed">
                          {item.label}
                        </span>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          {item.courses.map((ref, i) => {
                            const code = placement(detail, ref, program);
                            const existing =
                              ref.code && destination?.existing.get(ref.code);
                            return code ? (
                              <Button
                                key={i}
                                variant="outline"
                                className="h-auto min-h-11 max-w-full flex-wrap font-mono whitespace-normal text-primary"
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
                          {!item.courses.length && !archive && (
                            <span className="text-meta text-muted-foreground">
                              {t("Check source wording", "请核对原文")}
                            </span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                  {period.items.some((item) => item.locator) && (
                    <details className="border-t border-border text-meta text-muted-foreground">
                      <summary className="flex min-h-11 cursor-pointer items-center gap-2">
                        <Iconify iconify="lucide:file-search" size={15} />
                        {t("Source locations", "原文位置")}
                      </summary>
                      <ol className="mt-0 grid gap-1 pl-4 wrap-anywhere">
                        {period.items
                          .filter((item) => item.locator)
                          .map((item) => (
                            <li key={item.order}>
                              {item.label} · {item.locator}
                            </li>
                          ))}
                      </ol>
                    </details>
                  )}
                </section>
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}
