"use client";
import type { ReactNode } from "react";
import { CourseGradeSummary } from "@/components/catalog/course-grade-summary";
import { Iconify } from "@/components/ui/icons";
import { localizedCampus, text, type Locale } from "@/lib/i18n";
import { HistoryRecord, HistorySummary } from "./study-course-history";
import { SeasonalEvidence } from "./seasonal-evidence";
import type {
  Campus,
  HistoryPage,
  TermOffering,
} from "@/lib/planning/reference-model";
import type { Proposal } from "@/lib/planning/reference-solver";
import { periodLabel } from "@/lib/planning/degree-policy";
import { semesterLabel } from "@/lib/planning/workspace";
import type { StudyAlternative } from "@/lib/planning/study-alternatives";
import { StudyChoices, type TryStudyEdit } from "./study-choices";
import type { StudyPool } from "@/lib/planning/study-adjustments";
import { StudyCourseOptions } from "./study-course-options";
import { PlanningEvidence } from "./planning-evidence";
import type { RiskTools } from "./use-study-risk";
import { RiskActions } from "./study-risk-actions";
import { SubjectMark } from "./semester-visuals";

function Detail({
  icon,
  title,
  children,
}: {
  icon: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="grid min-w-0 gap-2 border-t border-border py-4">
      <h4 className="flex items-center gap-2 font-semibold text-foreground">
        <Iconify iconify={icon} size={17} className="shrink-0 text-[#28615b]" />
        {title}
      </h4>
      {children}
    </section>
  );
}

