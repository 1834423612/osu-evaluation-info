"use client";

import type { ReactNode } from "react";
import { SectionHeading } from "@/components/ui/page-header";
import { WorkspacePanel } from "@/components/ui/workspace-panel";
import { Iconify } from "@/components/ui/icons";
import { SubjectMark } from "./semester-visuals";
import {
  localizedCampus,
  localizedTermCode,
  text,
  type Locale,
} from "@/lib/i18n";
import {
  type campusFeasibility,
  type CampusAvailability,
  type CampusRequirement,
  type CampusSelection,
} from "@/lib/planning/campus-feasibility";
import type { campusDecisions } from "@/lib/planning/visit-policy";
import type { StudyInput } from "@/lib/planning/reference-solver";
import type { RegionalCompletion } from "@/lib/planning/regional-programs";

type Review = ReturnType<typeof campusFeasibility>;
const sources = {
  appointments: "https://ugeducation.osu.edu/advising/students/add-drop-class",
  faq: "https://campuschange.osu.edu/faqs.html",
  advising: {
    LMA: "https://lima.osu.edu/academics/academic-advising",
    MNS: "https://mansfield.osu.edu/academic-advising/campus-change",
    MRN: "https://osumarion.osu.edu/academic-advising/campus-change",
    NWK: "https://newark.osu.edu/academic-advising/campus-change",
    WST: "https://ati.osu.edu/academic-advising/campus-change",
  },
  change: "https://campuschange.osu.edu/process.html",
  policy:
    "https://registrar.osu.edu/student-hub/course-enrollment-information/multi-campus-students/",
};
const disclosure =
  "min-h-11 cursor-pointer rounded-sm py-3 text-meta font-medium text-[#155e55] hover:underline focus-visible:outline-2 focus-visible:outline-primary";

function Source({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-sm text-meta font-medium underline decoration-current/40 underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-primary"
    >
      {children}
      <Iconify iconify="lucide:arrow-up-right" size={14} className="shrink-0" />
    </a>
  );
}
function labels(locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const term = (value: string) => localizedTermCode(value, locale);
  const campus = (value: string) => localizedCampus(value, locale);
  const phase = (p: Review["phases"][number]) =>
    [
      term(p.terms[0]),
      ...(p.terms.length > 1 ? [term(p.terms.at(-1)!)] : []),
    ].join(" – ") +
    " · " +
    p.allowed.map(campus).join(" + ");
  const state = {
    published: t("Published", "目录已确认"),
    forecast: t("Same-season forecast", "同季预测"),
    elsewhere: t("Match only with another campus", "仅在加入其他校区后找到"),
    unpublished: t("Term unpublished", "学期目录未公布"),
    missing: t("No match in this catalog", "本次目录未查到"),
    review: t("Insufficient evidence", "信息不足"),
    conflict: t("Saved placement conflict", "已选安排冲突"),
  };
  return { t, term, campus, phase, state };
}
function routeLabel(status: RegionalCompletion["state"], locale: Locale) {
  const t = labels(locale).t;
  return {
    listed: t("Degree listed", "列有该学位"),
    conditional: t("Conditions apply", "有条件完成"),
    "columbus-required": t("Columbus coursework required", "须到哥伦布修课"),
    "not-listed": t("Degree not listed here", "该校区未列出此学位"),
    unknown: t("Confirm with the department", "须向院系确认"),
  }[status];
}
const concern = (item: CampusAvailability) =>
  item.state !== "published" && item.state !== "forecast";

