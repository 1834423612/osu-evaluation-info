"use client";

import type { ReactNode } from "react";
import { SectionHeading } from "@/components/ui/page-header";
import { Stat, WorkspacePanel } from "@/components/ui/workspace-panel";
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
function Source({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex min-h-11 items-center text-meta font-medium text-[#265e70] underline decoration-current/40 underline-offset-4 hover:decoration-current"
    >
      {children}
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
  const proof = (item: CampusAvailability) =>
    item.evidence
      .map((r) =>
        [
          r.code,
          campus(r.campus),
          term(r.term),
          r.term !== r.observedTerm
            ? t("forecast from ", "预测依据 ") + term(r.observedTerm)
            : null,
        ]
          .filter(Boolean)
          .join(" · "),
      )
      .join(" + ");
  return { t, term, campus, phase, state, proof };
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

function ChangeGuidance({
  locale,
  review,
  input,
}: {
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
  return (
    <div className="space-y-1">
      {regional && (
        <>
          <h3 className="text-card-title font-semibold">
            {move.term
              ? t("Before moving to Columbus in ", "转到哥伦布前 · ") +
                term(move.term)
              : t("Planning a move to Columbus", "规划转至哥伦布")}
          </h3>
          <p>
            {t(
              "For Columbus courses, including online classes, OSU normally requires 30 credits earned after high school and a cumulative Ohio State GPA of at least 2.0. AP, other exam credits and College Credit Plus taken in high school are excluded.",
              "哥伦布校区课程（含网课）通常要求高中毕业后已取得 30 学分，且 Ohio State 累计 GPA 至少为 2.0。AP 等考试学分及高中期间的 College Credit Plus（CCP）学分不计入。",
            )}
          </p>
          <p className="tabular-nums">
            {t("Recorded since entry ", "入学后已获 ")}
            {move.earned}
            {t(" + projected ", " + 预计 ")}
            {move.projected}
            {" = "}
            {total} / 30
            {move.exam > 0 &&
              t(" · exam credits excluded ", " · 已排除考试学分 ")}
            {move.exam > 0 && move.exam}
            {move.transfer > 0 &&
              t(" · transfer credits to verify ", " · 转入学分待核 ")}
            {move.transfer > 0 && move.transfer}
          </p>
          {move.pendingHours > 0 && (
            <details className="my-2 rounded-md border border-amber-200 bg-amber-50 px-3 text-amber-950">
              <summary className="cursor-pointer py-2.5 text-control font-medium">
                {t("Verify course origin", "核对课程来源")} ·{" "}
                {move.pending.length}
                {t(" courses", " 门")} · +{move.pendingHours}
                {t(" possible credits", " 可能计入的学分")}
              </summary>
              <p className="m-0 pb-2 text-meta">
                {t(
                  "These courses match a published section, but the imported plan does not identify the credit source. If all count after completion, the total would be ",
                  "这些课程能匹配当期校区目录，但导入记录未标明学分来源。如果都在本校修完并获认可，预计总计 ",
                )}
                <strong>
                  {Number((total + move.pendingHours).toFixed(6))}
                </strong>
                {t(" credits.", " 学分。")}
              </p>
              <ul className="m-0 list-none divide-y divide-amber-200/60 p-0 pb-2 text-meta tabular-nums">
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
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="font-medium">
            {move.earned >= 30
              ? t(
                  "Records show at least 30 credits. Ask your advisor to confirm eligibility and the effective term.",
                  "记录显示已有至少 30 学分。请向顾问确认转校资格和生效学期。",
                )
              : move.applyTerm
                ? t("Discuss applying in ", "可与分校顾问商议申请的学期为 ") +
                  term(move.applyTerm) +
                  (move.earliestTerm
                    ? t(
                        ". First modeled term after reaching 30 credits is ",
                        "，预计达到 30 学分后的首个规划学期为 ",
                      ) + term(move.earliestTerm)
                    : "")
                : move.conditionalTerm
                  ? t(
                      "Confirm the courses above before relying on reaching 30 credits in ",
                      "需要先核对上方课程，才可能在 ",
                    ) +
                    term(move.conditionalTerm) +
                    t(".", " 达到 30 学分。")
                  : move.term
                    ? t(
                        "The plan shows fewer than 30 credits before the move. Verify prior credit or try a later term.",
                        "转校前可核算的学分不足 30。请核实既往学分，或尝试推迟转校。",
                      )
                    : t(
                        "The plan does not yet show 30 eligible credits. Check your record with your regional advisor.",
                        "计划中尚未找到可计入的 30 学分。请与分校顾问核对记录。",
                      )}
          </p>
          <p className="text-meta text-muted-foreground">
            {t(
              "This estimate uses dated coursework since entry. Confirm high school graduation, transfer credit and GPA with your advisor. Planned credits depend on completion.",
              "按入学后有学期记录的课程估算。请向顾问核对高中毕业时间、转入学分口径及 GPA。预计学分须修完才可计入。",
            )}
            {move.uncertain &&
              t(" Some records could not be counted.", " 部分记录无法计入。")}
            {!approved &&
              move.term &&
              t(
                " New Columbus courses will stay tentative.",
                " 新增的哥伦布课程将保留为条件草稿。",
              )}
            {approved
              ? t(
                  " You reported approval. Verify its effective term.",
                  " 你已标记获批，请核对生效学期。",
                )
              : t(
                  " Apply through your regional advisor during the term you expect to reach 30. Columbus courses may be removed if denied.",
                  " 可在预计修满 30 学分的学期向分校顾问申请。若未获批，已选哥伦布课程可能被移除。",
                )}
          </p>
        </>
      )}
      {review.crossCampus.map((row) => (
        <p key={row.term} className="text-meta">
          {term(row.term)} · {campus(row.home)} +{" "}
          {row.campuses.map(campus).join(" + ")}
          {row.forecast && t(" (includes forecasts)", "（含预测）")}
          {row.majorityAway && (
            <span className="font-semibold text-warning">
              {t(
                " · More than half the hours are at another campus. Check enrollment and fees.",
                " · 另一校区学分过半，请核对注册校区与费用。",
              )}
            </span>
          )}
        </p>
      ))}
      <p className="text-meta text-muted-foreground">
        {t(
          "Confirm cross-campus permission, section restrictions and travel. Fees generally follow the campus carrying the most credits. A planning preference does not grant approval.",
          "跨校修课请确认许可、班次限制和通勤安排。费用通常按主要修课校区计算。规划中的校区偏好不代表学校批准。",
        )}
      </p>
      {!!input.options.regional?.length && (
        <p className="text-meta leading-relaxed text-muted-foreground">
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
  );
}

function Evidence({
  item,
  locale,
}: {
  item: CampusAvailability;
  locale: Locale;
}) {
  const { state, proof } = labels(locale);
  return (
    <>
      <span
        className={concern(item) ? "font-medium text-warning" : "font-medium"}
      >
        {state[item.state]}
      </span>
      {item.evidence.length > 0 && (
        <span className="block text-meta text-muted-foreground">
          {proof(item)}
        </span>
      )}
    </>
  );
}

function Selection({ row, locale }: { row: CampusSelection; locale: Locale }) {
  const { term, campus, t } = labels(locale);
  const status = {
    planned: t("Your plan", "已计划"),
    registered: t("Marked registered", "标记已注册"),
    "in-progress": t("In progress", "在修"),
    suggested: t("Suggested", "建议课程"),
  };
  return (
    <li className="grid min-w-0 gap-1 py-2 sm:grid-cols-2 sm:gap-3">
      <div>
        <strong>{row.code}</strong> · {status[row.source]}
        <span className="block text-meta text-muted-foreground">
          {row.term && row.campus
            ? term(row.term) + " · " + campus(row.campus)
            : t("Choose a term and campus", "请选择学期与校区")}
        </span>
      </div>
      <div>
        <Evidence item={row} locale={locale} />
        {row.alternatives && (
          <p className="text-meta">
            {t("Confirm the full course number · ", "请确认完整课号 · ")}
            {row.alternatives.join(", ")}
          </p>
        )}
        {row.state === "conflict" && (
          <p className="text-meta">
            {t(
              "Check the saved term, home campus, authorized campuses and credit hours before moving this class.",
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
  const { t, phase, state, proof } = labels(locale),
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
    <li className="grid min-w-0 gap-1 py-2 sm:grid-cols-2 sm:gap-3">
      <div>
        <strong>{row.title}</strong>
        {choices && (
          <span className="block text-meta text-muted-foreground">
            {thresholds.join(" · ") || t("Choice group", "选课组")}
          </span>
        )}
        {row.progress.length > 0 && (
          <span className="block text-meta">
            {t("Recorded or in progress · ", "已修或在修 · ")}
            {row.progress.join(", ")}
          </span>
        )}
        {choices && (
          <details>
            <summary className="min-h-11 cursor-pointer py-2 text-meta text-primary">
              {t("Course options", "候选课程")} ({row.codes.length})
            </summary>
            <p className="text-meta text-muted-foreground">
              {row.codes.join(", ")}
            </p>
          </details>
        )}
        {!choices && row.codes[0] && row.codes[0] !== row.title && (
          <span className="block text-meta">{row.codes[0]}</span>
        )}
      </div>
      <div>
        <Evidence item={row.current} locale={locale} />
        {row.stay.state !== row.current.state && (
          <p className="text-meta">
            {t("Starting campus only · ", "仅留在起始校区 · ")}
            {state[row.stay.state]}
          </p>
        )}
        {review.phases.length > 1 && (
          <details>
            <summary className="min-h-11 cursor-pointer py-2 text-meta text-primary">
              {t("Compare campus periods", "按校区时段对比")}
            </summary>
            <ul className="space-y-2 text-meta">
              {row.phases.map((v, i) => (
                <li key={i}>
                  {phase(review.phases[i])} · {state[v.state]}
                  {v.evidence.length > 0 && (
                    <div className="text-muted-foreground">{proof(v)}</div>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </li>
  );
}

function Results({
  label,
  children,
  count,
}: {
  label: string;
  children: ReactNode;
  count: number;
}) {
  if (!count) return null;
  return (
    <details className="border-t border-border">
      <summary className="min-h-11 cursor-pointer py-2.5 font-semibold">
        {label} ({count})
      </summary>
      <ul
        tabIndex={0}
        aria-label={label}
        className="max-h-[55dvh] divide-y divide-border overflow-y-auto overscroll-contain pr-1 focus-visible:outline-2 focus-visible:outline-ring"
      >
        {children}
      </ul>
    </details>
  );
}

export function CampusReview({
  input,
  review,
  locale,
}: {
  input: StudyInput;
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
  const stayIssues = requirements.filter((row) => concern(row.stay));
  const issues = selected.filter(concern);
  const others = selected.filter((row) => !concern(row));
  return (
    <WorkspacePanel
      aria-label={t("Campus review", "校区可行性检查")}
      className="rounded-lg border border-border bg-card p-3 text-control wrap-anywhere @min-[600px]/ref:p-4"
    >
      <SectionHeading>{t("Campus review", "校区可行性检查")}</SectionHeading>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-meta text-muted-foreground">
        {phases.map((p) => (
          <span key={p.terms[0]}>{phase(p)}</span>
        ))}
      </div>
      <div
        className={
          "mb-3 grid min-w-0 gap-2 " +
          (routes.length > 1 ? "@min-[675px]/ref:grid-cols-2" : "")
        }
      >
        {routes.map(([code, route]) => {
          return (
            <div
              key={code}
              className={
                "grid min-w-0 content-start gap-1 rounded-md border-s-2 px-3 pt-3 pb-1 text-control leading-relaxed " +
                (route.state === "listed"
                  ? "border-[#459486] bg-[#edf7f2] text-[#17493f]"
                  : "border-[#ba8840] bg-[#fcf4e7] text-[#654312]")
              }
            >
              <h3 className="m-0 text-control font-semibold">
                {campus(code)} · {routeLabel(route.state, locale)}
              </h3>
              <p>{t(route.note, route.noteZh)}</p>
              <Source href={route.source}>
                {t(
                  "OSU degree information · checked ",
                  "OSU 学位说明 · 核对日期 ",
                )}
                {route.date}
              </Source>
            </div>
          );
        })}
      </div>
      {first !== last && stayIssues.length > 0 && (
        <p className="mb-2 font-medium">
          {t("Requirements to verify if you stay at ", "若仅留在")}
          {campus(first)}
          {t(" for every term · ", "修读，仍需核对的课程要求数为 ")}
          {stayIssues.length}
        </p>
      )}
      <dl className="mb-2 grid grid-cols-3 divide-x divide-border rounded-lg bg-muted/50 tabular-nums">
        <Stat
          label={t("Requirements to check", "要求待核")}
          value={problems.length}
        />
        <Stat label={t("Forecast only", "仅有预测")} value={projected.length} />
        <Stat label={t("Course issues", "选课待核")} value={issues.length} />
      </dl>
      <p className="mb-2 text-meta text-muted-foreground">
        {t("Published terms · ", "已公布学期 · ")}
        {input.catalog.terms.map(term).join(", ")}
        {input.catalog.publishedAt &&
          t(" · updated ", " · 更新于 ") +
            input.catalog.publishedAt.slice(0, 10)}
        {t(". ", "。")}
        {t(
          "Each requirement shows one possible combination. Check prerequisites, admission and seats separately. Missing listings can change in later terms.",
          "每项要求仅展示一种可能组合。先修条件、专业录取及余位须另行确认。当前目录未列出的课程以后仍可能开设。",
        )}
      </p>
      {problems.length + issues.length > 0 && (
        <p className="mb-2">
          {t(
            "Try another published term or an eligible alternative. Before using another campus, confirm permission and update your campus plan.",
            "可尝试其他已公布学期或同组可选课。若需跨校，请先确认许可，再调整校区计划。",
          )}
        </p>
      )}

      <Results label={t("Course issues", "需核对的选课")} count={issues.length}>
        {issues.map((row, i) => (
          <Selection key={i} row={row} locale={locale} />
        ))}
      </Results>
      {[problems, projected, published].map((rows, i) => (
        <Results
          key={i}
          label={
            [
              t("Requirements to check", "待核对的课程要求"),
              t("Requirements using forecasts", "依赖预测的课程要求"),
              t(
                "Requirements with published options",
                "已有开课依据的课程要求",
              ),
            ][i]
          }
          count={rows.length}
        >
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
        label={t("Other selected and suggested courses", "其他已选和建议课程")}
        count={others.length}
      >
        {others.map((row, i) => (
          <Selection key={i} row={row} locale={locale} />
        ))}
      </Results>
      <div className="border-t border-border pt-3">
        <ChangeGuidance input={input} locale={locale} review={review} />
      </div>
    </WorkspacePanel>
  );
}