export function StudyCourseRow({
  tools,
  career,
  locale,
  code,
  scheduled,
  at,
  home,
  title,
  hours,
  observed,
  proposal,
  transition,
  locks,
  history = proposal?.history,
  offeringHistory = proposal?.offeringHistory,
  source,
  course,
  status,
  reason,
  detail,
  load,
  options,
  pool,
  adjust,
  busy,
  from,
}: {
  career?: string;
  locale: Locale;
  tools?: RiskTools;
  code: string;
  scheduled: string;
  at: Campus;
  home: Campus;
  title?: string;
  hours?: number | null;
  observed?: string;
  proposal?: Proposal;
  transition?: "preparation" | "admission";
  locks?: ("term" | "place" | "campus" | "pool")[];
  history?: Proposal["history"];
  offeringHistory?: Proposal["offeringHistory"];
  source?: HistoryPage;
  course?: TermOffering;
  status?: string;
  reason?: string;
  detail?: string;
  load?: string;
  options: StudyAlternative[];
  pool?: StudyPool;
  adjust: TryStudyEdit;
  busy: boolean;
  from?: string;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const term = (code: string) => semesterLabel(periodLabel(code), locale);
  const p = proposal;
  const forecast =
    !!offeringHistory?.curriculumTerm || (!!observed && observed !== scheduled);
  const away = home !== at;
  const basis = localizedCampus(at, locale) + " (" + at + ")";
  const hoursLabel =
    hours == null
      ? t("Check hours", "学分待核")
      : (forecast ? t("Est. ", "约 ") : "") +
        Number(hours.toFixed(3)) +
        t(hours === 1 ? " credit" : " credits", " 学分");
  const state =
    status ??
    (transition === "preparation"
      ? t("Local preparation", "本校准备课")
      : transition === "admission"
        ? t("After admission", "录取后可修")
        : forecast
          ? t("Forecast", "预测开课")
          : p?.conditional
            ? t("Eligibility check", "需核对资格")
            : t("Published", "官方已发布"));
  const notes = [...new Set(p?.review ?? [])];
  const rules = [
    ...new Set(
      course?.rules.map((r) => r.text).filter((s) => s && !notes.includes(s)) ??
        [],
    ),
  ];
  const issue =
    p?.conditional ||
    notes.length > 0 ||
    p?.minimumPrior !== undefined ||
    away ||
    p?.heavy;
  const route = tools?.owner.timing?.find((t) => t.code === code);
  const moved = from && from !== scheduled;
  return (
    <div
      data-study-course={code}
      tabIndex={-1}
      data-study-adjusted={away || moved ? "" : undefined}
      className={
        "grid min-w-0 scroll-mt-36 rounded-xl focus-visible:outline-2 focus-visible:outline-primary " +
        (away || moved
          ? "border-2 border-dashed border-[#b74757] bg-[#fff2f0] p-1.5"
          : options.length || pool
            ? "bg-white ring-1 ring-[#dadfdc] hover:ring-[#529387]"
            : "bg-white")
      }
    >
      {moved && (
        <span className="inline-flex items-center gap-1.5 px-2 py-1 text-meta font-semibold text-[#9a273b]">
          <Iconify iconify="lucide:calendar-clock" size={15} />
          {from < scheduled
            ? t("Moved later", "延后修读")
            : t("Moved earlier", "提前修读")}{" "}
          · {term(from)} → {term(scheduled)}
        </span>
      )}
      <PlanningEvidence
        title={code + " · " + t("Course conditions", "课程条件")}
        description={[term(scheduled), basis, title]
          .filter(Boolean)
          .join(" · ")}
        trigger={
          <button
            type="button"
            data-course-evidence={p ? "suggested" : "existing"}
            className={
              "group/row grid min-h-14 min-w-0 cursor-pointer grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 rounded-xl p-3 text-left text-control transition-colors focus-visible:outline-2 focus-visible:outline-ring " +
              (away || moved
                ? "bg-[#fff2f0] hover:bg-[#ffe8e5]"
                : p
                  ? "hover:bg-[#f0f7f5]"
                  : "bg-[#e5f5ed] hover:bg-[#daeee4]")
            }
          >
            <SubjectMark subject={code.split(" ")[0]} size={32} />
            <strong className="min-w-0 text-card-title leading-tight font-semibold wrap-anywhere text-foreground group-hover/row:text-[#165c59]">
              {code}
            </strong>
            <span className="flex max-w-24 flex-wrap items-center justify-end gap-1 text-right text-meta font-medium text-foreground tabular-nums">
              {hoursLabel}
              <Iconify
                iconify="lucide:chevron-right"
                size={14}
                className="shrink-0 text-muted-foreground"
              />
            </span>
            {title && title !== code && (
              <span
                data-course-title=""
                className="col-span-full line-clamp-2 text-control leading-snug wrap-anywhere text-foreground"
              >
                {title}
              </span>
            )}
            <span className="col-span-full grid min-w-0 gap-1.5 wrap-anywhere">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span
                  title={
                    forecast
                      ? t(
                          "Forecast from previous offerings",
                          "根据往年开课情况预测",
                        )
                      : undefined
                  }
                  className={
                    "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-meta font-medium " +
                    (p
                      ? forecast || p.conditional
                        ? "bg-[#e6eef8] text-[#30557d]"
                        : "bg-[#e8f1fa] text-[#284d75]"
                      : "bg-[#cff0de] text-[#155845]")
                  }
                >
                  <Iconify
                    size={14}
                    iconify={
                      forecast
                        ? "lucide:calendar-clock"
                        : p?.conditional
                          ? "lucide:clipboard-list"
                          : p
                            ? "lucide:calendar-days"
                            : "lucide:bookmark"
                    }
                  />
                  {forecast && !status && !transition ? (
                    <span className="sr-only">{state}</span>
                  ) : (
                    state
                  )}
                </span>
                {locks?.map((kind) => (
                  <span
                    key={kind}
                    data-study-locked={kind}
                    className="inline-flex items-center gap-1 text-meta font-medium text-foreground"
                  >
                    <Iconify iconify="lucide:lock" size={13} />
                    {
                      {
                        place: t("Placement locked", "安排已锁"),
                        term: t("Term locked", "学期已锁"),
                        campus: t("Campus locked", "校区已锁"),
                        pool: t("Group locked", "选修组已锁"),
                      }[kind]
                    }
                  </span>
                ))}
                {p?.heavy && (
                  <span className="text-meta text-[#88500c]">
                    {t("Demanding", "吃力")}
                  </span>
                )}
              </span>
              {history && !offeringHistory && (
                <HistorySummary evidence={history} locale={locale} />
              )}
              {offeringHistory && (
                <span
                  data-seasonal-choice=""
                  className="inline-flex flex-wrap items-center gap-1 text-meta font-medium text-[#165c59] tabular-nums dark:text-foreground"
                >
                  <Iconify iconify="lucide:history" size={14} />
                  {offeringHistory.season} ·{" "}
                  {t(
                    "Observed in " +
                      offeringHistory.years.length +
                      (offeringHistory.years.length === 1 ? " year" : " years"),
                    offeringHistory.years.length + " 个同季有记录",
                  )}
                </span>
              )}
              {away && (
                <span className="flex items-center gap-1 text-meta font-semibold text-[#264f84]">
                  <Iconify iconify="lucide:map-pin" size={14} />
                  {t("Cross-campus · ", "跨校修读 · ")}
                  {basis}
                </span>
              )}
            </span>
          </button>
        }
      >
        <article
          data-condition-content=""
          className="grid min-w-0 text-control leading-relaxed wrap-anywhere"
        >
          <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl bg-[#e8f4f0] p-3 text-[#164947]">
            <SubjectMark subject={code.split(" ")[0]} size={42} />
            <div className="grid min-w-0 flex-1 gap-0.5">
              <strong className="text-card-title">
                {state} · {hoursLabel}
              </strong>
              <span className="text-meta text-muted-foreground">
                {term(scheduled)} ·{" "}
                {away && t("Cross-campus · ", "跨校修读 · ")}
                {basis}
              </span>
            </div>
          </div>
          <CourseGradeSummary
            campus={at}
            term={scheduled}
            {...{ code, locale, career }}
          />
          {issue && (
            <section className="mb-4 grid gap-2 rounded-xl bg-[#fff3dd] p-3 text-[#70400a]">
              <h4 className="flex items-center gap-2 font-semibold">
                <Iconify iconify="lucide:clipboard-list" size={17} />
                {t("Before enrolling", "选课前先核对")}
              </h4>
              {away && (
                <p className="m-0">
                  {t(
                    "Check campus permission, travel and whether there is an online section.",
                    "跨校修读需核对选课许可、通勤安排及是否有线上班。",
                  )}
                </p>
              )}
              {p?.minimumPrior !== undefined && (
                <p className="m-0">
                  {t(
                    "Complete at least " +
                      p.minimumPrior +
                      " credits before this term.",
                    "本学期前需修满 " + p.minimumPrior + " 学分。",
                  )}
                </p>
              )}
              {p?.conditional && (
                <p className="m-0">
                  {transition === "admission"
                    ? t(
                        "This term assumes admission to the target program and completion of its prerequisites. The enrollment decision is separate.",
                        "按届时已转入目标专业且通过先修课试排。仍需按学院流程申请。",
                      )
                    : transition === "preparation"
                      ? t(
                          "This campus offers preparation courses. Plan a move to a degree campus to finish the program.",
                          "当前校区可以修准备课程。完成学位还需安排转到开设该专业的校区。",
                        )
                      : p.code === "EXP 1100.01"
                        ? t(
                            "The Exploration survey requires permission. Check that your college accepts it.",
                            "Exploration 新生课需许可，请确认学院接受该替代课程。",
                          )
                        : t(
                            "This draft assumes earlier courses are passed. Check eligibility before registering.",
                            "暂按先前课程均顺利修完安排。注册前请核对修读资格。",
                          )}
                </p>
              )}
              {load && <p className="m-0">{load}</p>}
              {notes.map((s) => (
                <p key={s} className="m-0">
                  {s}
                </p>
              ))}
            </section>
          )}

          {!!(reason || detail || p?.introductory) && (
            <Detail
              icon="lucide:flag"
              title={t("Why this course", "为什么排这门课")}
            >
              {reason && <p className="m-0">{reason}</p>}
              {p?.introductory && (
                <p className="m-0">
                  {t(
                    "Introductory seminar, scheduled early.",
                    "导论课程优先安排在前期。",
                  )}
                </p>
              )}
              {detail && (
                <span className="text-meta text-muted-foreground">
                  {detail}
                </span>
              )}
            </Detail>
          )}
          {!!p?.prerequisites.length && (
            <Detail
              icon="lucide:list-tree"
              title={t("Related courses", "相关课程")}
            >
              <div className="flex flex-wrap gap-2">
                {p.prerequisites.map((c) => (
                  <span
                    key={c}
                    className="rounded-md bg-[#eaf1fa] px-2 py-1 font-medium text-[#294c78]"
                  >
                    {c}
                  </span>
                ))}
              </div>
            </Detail>
          )}
          {offeringHistory && (
            <SeasonalEvidence
              evidence={offeringHistory}
              campus={at}
              locale={locale}
            />
          )}
          {history && !offeringHistory?.curriculumTerm && (
            <Detail
              icon="lucide:history"
              title={t("Same-season offering history", "同季开课记录")}
            >
              <HistoryRecord
                locale={locale}
                source={source}
                evidence={history}
              />
            </Detail>
          )}
          {tools && (
            <Detail
              icon="lucide:calendar-clock"
              title={t("What if the timing changes?", "换个学期会怎样？")}
            >
              {!!route?.unlocks.length && (
                <p className="m-0">
                  {t("Later courses on this route", "此路线的后续课程")} ·{" "}
                  {route.unlocks.join(", ")}
                </p>
              )}
              <p className="m-0 text-meta text-muted-foreground">
                {t(
                  "Skip lets the course move earlier or later. A missed course can only be made up later. Your plan stays unchanged.",
                  "移出本学期可以提前或延后，已错过则只能在之后补修。试算不会更改原方案。",
                )}
              </p>
              <RiskActions
                {...{ tools, code, locale }}
                term={scheduled}
                details
                offeringCampus={forecast ? at : undefined}
                locked={!p || !!from}
              />
            </Detail>
          )}
          <Detail
            icon="lucide:book-open"
            title={t("Catalog basis", "目录依据")}
          >
            <strong className="font-medium">
              {offeringHistory?.curriculumTerm
                ? t("Course rules from ", "课程规则取自 ") +
                  term(offeringHistory.curriculumTerm) +
                  " · " +
                  basis
                : observed
                  ? term(observed) + " · " + basis
                  : t("No matching catalog evidence.", "没有匹配的开课记录。")}
            </strong>
            {course?.fetchedAt && (
              <span className="text-meta text-muted-foreground">
                {t("Catalog checked ", "目录核对日期 ")}
                {course.fetchedAt.slice(0, 10)}
              </span>
            )}
            {forecast && (
              <p className="m-0 text-meta leading-relaxed text-[#77501a]">
                {t(
                  "This is a same-season estimate. Sections and seats are unconfirmed.",
                  "按同季历史开课记录预测，实际班次和余位尚未确认。",
                )}
              </p>
            )}
            {!!rules.length && (
              <ul className="m-0 grid list-none gap-2 p-0">
                {rules.map((s) => (
                  <li key={s} className="rounded-lg bg-muted p-3">
                    {s}
                  </li>
                ))}
              </ul>
            )}
          </Detail>
        </article>
      </PlanningEvidence>
      {(options.length > 0 || pool) && (
        <div className="mx-2 flex flex-wrap items-center justify-between gap-x-2 border-t border-border px-1">
          {pool && <StudyChoices {...{ locale, pool, code, adjust, busy }} />}
          <StudyCourseOptions
            items={options}
            {...{ locale, adjust, busy }}
            draft={!p}
          />
        </div>
      )}
    </div>
  );
}