type Visit = ReturnType<typeof campusDecisions>[number];
function VisitSummary({ row, locale }: { row: Visit; locale: Locale }) {
  const { t, term, campus } = labels(locale);
  const reason: Record<string, string> = {
    prior_short: t(
      "Not enough eligible credits before this term.",
      "此前可计学分不足。",
    ),
    prior_unknown: t(
      "Verify earlier credits and dates.",
      "请核对既往学分及取得时间。",
    ),
    prior_conditional: t(
      "Depends on passing earlier courses.",
      "须先通过此前课程才可能达标。",
    ),
    threshold_same_term: t(
      "The threshold is reached in this term, not before it.",
      "本学期才可能达标，请检查后续学期。",
    ),
    gpa_unknown: t("Verify your OSU GPA.", "请核实 OSU GPA。"),
    gpa_short: t(
      "An OSU GPA below 2.0 requires special permission from your regional campus advisor.",
      "OSU 累计 GPA 低于 2.0，需向分校顾问申请特别许可。",
    ),
    diploma_unknown: t(
      "Check when you finished high school.",
      "请核实高中毕业日期。",
    ),
    posted_away: t(
      "An off-campus grade is already posted.",
      "已有异校成绩入账。",
    ),
    credits_unknown: t(
      "Confirm missing or variable credit hours.",
      "缺失或可变学分需要核实。",
    ),
    campus_unknown: t("Check the offering campus.", "请核实开课校区。"),
    multiple_visits: t(
      "Ask about approval for several courses in the same term.",
      "请核实同学期多门跨校课能否一并获批。",
    ),
    equal_load: t("The credit loads are equal.", "本校与跨校学分相等。"),
    away_majority: t(
      "More credits are offered away from your home campus.",
      "跨校课程学分超过本校。",
    ),
    permission_required: t(
      "Check registration permission with your advisor.",
      "请向顾问确认跨校注册许可。",
    ),
    policy_unknown: t(
      "Check the policy for this program and term.",
      "尚无适用于此项目和学期的明确政策。",
    ),
    first_year: t(
      "The planner considers visits from year two.",
      "本工具从第二年起才试排跨校课。",
    ),
    predicted: t(
      "Check the published schedule when available.",
      "含预测班次，公布后请复核。",
    ),
    no_col: t("You excluded Columbus offerings.", "你已排除主校开课。"),
    attendance_unknown: t(
      "Confirm whether you need to travel to Columbus.",
      "上课地点不明，请确认是否需到主校。",
    ),
    no_travel: t(
      "You excluded travel to Columbus.",
      "你已排除前往主校的课程。",
    ),
    withdrawn: t("Check the withdrawn course.", "请核对撤课记录。"),
    permission_denied: t("Permission was denied.", "注册未获许可。"),
    evidence_conflict: t("Course records disagree.", "课程记录存在冲突。"),
  };
  const allowed = row.decision === "allow";
  const credits = (amount: number | null) =>
    amount === null ? t("Unknown", "待核实") : amount + t(" credits", " 学分");
  return (
    <article
      data-campus-visit={row.term}
      data-visit-decision={row.decision}
      className="grid min-w-0 gap-2 rounded-md border border-border px-3 py-2.5 text-meta"
    >
      <h4 className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-control font-semibold">
        <Iconify
          iconify="lucide:arrow-right-left"
          size={16}
          className="shrink-0"
        />
        {term(row.term)}
        <span
          className={
            allowed ? "text-meta text-success" : "text-meta text-warning"
          }
        >
          {allowed
            ? t("Within planning limits", "通过排课检查")
            : row.decision === "review"
              ? t("For comparison only", "仅供比较")
              : t("Needs replanning", "需要重新规划")}
        </span>
      </h4>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-muted-foreground">
          {t("Cross-campus courses", "跨校课程")} · {row.visitCount}
        </span>
        {row.courses.map((code, i) => (
          <strong key={code + i} className="font-semibold tabular-nums">
            {code}
          </strong>
        ))}
      </div>
      <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-1.5">
        {Object.entries(row.byOfferingCampus).map(([code, hours]) => (
          <div
            key={code}
            className="flex flex-wrap items-center justify-between gap-x-2 rounded-sm bg-muted/65 px-2 py-1.5"
          >
            <dt>
              {campus(code)}
              {row.homeCampus === code && t(" · home", " · 所属校区")}
            </dt>
            <dd className="m-0 font-semibold tabular-nums">{credits(hours)}</dd>
          </div>
        ))}
      </dl>
      {row.homeCampus !== "COL" && (
        <p className="m-0 tabular-nums">
          {t("Before this term", "进入该学期前")} · {t("Earned ", "已获 ")}
          {credits(row.priorEarned)}
          {row.priorConditional > 0 &&
            t(" · If passed +", " · 若通过另加 ") +
              credits(row.priorConditional)}
          {row.remaining !== null && row.remaining > 0 && (
            <span className="text-warning">
              {" "}
              · {t("Short by ", "尚差 ")}
              {credits(row.remaining)}
            </span>
          )}
        </p>
      )}
      {row.billingReview && (
        <p data-visit-billing="" className="m-0 text-warning">
          {t(
            "Check billing separately. Fees do not establish registration permission.",
            "请单独核实学费归属。不能凭计费规则确定注册许可。",
          )}
        </p>
      )}
      <div className="flex flex-wrap gap-x-2 gap-y-1 leading-relaxed">
        {row.reasons.map((key) => (
          <span key={key} data-visit-reason={key}>
            {reason[key] ??
              t(
                "Confirm the requirement with your advisor.",
                "请与顾问确认适用条件。",
              )}
          </span>
        ))}
      </div>
      {row.unknownRows.length > 0 && (
        <p className="m-0 text-warning">
          {t("Check credits or campus", "学分或校区待核")} ·{" "}
          {row.unknownRows.join(", ")}
        </p>
      )}
      {!allowed && (
        <p className="m-0 font-medium">
          {t(
            "Check with your advisor. This arrangement will not be applied automatically.",
            "请向顾问核实，系统不会自动采用此安排。",
          )}
        </p>
      )}
    </article>
  );
}

function ChangeGuidance({
  visits,
  locale,
  review,
  input,
}: {
  visits: Visit[];
  locale: Locale;
  review: Review;
  input: StudyInput;
}) {
  const { t, term, campus } = labels(locale),
    move = review.transition;
  const total = Number((move.earned + move.projected).toFixed(6));
  const regional =
    input.catalog.campus !== "COL" && input.tree.program.career === "UGRD";
  const approved = (input.options.degree ?? input.options.campusPlan)
    ?.campusApproved;
  const advice = approved
    ? t(
        "You marked your transfer as approved. Confirm the effective term.",
        "你已标记转校申请获批，请核对生效学期。",
      )
    : move.earned >= 30
      ? t(
          "Ask your advisor to confirm your eligibility and effective term.",
          "已记录至少 30 学分，请向顾问确认转校资格和生效学期。",
        )
      : move.applyTerm
        ? t("Discuss applying in ", "可与分校顾问商议申请的学期为 ") +
          term(move.applyTerm) +
          (move.earliestTerm
            ? t(
                ". First modeled term after reaching 30 credits is ",
                "，预计达标后的首个规划学期为 ",
              ) + term(move.earliestTerm)
            : "")
        : move.conditionalTerm
          ? t(
              "Check course origins to see if you could reach 30 credits in ",
              "请先核对课程来源，确认能否在 ",
            ) +
            term(move.conditionalTerm) +
            t(".", " 修满 30 学分。")
          : move.term
            ? t(
                "Check earlier credits or try a later move. This plan falls short of 30.",
                "转校前可核算学分不足 30。请核实既往学分，或尝试推迟转校。",
              )
            : t(
                "Check your record with your regional advisor. Fewer than 30 eligible credits are on file.",
                "可核算学分不足 30，请与分校顾问核对记录。",
              );
  const cap = (n: number) => Math.min(n, 30);
  return (
    <div
      data-campus-transfer
      tabIndex={-1}
      className="grid min-w-0 scroll-mt-[calc(var(--app-header-height)+6rem)] gap-2 border-t border-border pt-4 focus-visible:outline-2 focus-visible:outline-ring"
    >
      {regional && (
        <>
          <h3 className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-card-title font-semibold">
            <Iconify
              iconify="lucide:route"
              size={18}
              className="shrink-0 text-[#155e55]"
            />
            {move.term
              ? t("Before moving to Columbus in ", "转到哥伦布前 · ") +
                term(move.term)
              : t("Planning a move to Columbus", "规划转至哥伦布")}
          </h3>
          <div className="grid gap-x-5 gap-y-3 rounded-md bg-muted/60 p-3 @min-[680px]/campus:grid-cols-2">
            <div className="grid min-w-0 content-center gap-2">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-meta font-medium tabular-nums">
                <span className="text-success">
                  {t("Earned ", "已获 ")}
                  {move.earned}
                </span>
                <span className="text-[#315b80]">
                  {t("+ projected ", "+ 预计 ")}
                  {move.projected}
                </span>
                <strong className="ms-auto text-card-title">
                  = {total} / 30
                </strong>
              </div>
              <div
                className="flex h-2 overflow-hidden rounded-full bg-border"
                aria-hidden="true"
              >
                <span
                  className="bg-success"
                  style={{ width: (100 * cap(move.earned)) / 30 + "%" }}
                />
                <span
                  className="bg-[#517f9e]"
                  style={{
                    width: (100 * (cap(total) - cap(move.earned))) / 30 + "%",
                  }}
                />
              </div>
              {(move.exam > 0 || move.transfer > 0 || move.uncertain) && (
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-meta text-muted-foreground tabular-nums">
                  {move.exam > 0 && (
                    <span>
                      {t("exam credits excluded ", "已排除考试学分 ")}
                      {move.exam}
                    </span>
                  )}
                  {move.transfer > 0 && (
                    <span>
                      {t("transfer credits to verify ", "转入学分待核 ")}
                      {move.transfer}
                    </span>
                  )}
                  {move.uncertain && (
                    <span>
                      {t(
                        "Some records could not be counted.",
                        "部分记录无法计入。",
                      )}
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className="grid content-center gap-1">
              <p className="m-0 font-medium">{advice}</p>
              {!approved && move.term && (
                <p className="m-0 text-meta text-warning">
                  {t(
                    "Until approval, new Columbus courses stay in your draft. OSU may remove them if the request is denied.",
                    "转校获批前，新增的主校课只保留在草稿里。若申请被拒，学校可能移除这些选课。",
                  )}
                </p>
              )}
            </div>
          </div>
          <p className="m-0 max-w-prose text-meta leading-relaxed text-muted-foreground">
            {t(
              "Columbus courses, including online sections, normally require 30 credits earned after high school and an OSU GPA of at least 2.0. AP, other exam credits and high-school College Credit Plus do not count.",
              "主校课程（含网课）通常要求高中毕业后取得 30 学分，且 OSU 累计 GPA 至少为 2.0。AP 等考试学分和高中期间的 College Credit Plus（CCP）不计入。",
            )}
          </p>
          {move.pendingHours > 0 && (
            <details className="rounded-md bg-warning-soft px-3 text-warning">
              <summary className="min-h-11 cursor-pointer py-2.5 font-medium focus-visible:outline-2 focus-visible:outline-primary">
                {t("Verify course origin", "核对课程来源")} ·{" "}
                {move.pending.length}
                {t(" courses", " 门")} · +{move.pendingHours}
                {t(" possible credits", " 可能计入的学分")}
              </summary>
              <p className="m-0 pb-2 text-meta">
                {t(
                  "The catalog matches these courses, but their credit source is unknown. If all count after completion, the total would be ",
                  "课程与当期校区目录一致，导入记录未注明学分来源。若修完后均获认可，合计可达 ",
                )}
                <strong>
                  {Number((total + move.pendingHours).toFixed(6))}
                </strong>
                {t(" credits.", " 学分。")}
              </p>
              <ul className="m-0 list-none divide-y divide-warning/20 p-0 pb-2 text-meta tabular-nums">
                {move.pending.map((row) => (
                  <li
                    key={row.code}
                    className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5"
                  >
                    <span className="font-medium">{row.code}</span>
                    <span>
                      {term(row.term)} ·{" "}
                      {row.registered
                        ? t("Registered", "已注册")
                        : t("Planned", "计划中")}{" "}
                      · {row.hours}
                      {t(" credits", " 学分")}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      {visits.map((row) => (
        <VisitSummary key={row.term} row={row} locale={locale} />
      ))}
      <details>
        <summary className={disclosure}>
          {t("Campus rules and advising", "校区政策与顾问联系方式")}
        </summary>
        <div className="grid gap-2 text-meta leading-relaxed text-muted-foreground">
          {regional && (
            <p className="m-0 max-w-prose">
              {t(
                "This estimate uses dated coursework since entry. Projected hours count only after completion. Confirm graduation date, transfer credit and GPA with your advisor. Apply through your regional advisor in the term you expect to reach 30.",
                "按入学后有学期记录的课程估算，预计学分须修完才可计入。请向顾问核对高中毕业时间、转入学分和 GPA。可在预计修满 30 学分的学期向分校顾问申请。",
              )}
            </p>
          )}
          {!visits.length && (
            <p className="m-0 max-w-prose">
              {t(
                "Before studying across campuses, check permission, section restrictions and travel. Fees generally follow the campus carrying the most credits.",
                "跨校修课前请确认许可、班次限制和通勤。费用通常按主要修课校区计算。",
              )}
            </p>
          )}
          {!!input.options.regional?.length && (
            <p className="m-0 max-w-prose">
              {t(
                "Columbus students generally need to wait until all enrollment appointments open to add regional classes. ",
                "哥伦布校区学生通常需要等所有选课时段开放后，才能加选分校班次。",
              )}
              <Source href={sources.appointments}>
                {t("When to enroll", "选课时间说明")}
              </Source>
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-4">
            {regional && (
              <>
                <Source href={sources.change}>
                  {t("OSU application steps", "OSU 转校申请流程")}
                </Source>
                <Source href={sources.faq}>
                  {t("Eligibility and deadlines", "申请条件与截止时间")}
                </Source>
              </>
            )}
            {input.catalog.campus !== "COL" && regional && (
              <Source href={sources.advising[input.catalog.campus]}>
                {campus(input.catalog.campus)} ·{" "}
                {t("Contact your advisor", "联系本校区顾问")}
              </Source>
            )}
            <Source href={sources.policy}>
              {t("Registrar’s multi-campus policy", "注册处跨校政策")}
            </Source>
          </div>
        </div>
      </details>
    </div>
  );
}

const tones = {
  check: {
    icon: "lucide:circle-alert",
    tint: "bg-warning-soft text-warning",
    text: "text-warning",
  },
  forecast: {
    icon: "lucide:trending-up",
    tint: "bg-[#f0ecfa] text-[#604883]",
    text: "text-[#604883]",
  },
  published: {
    icon: "lucide:book-open",
    tint: "bg-success-soft text-success",
    text: "text-success",
  },
  selected: {
    icon: "lucide:calendar-days",
    tint: "bg-[#e9f2fa] text-[#245777]",
    text: "text-[#245777]",
  },
};

function Evidence({
  item,
  locale,
  selection = false,
}: {
  item: CampusAvailability;
  locale: Locale;
  selection?: boolean;
}) {
  const { t, state, term, campus } = labels(locale);
  const tone =
    tones[
      item.state === "forecast" || item.state === "published"
        ? item.state
        : "check"
    ];
  const matching = selection && !concern(item);
  return (
    <div className="grid min-w-0 content-start gap-1 text-meta">
      <span
        className={"inline-flex items-start gap-1.5 font-semibold " + tone.text}
      >
        <Iconify iconify={tone.icon} size={15} className="mt-0.5 shrink-0" />
        {state[item.state]}
      </span>
      {item.evidence.map((r, i) => (
        <div
          key={i}
          className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular-nums"
        >
          {!matching && (
            <>
              <strong className="font-medium">{r.code}</strong>
              <span>
                {campus(r.campus)} · {term(r.term)}
              </span>
            </>
          )}
          <span className="text-muted-foreground">
            {r.hours}
            {t(r.hours === 1 ? " credit" : " credits", " 学分")}
          </span>
          {r.term !== r.observedTerm && (
            <span className="text-muted-foreground">
              {t("Based on ", "依据 ")}
              {term(r.observedTerm)}
            </span>
          )}
        </div>
      ))}
      {item.state === "elsewhere" && (
        <p className="m-0 leading-relaxed text-muted-foreground">
          {t(
            "Check whether a section is online and whether you may enroll across campuses.",
            "请查看班次是否支持网课，并核实跨校选课资格。",
          )}
        </p>
      )}
    </div>
  );
}

function Selection({
  row,
  locale,
  review,
}: {
  row: CampusSelection;
  locale: Locale;
  review: Review;
}) {
  const { term, campus, t } = labels(locale);
  const home = review.phases.find(
    (p) => row.term && p.terms.includes(row.term),
  )?.home;
  const status = {
    planned: t("Your plan", "已计划"),
    registered: t("Marked registered", "标记已注册"),
    "in-progress": t("In progress", "在修"),
    suggested: t("Suggested", "建议课程"),
  };
  return (
    <li className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5 gap-y-1.5 py-3 @min-[600px]/campus:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.2fr)]">
      <SubjectMark subject={row.code.split(" ")[0]} size={32} />
      <div className="grid min-w-0 gap-0.5">
        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <strong className="font-semibold">{row.code}</strong>
          <span className="text-meta text-muted-foreground">
            {status[row.source]}
          </span>
        </span>
        <span className="text-meta text-muted-foreground">
          {row.term && row.campus
            ? term(row.term) + " · " + campus(row.campus)
            : t("Choose a term and campus", "请选择学期与校区")}
        </span>
        {home && row.campus && home !== row.campus && (
          <span className="inline-flex items-center gap-1 text-meta font-medium text-[#245777]">
            <Iconify
              iconify="lucide:arrow-right-left"
              size={15}
              className="shrink-0"
            />
            {t("Cross-campus from ", "跨校修读 · 所属校区 ")}
            {campus(home)}
          </span>
        )}
      </div>
      <div className="col-start-2 grid min-w-0 gap-1 @min-[600px]/campus:col-start-3">
        <Evidence item={row} locale={locale} selection />
        {row.alternatives && (
          <p className="m-0 text-meta">
            {t("Confirm the full course number · ", "请确认完整课号 · ")}
            {row.alternatives.join(", ")}
          </p>
        )}
        {row.state === "conflict" && (
          <p className="m-0 text-meta">
            {t(
              "Before moving this class, check the saved term, your home and allowed campuses, and the hours.",
              "调整前请核对已存学期、主校区、允许修课的校区及学分。",
            )}
          </p>
        )}
      </div>
    </li>
  );
}

function Requirement({
  row,
  locale,
  review,
}: {
  row: CampusRequirement;
  locale: Locale;
  review: Review;
}) {
  const { t, phase, state } = labels(locale),
    limits = row.limits;
  const choices = row.codes.length > 1;
  const thresholds = [
    limits.children &&
      (limits.exactChildren
        ? t("Exactly ", "恰选 ")
        : t("At least ", "至少选 ")) +
        limits.children +
        t(" branches", " 项"),
    limits.courses &&
      (limits.exactCourses
        ? t("Exactly ", "恰选 ")
        : t("At least ", "至少选 ")) +
        limits.courses +
        t(limits.courses === 1 ? " course" : " courses", " 门"),
    limits.credits &&
      (limits.exactCredits ? t("Exactly ", "恰好 ") : t("At least ", "至少 ")) +
        limits.credits +
        t(" credits", " 学分"),
  ].filter(Boolean);
  return (
    <li className="grid min-w-0 items-start gap-x-5 gap-y-2 py-3 @min-[600px]/campus:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="grid min-w-0 gap-1">
        <strong className="font-semibold">{row.title}</strong>
        {choices && (
          <span className="text-meta text-muted-foreground">
            {thresholds.join(" · ") || t("Choice group", "选课组")}
          </span>
        )}
        {row.progress.length > 0 && (
          <span className="text-meta">
            {t("Recorded or in progress · ", "已修或在修 · ")}
            {row.progress.join(", ")}
          </span>
        )}
        {choices && (
          <details>
            <summary className={disclosure}>
              {t("Course options", "候选课程")} ({row.codes.length})
            </summary>
            <div className="flex flex-wrap gap-1 text-meta">
              {row.codes.map((code) => (
                <span
                  key={code}
                  className="rounded-sm bg-muted px-1.5 py-0.5 tabular-nums"
                >
                  {code}
                </span>
              ))}
            </div>
          </details>
        )}
        {!choices && row.codes[0] && row.codes[0] !== row.title && (
          <span className="text-meta">{row.codes[0]}</span>
        )}
      </div>
      <div className="grid min-w-0 gap-1.5">
        <Evidence item={row.current} locale={locale} />
        {row.stay.state !== row.current.state && (
          <p className="m-0 text-meta text-muted-foreground">
            {t("Starting campus only · ", "仅留在起始校区 · ")}
            {state[row.stay.state]}
          </p>
        )}
        {review.phases.length > 1 && (
          <details>
            <summary className={disclosure}>
              {t("Compare campus periods", "按校区时段对比")}
            </summary>
            <div className="grid divide-y divide-border rounded-md bg-muted/50 px-3 text-meta">
              {row.phases.map((v, i) => (
                <div key={i} className="grid gap-1.5 py-2">
                  <strong className="font-medium">
                    {phase(review.phases[i])}
                  </strong>
                  <Evidence item={v} locale={locale} />
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    </li>
  );
}

function Results({
  id,
  label,
  children,
  count,
  tone,
  hint,
}: {
  id: string;
  label: string;
  children: ReactNode;
  count: number;
  tone: keyof typeof tones;
  hint: string;
}) {
  if (!count) return null;
  const { tint, icon, text } = tones[tone];
  return (
    <details
      data-campus-group={id}
      className="group/campus border-t border-border"
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2.5 rounded-sm py-3 hover:text-[#155e55] focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
        <span
          className={
            "inline-grid size-8 shrink-0 place-items-center rounded-md " + tint
          }
        >
          <Iconify iconify={icon} size={18} />
        </span>
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="font-semibold">{label}</span>
          <span className="text-meta text-muted-foreground">{hint}</span>
        </span>
        <span
          className={
            "shrink-0 text-card-title font-semibold tabular-nums " + text
          }
        >
          {count}
        </span>
        <Iconify
          iconify="lucide:chevron-down"
          size={16}
          className="shrink-0 -rotate-90 text-muted-foreground group-open/campus:rotate-0"
        />
      </summary>
      <ul
        tabIndex={0}
        aria-label={label}
        className="m-0 max-h-[55dvh] list-none divide-y divide-border/65 overflow-y-auto overscroll-contain border-t border-border/65 p-0 pr-1 focus-visible:outline-2 focus-visible:outline-ring"
      >
        {children}
      </ul>
    </details>
  );
}

export function CampusReview({
  visits,
  input,
  review,
  locale,
}: {
  input: StudyInput;
  visits: Visit[];
  review: Review;
  locale: Locale;
}) {
  const { t, phase, campus, term } = labels(locale);
  const { initial, destination, phases, requirements, selected } = review;
  const first = input.catalog.campus,
    last = phases.at(-1)!.home;
  const routes: [string, RegionalCompletion][] = [[first, initial]];
  if (first !== last) routes.push([last, destination]);
  const problems = requirements.filter((row) => concern(row.current));
  const projected = requirements.filter(
    (row) => row.current.state === "forecast",
  );
  const published = requirements.filter(
    (row) => row.current.state === "published",
  );
  const breakdown = [
    [t("Published", "目录已确认"), published.length, "bg-success"],
    [t("Forecast", "同季预测"), projected.length, "bg-[#8d7bab]"],
    [t("To check", "待核对"), problems.length, "bg-[#cf963f]"],
  ] as const;
  const stayIssues = requirements.filter((row) => concern(row.stay));
  const issues = selected.filter(concern);
  const others = selected.filter((row) => !concern(row));
  return (
    <WorkspacePanel
      aria-label={t("Campus review", "校区可行性检查")}
      className="@container/campus grid min-w-0 gap-4 rounded-xl border border-border bg-card p-3 text-control wrap-anywhere @min-[600px]/ref:p-4"
    >
      <SectionHeading className="mb-0">
        {t("Campus review", "校区可行性检查")}
      </SectionHeading>
      <ol className="m-0 flex min-w-0 list-none flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-muted/60 p-3 text-control tabular-nums">
        {phases.map((p, i) => (
          <li
            key={p.terms[0]}
            className="inline-flex min-w-0 items-center gap-2 font-medium"
          >
            <Iconify
              iconify={i ? "lucide:arrow-right" : "lucide:map-pin"}
              size={18}
              className="shrink-0 text-[#155e55]"
            />
            {phase(p)}
          </li>
        ))}
      </ol>
      <div
        className={
          "grid min-w-0 gap-x-6 gap-y-3 " +
          (routes.length > 1 ? "@min-[670px]/campus:grid-cols-2" : "")
        }
      >
        {routes.map(([code, route]) => (
          <div key={code} className="grid min-w-0 content-start gap-1">
            <h3
              className={
                "m-0 flex items-start gap-2 text-card-title font-semibold " +
                (route.state === "listed" ? "text-success" : "text-warning")
              }
            >
              <Iconify
                iconify={
                  route.state === "listed"
                    ? "lucide:circle-check"
                    : "lucide:circle-alert"
                }
                size={17}
                className="mt-0.5 shrink-0"
              />
              {campus(code)} · {routeLabel(route.state, locale)}
            </h3>
            <p className="m-0 max-w-prose text-control leading-relaxed text-muted-foreground">
              {t(route.note, route.noteZh)}
            </p>
            <Source href={route.source}>
              {t(
                "OSU degree information · checked ",
                "OSU 学位说明 · 核对日期 ",
              )}
              {route.date}
            </Source>
          </div>
        ))}
      </div>
      {first !== last && stayIssues.length > 0 && (
        <p className="m-0 text-meta text-muted-foreground">
          {t("If you stay at ", "若全程留在")}
          {campus(first)}
          {t(", check ", "修读，仍需核对 ")}
          <strong className="text-foreground tabular-nums">
            {stayIssues.length}
          </strong>
          {t(
            stayIssues.length === 1 ? " requirement." : " requirements.",
            " 项课程要求。",
          )}
        </p>
      )}
      <ChangeGuidance
        visits={visits}
        input={input}
        locale={locale}
        review={review}
      />
      <div className="min-w-0">
        {!!requirements.length && (
          <div className="grid min-w-0 gap-2 border-t border-border py-4">
            <h3 className="m-0 flex flex-wrap items-baseline justify-between gap-2 text-card-title font-semibold">
              {t("Course requirements by source", "课程要求的开课依据")}
              <span className="text-meta font-normal text-muted-foreground tabular-nums">
                {t(
                  requirements.length === 1
                    ? "1 requirement"
                    : requirements.length + " requirements",
                  requirements.length + " 项要求",
                )}
              </span>
            </h3>
            <div
              className="flex h-2.5 overflow-hidden rounded-sm"
              aria-hidden="true"
            >
              {breakdown.map(([label, count, bar]) => (
                <span key={label} className={bar} style={{ flex: count }} />
              ))}
            </div>
            <dl className="m-0 flex flex-wrap gap-x-5 gap-y-1 text-meta tabular-nums">
              {breakdown.map(([label, count, bar]) => (
                <div key={label} className="inline-flex items-center gap-1.5">
                  <dt className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <span
                      className={"size-2 rounded-sm " + bar}
                      aria-hidden="true"
                    />
                    {label}
                  </dt>
                  <dd className="m-0 font-semibold">{count}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
        <Results
          id="issues"
          tone="check"
          label={t("Course issues", "需核对的选课")}
          count={issues.length}
          hint={t(
            "Check the term, campus or course number.",
            "检查学期、校区或完整课号。",
          )}
        >
          {issues.map((row, i) => (
            <Selection key={i} row={row} locale={locale} review={review} />
          ))}
        </Results>
        {(
          [
            {
              id: "requirements",
              tone: "check",
              rows: problems,
              label: t("Requirements to check", "待核对的课程要求"),
              hint: t(
                "Try another term or a course in the same group.",
                "可尝试换学期，或从同组另选课程。",
              ),
            },
            {
              id: "forecast",
              tone: "forecast",
              rows: projected,
              label: t("Requirements using forecasts", "依赖预测的课程要求"),
              hint: t(
                "Check again when the new schedule is published.",
                "参考往年同季开课，新课表公布后再确认。",
              ),
            },
            {
              id: "published",
              tone: "published",
              rows: published,
              label: t(
                "Requirements with published options",
                "已有开课依据的课程要求",
              ),
              hint: t(
                "Check prerequisites, admission and seats.",
                "目录已有匹配，仍需核对先修、录取和余位。",
              ),
            },
          ] as const
        ).map(({ rows, ...group }) => (
          <Results key={group.id} {...group} count={rows.length}>
            {rows.map((row) => (
              <Requirement
                key={row.path}
                row={row}
                review={review}
                locale={locale}
              />
            ))}
          </Results>
        ))}
        <Results
          id="courses"
          tone="selected"
          label={t(
            "Other selected and suggested courses",
            "其他已选和建议课程",
          )}
          count={others.length}
          hint={t(
            "See where each course is offered and the source term.",
            "查看每门课的上课校区与开课依据。",
          )}
        >
          {others.map((row, i) => (
            <Selection key={i} row={row} locale={locale} review={review} />
          ))}
        </Results>
        <details className="border-t border-border text-meta text-muted-foreground">
          <summary className={disclosure}>
            {t("Catalog coverage", "目录覆盖范围")}
            {input.catalog.publishedAt &&
              t(" · updated ", " · 更新于 ") +
                input.catalog.publishedAt.slice(0, 10)}
          </summary>
          <p className="m-0 mb-1">
            {t("Published terms · ", "已公布学期 · ")}
            {input.catalog.terms.map(term).join(", ")}
          </p>
          <p className="m-0 max-w-prose leading-relaxed">
            {t(
              "The campus comparison shows one possible combination per requirement. It may differ from the schedule, including individual cross-campus courses. Check prerequisites, admission and seats. Later terms may add options.",
              "每项要求按常规校区路线展示一种组合，与排课建议可能不同，尤其是单独跨校修读的课程。请另行核对先修、专业录取和余位。以后学期仍可能新增课程。",
            )}
          </p>
        </details>
      </div>
    </WorkspacePanel>
  );
}
