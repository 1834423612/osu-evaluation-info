"use client";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { localizedTermCode, text, type Locale } from "@/lib/i18n";
import type { StudyInput, StudyPlan } from "@/lib/planning/reference-solver";
import type { StudyPortfolio } from "@/lib/planning/study-portfolio";
import { scenarioId } from "@/lib/planning/study-session";
import type { WorkEvidence, WorkRequest } from "@/lib/planning/study-workdays";
import {
  checkStudySections,
  type StudySectionCheck,
} from "@/lib/planning/study-section-bridge";
import { studySectionServices } from "./study-section-services";

type Props = {
  input: StudyInput;
  preview: StudyPlan;
  locale: Locale;
  active: boolean;
  portfolio?: StudyPortfolio;
  value?: StudySectionCheck;
  onBusy?: (busy: boolean) => void;
  onChange: (value?: StudySectionCheck) => void;
  select: (scenarioId: string) => void;
};
const weekdays = [0, 1, 2, 3, 4];
const dayNames = (locale: Locale) =>
  locale === "zh"
    ? ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
    : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const summaryClass =
  "text-link min-h-11 cursor-pointer py-3 text-control font-medium focus-visible:outline-2 focus-visible:outline-ring";
const controlClass =
  "min-h-11 w-full min-w-0 max-w-full rounded-md border border-border bg-background px-2 text-control text-foreground focus-visible:outline-2 focus-visible:outline-ring";

function WeeklySummary({
  work: w,
  locale,
  kind,
}: {
  work: WorkEvidence;
  locale: Locale;
  kind: WorkRequest["kind"];
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const days = dayNames(locale);
  const list = (ns: number[]) =>
    ns.map((n) => days[n]).join(t(", ", "、")) || t("None", "无");
  const unknown = t("Unknown", "待核实");
  const freeLabel =
    kind === "onsite"
      ? t("No campus visit", "无需到校")
      : t("No live classes", "无同步课");
  const fixed = w.minimumFreeDays === null ? unknown : list(w.freeDays);
  const stats = [
    [t("Most days on campus in one week", "单周最多到校"), w.peakCampusDays],
    [t("Fewest free days in a week", "每周至少空出"), w.minimumFreeDays],
    [t("Same days free each week", "每周共同空闲日"), fixed],
  ] as const;
  const conflicts: Record<WorkEvidence["conflicts"][number], string> = {
    fixed_days: t("A required day is occupied.", "指定工作日有课。"),
    min_free: t(
      "At least one week has too few free days.",
      "至少一周空闲日不足。",
    ),
    common_days: t(
      "Different weeks have different days free.",
      "各周共同空出的天数不足。",
    ),
    overlap: t("Meeting times overlap.", "上课时间冲突。"),
    travel: t("Not enough travel time.", "通勤间隔不足。"),
    heavy_limit: t(
      "Too many demanding courses overlap.",
      "同期高负荷课程超出上限。",
    ),
  };
  const events = {
    exam: t("Exam", "考试"),
    single: t("One-time meeting", "单次上课"),
    session2: t("Session 2", "后半学期"),
  };
  const travel = {
    campus: t("Between campuses", "跨校"),
    building: t("Between buildings", "跨楼"),
    unknown: t("Location unverified", "地点待核实"),
  };
  return (
    <>
      <div className="grid gap-1">
        <p className="m-0 flex flex-wrap gap-2 text-control">
          <strong>{freeLabel}</strong>
          <span>
            {w.regularStatus === "meets"
              ? t("Regular weeks meet your preference.", "常规周符合偏好。")
              : w.regularStatus === "conflict"
                ? t(
                    "Regular weeks conflict with your preference.",
                    "常规周有冲突。",
                  )
                : t(
                    "Some meeting details are missing.",
                    "常规周上课信息不全。",
                  )}
          </span>
        </p>
        {!w.exceptionsComplete && (
          <p className="m-0 text-control text-warning">
            {t(
              "Confirm exams and one-off meetings before committing to work.",
              "安排工作前，还须核对考试及单次上课。",
            )}
          </p>
        )}
        {w.conflicts.map((c) => (
          <p className="m-0 text-control text-warning" key={c}>
            {conflicts[c]}
          </p>
        ))}
        {!!w.unknown.length && (
          <p className="m-0 text-control text-warning">
            {t("Check times or travel for ", "请核对时间或路程 ")}
            {w.unknown.join(" · ")}
          </p>
        )}
      </div>
      <dl
        data-work-stats=""
        className="m-0 grid gap-3 border-y border-border px-7 py-3 @min-[540px]/work:grid-cols-3 @min-[540px]/work:px-0"
      >
        {stats.map(([name, value]) => (
          <div
            key={name}
            className="flex items-center justify-between gap-2 @min-[540px]/work:block"
          >
            <dt className="text-meta text-muted-foreground">{name}</dt>
            <dd className="m-0 text-control font-semibold tabular-nums">
              {value === null
                ? unknown
                : typeof value === "number"
                  ? value + t(value === 1 ? " day" : " days", " 天")
                  : value}
            </dd>
          </div>
        ))}
      </dl>
      {(w.exceptions.length > 0 || w.travelIssues.length > 0) && (
        <details>
          <summary className={summaryClass}>
            {t("Extra meetings", "特殊安排")} {w.exceptions.length} ·{" "}
            {t("Travel checks", "路程核对")} {w.travelIssues.length}
          </summary>
          <ul className="m-0 grid gap-1 p-0 text-meta">
            {w.exceptions.map((v, i) => (
              <li key={i}>
                {v.date} · {events[v.kind]} · {v.key}
              </li>
            ))}
            {w.travelIssues.map((v, i) => (
              <li
                key={i}
                className={
                  v.conflict || v.required === null ? "text-warning" : undefined
                }
              >
                {v.date} · {travel[v.kind]} · {v.from} → {v.to} · {v.available}
                {t(" min available", " 分钟间隔")} ·{" "}
                {v.required === null
                  ? t("Check travel time", "路程待核实")
                  : v.required + t(" min needed", " 分钟路程")}
              </li>
            ))}
          </ul>
        </details>
      )}
      <details data-work-weeks>
        <summary className={summaryClass}>
          {t("Weekly attendance", "逐周到校情况")} ·{" "}
          {w.attendanceDaysByWeek.length} {t("weeks", "周")}
        </summary>
        <p className="m-0 pb-2 text-meta text-muted-foreground">
          {t(
            "Live classes include in-person and scheduled online meetings. Unknown times stay unverified.",
            "同步课含线下与定时网课。缺失的时段仍需核对。",
          )}
        </p>
        <dl className="m-0 grid gap-1 divide-y divide-border text-control">
          {w.attendanceDaysByWeek.map((week) => (
            <div
              data-work-week={week.week}
              key={week.week}
              className="grid items-start gap-1 py-2 @min-[540px]/work:grid-cols-[8rem_1fr]"
            >
              <dt className="font-medium tabular-nums">{week.week}</dt>
              <dd className="m-0 grid gap-1 text-meta">
                <span>
                  {t("On campus", "到校")} · {list(week.onsite)}
                </span>
                <span>
                  {t("Live classes", "同步课")} · {list(week.sync)}
                </span>
                <span className="font-medium">
                  {freeLabel} ·{" "}
                  {w.minimumFreeDays === null ? unknown : list(week.free)}
                </span>
              </dd>
            </div>
          ))}
        </dl>
        <p className="m-0 text-meta">
          {t("Longest class stretch", "最长连续上课")} ·{" "}
          {w.longestContinuous === null
            ? unknown
            : w.longestContinuous + t(" min", " 分钟")}{" "}
          · {t("Peak demanding courses", "同期高负荷峰值")} ·{" "}
          {w.peakHeavy ?? unknown}
        </p>
      </details>
    </>
  );
}

function Results({
  value: v,
  locale,
  portfolio,
  select,
  active,
}: { value: StudySectionCheck } & Pick<
  Props,
  "locale" | "portfolio" | "select" | "active"
>) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const confirmed = v.status === "confirmed";
  const reasons: Record<
    StudySectionCheck["attempts"][number]["reason"],
    string
  > = {
    meeting: t("Some meeting times are unverified.", "部分上课时间未核实。"),
    missing: t(
      "Check for missing sections or required components.",
      "班次或必选组件资料不足。",
    ),
    lock: t("Review locked sections.", "请核对锁定的班次。"),
    conflict: t(
      "Times or required sections conflict.",
      "上课时间或关联班次冲突。",
    ),
    seat: t("Seats are unconfirmed. Check again.", "余位未确认，请重新核验。"),
    ok: t("Sections and seats checked.", "班次与余位已核对。"),
    work: t(
      "The weekly work preference is not met.",
      "当前组合未满足工作偏好。",
    ),
  };
  const labels = [
    ...new Set(
      v.attempts
        .filter((a) => a.status !== "confirmed")
        .map((a) => reasons[a.reason]),
    ),
  ];
  return (
    <div
      data-section-status={v.status}
      className="grid min-w-0 gap-2 text-control wrap-anywhere"
    >
      <div
        role="status"
        tabIndex={-1}
        className={
          confirmed
            ? "rounded-lg bg-success-soft p-3 text-success"
            : "rounded-lg bg-warning-soft p-3 text-warning"
        }
      >
        <p className="m-0 font-semibold">
          {localizedTermCode(v.term, locale)} ·{" "}
          {confirmed
            ? t("Found a section combination", "找到班次组合")
            : t("Keep as a course draft", "保留课程级草案")}
        </p>
        {!confirmed && (
          <p className="mt-1 mb-0">
            {labels.join(" ") ||
              t("Sections still need review.", "班次仍需核对。")}
          </p>
        )}
        {v.limited && (
          <p className="mt-1 mb-0">
            {t("Only some combinations were checked.", "只核验了部分组合。")}
          </p>
        )}
        {v.checkedAt && (
          <p className="mt-1 mb-0 text-meta">
            {t("Seat snapshot", "余位核验")} ·{" "}
            <time dateTime={v.checkedAt}>
              {v.checkedAt.slice(0, 16).replace("T", " ")} UTC
            </time>
          </p>
        )}
      </div>
      {v.work && (
        <WeeklySummary locale={locale} work={v.work} kind={v.request.kind} />
      )}
      {!!v.sections.length && (
        <details>
          <summary className={summaryClass}>
            {t("Sections and linked components", "班次与关联组件")} ·{" "}
            {v.sections.length}
          </summary>
          <ul className="m-0 grid list-none gap-1 p-0 text-control tabular-nums @min-[540px]/work:grid-cols-2">
            {v.sections.map((c) => (
              <li key={[c.code, c.campus, c.classNumber].join("/")}>
                {c.code} · {c.campus} · {c.component} {c.classNumber} ·{" "}
                {c.session}
              </li>
            ))}
          </ul>
        </details>
      )}
      {v.alternatives.map((alt) => {
        const i =
          portfolio?.options.findIndex(
            (p) => p.scenarioId === alt.scenarioId,
          ) ?? -1;
        if (i < 0 || alt.scenarioId === v.scenarioId) return null;
        return (
          <div
            key={alt.scenarioId}
            className="flex flex-wrap items-center justify-between gap-2"
          >
            <span>
              {t("Schedule ", "方案 ")}
              {String.fromCharCode(65 + i)} ·{" "}
              {alt.status === "confirmed"
                ? t("Combination found", "找到班次")
                : t("Review", "待核实")}{" "}
              · {t("Peak campus days", "单周到校最多")}{" "}
              {alt.work?.peakCampusDays ?? "—"}
            </span>
            <Button
              type="button"
              variant="outline"
              disabled={active}
              onClick={() => select(alt.scenarioId)}
            >
              {t("Preview and recheck", "切换后重新核验")}
            </Button>
          </div>
        );
      })}
      <p className="m-0 text-meta text-muted-foreground">
        {t(
          "For this published term only. Saving keeps a course draft, not a registration.",
          "仅供本学期参考。余位可能变动，保存范围仅限课程草案，不会代为注册。",
        )}
      </p>
    </div>
  );
}

const toggle = (a: number[], n: number) =>
  a.includes(n) ? a.filter((d) => d !== n) : [...a, n].sort((a, b) => a - b);
type Pattern = "any" | "same" | "fixed";

export function StudySections(props: Props) {
  const terms = props.preview.terms
    .filter((row) => props.input.catalog.terms.includes(row.term))
    .map((row) => row.term);
  if (!terms.length)
    return (
      <p className="m-0 text-meta text-muted-foreground">
        {text(
          props.locale,
          "Sections can be checked once the next catalog is published.",
          "学期目录发布后才能核验班次。",
        )}
      </p>
    );
  const id = scenarioId(props.preview);
  const value =
    props.value?.scenarioId === id && terms.includes(props.value.term)
      ? props.value
      : undefined;
  return (
    <Inspector
      key={props.preview.key + "-" + id}
      {...props}
      terms={terms}
      value={value}
    />
  );
}
function Inspector({
  terms,
  preview,
  input,
  locale,
  active,
  portfolio,
  value,
  onChange,
  select,
  onBusy,
}: Props & { terms: string[] }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const id = useId();
  const [open, setOpen] = useState(!!value);
  const [term, setTerm] = useState(value?.term ?? terms[0]);
  const policy = value?.request;
  const [kind, setKind] = useState<WorkRequest["kind"]>(
    policy?.kind ?? "onsite",
  );
  const [pattern, setPattern] = useState<Pattern>(
    policy?.fixed?.length ? "fixed" : policy?.sameDays ? "same" : "any",
  );
  const [minimum, setMinimum] = useState(policy?.minimum ?? 2);
  const [fixed, setFixed] = useState<number[]>(policy?.fixed ?? []);
  const [days, setDays] = useState<number[]>(policy?.days ?? weekdays);
  const [travel, setTravel] = useState(policy?.travelMinutes?.toString() ?? "");
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<"timeout" | "unavailable">();
  const task = useRef<AbortController | null>(null);
  const run = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const reveal = useRef<StudySectionCheck | undefined>(undefined);
  useLayoutEffect(() => {
    if (loading || active || !value || reveal.current !== value) return;
    reveal.current = undefined;
    const status =
      result.current?.querySelector<HTMLElement>('[role="status"]');
    status?.focus({ preventScroll: true });
    status?.scrollIntoView({ block: "center", behavior: "instant" });
  }, [loading, active, value]);
  const names = dayNames(locale);
  const invalid =
    (pattern === "fixed" ? !fixed.length : minimum > days.length) ||
    !days.length;
  const validMinutes =
    travel === "" || (Number.isFinite(Number(travel)) && Number(travel) >= 0);
  const disabled = active || loading;
  useLayoutEffect(
    () => () => {
      task.current?.abort();
    },
    [],
  );
  useLayoutEffect(() => {
    if (active) task.current?.abort();
  }, [active]);
  function clear() {
    setFailure(undefined);
    if (value) onChange();
  }
  async function check() {
    if (task.current || disabled || invalid || !validMinutes) return;
    const request: WorkRequest = {
      kind,
      days,
      minimum: pattern === "fixed" ? fixed.length : minimum,
      ...(pattern === "fixed" && { fixed }),
      ...(pattern === "same" && { sameDays: true }),
      ...(travel !== "" && { travelMinutes: Number(travel) }),
    };
    const controller = new AbortController();
    task.current = controller;
    reveal.current = undefined;
    clear();
    setLoading(true);
    onBusy?.(true);
    requestAnimationFrame(() => {
      if (task.current === controller)
        cancel.current?.focus({ preventScroll: true });
    });
    const timeout = setTimeout(() => {
      if (task.current === controller) {
        setFailure("timeout");
        controller.abort();
      }
    }, 45_000);
    function finish() {
      clearTimeout(timeout);
      if (task.current !== controller) return;
      task.current = null;
      setLoading(false);
      onBusy?.(false);
      if (!reveal.current && document.activeElement === cancel.current)
        requestAnimationFrame(() =>
          run.current?.focus({ preventScroll: true }),
        );
    }
    controller.signal.addEventListener("abort", finish, { once: true });
    try {
      const next = await checkStudySections(
        input,
        preview,
        term,
        request,
        studySectionServices(controller.signal),
        portfolio,
      );
      if (!controller.signal.aborted) {
        // Follow a check launched from here without pulling focus back if
        // the student has moved to another control in the meantime.
        if (
          [cancel.current, run.current, document.body].some(
            (node) => node === document.activeElement,
          )
        )
          reveal.current = next;
        onChange(next);
      }
    } catch {
      if (!controller.signal.aborted) setFailure("unavailable");
    } finally {
      controller.signal.removeEventListener("abort", finish);
      finish();
    }
  }
  function option(
    label: string,
    item: WorkRequest["kind"] | Pattern,
    group: "pattern" | "kind",
  ) {
    const type = group === "kind",
      selected = type ? kind === item : pattern === item;
    return (
      <label
        key={item}
        className={
          "flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-control " +
          (selected
            ? "border-primary bg-primary/5 font-medium"
            : "border-border")
        }
      >
        <input
          type="radio"
          name={id + group}
          data-work-kind={type ? item : undefined}
          data-work-pattern={type ? undefined : item}
          checked={selected}
          className="size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-ring"
          onChange={() => {
            clear();
            if (type) setKind(item as WorkRequest["kind"]);
            else setPattern(item as Pattern);
          }}
        />
        {label}
      </label>
    );
  }
  function picks(chooseFixed: boolean) {
    const values = chooseFixed ? fixed : days;
    return (
      <fieldset className="grid min-w-0 grid-cols-5 gap-1">
        <legend className="mb-2 text-control font-medium">
          {chooseFixed
            ? t("Keep these days free", "指定空闲日")
            : t("Count only these weekdays", "计入的工作日")}
        </legend>
        {weekdays.map((d) => (
          <label
            key={d}
            className={
              "flex min-h-11 cursor-pointer flex-wrap items-center justify-center gap-1 rounded-md border border-border p-1 text-meta " +
              (values.includes(d) ? "bg-primary/5 font-medium" : "")
            }
          >
            <input
              type="checkbox"
              data-work-day={chooseFixed ? d : undefined}
              data-work-count={chooseFixed ? undefined : d}
              checked={values.includes(d)}
              disabled={
                chooseFixed
                  ? !days.includes(d)
                  : days.length === 1 && days[0] === d
              }
              className="size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-ring"
              onChange={() => {
                clear();
                if (chooseFixed) setFixed(toggle(fixed, d));
                else {
                  const next = toggle(days, d);
                  setDays(next);
                  setFixed(fixed.filter((n) => next.includes(n)));
                  setMinimum(Math.min(minimum, next.length));
                }
              }}
            />
            {names[d]}
          </label>
        ))}
      </fieldset>
    );
  }
  return (
    <section
      data-study-sections=""
      data-telemetry-private=""
      className="@container/sections min-w-0 border-y border-border py-1"
    >
      <button
        type="button"
        data-section-open=""
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={active}
        className="flex min-h-12 w-full cursor-pointer items-center gap-2 rounded px-1 py-2 text-start text-control font-semibold focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60"
        onClick={() => {
          if (open) {
            task.current?.abort();
            clear();
          }
          setOpen(!open);
        }}
      >
        <Iconify iconify="lucide:calendar-clock" size={18} />
        <span className="min-w-0 grow">
          {t("Sections & workdays", "班次与工作日")} ·{" "}
          {localizedTermCode(term, locale)}
        </span>
        <span className="text-link text-meta font-medium">
          {open ? t("Exit", "退出") : t("Check", "核验")}
        </span>
        <Iconify
          iconify={open ? "lucide:chevron-up" : "lucide:chevron-down"}
          size={16}
        />
      </button>
      {open && (
        <div
          id={id}
          className="grid min-w-0 items-start gap-4 pb-4 @min-[920px]/sections:grid-cols-2 @min-[920px]/sections:gap-6"
        >
          <div className="@container/work grid min-w-0 gap-3">
            <p className="m-0 max-w-prose text-control text-muted-foreground">
              {t(
                "Check published sections and seats. Workday choices stay on this device. Exit to keep a course-only draft.",
                "只核验已发布学期的班次和余位。工作日偏好只在本机使用。退出后保留课程级草案。",
              )}
            </p>
            <fieldset
              disabled={disabled}
              className="grid min-w-0 gap-3 disabled:opacity-70"
            >
              <label className="grid min-w-0 gap-1.5 text-control font-medium">
                {t("Published term", "已发布学期")}
                <select
                  value={term}
                  data-section-term=""
                  onChange={(e) => {
                    clear();
                    setTerm(e.target.value);
                  }}
                  className={controlClass}
                >
                  {terms.map((code) => (
                    <option value={code} key={code}>
                      {localizedTermCode(code, locale)}
                    </option>
                  ))}
                </select>
              </label>
              <fieldset className="grid min-w-0 gap-2 @min-[440px]/work:grid-cols-2">
                <legend className="mb-2 text-control font-medium">
                  {t("A free day means", "空闲日的定义")}
                </legend>
                {option(t("No campus visit", "不去学校"), "onsite", "kind")}
                {option(
                  t(
                    "No in-person or live online classes",
                    "无线下课和同步网课",
                  ),
                  "sync",
                  "kind",
                )}
              </fieldset>
              <p className="m-0 text-meta text-muted-foreground">
                {kind === "onsite"
                  ? t(
                      "A live online class can still interrupt work.",
                      "免到校日仍可能有同步网课。",
                    )
                  : t(
                      "Online without times does not prove a free day.",
                      "未注明时间的网课不能算作全天空闲。",
                    )}
              </p>
              <fieldset className="grid min-w-0 gap-2 @min-[540px]/work:grid-cols-3">
                <legend className="mb-2 text-control font-medium">
                  {t("Which weekdays?", "如何安排工作日？")}
                </legend>
                {option(t("Any days each week", "每周任选"), "any", "pattern")}
                {option(
                  t("Same days every week", "每周固定，自动选"),
                  "same",
                  "pattern",
                )}
                {option(t("Choose days", "指定星期几"), "fixed", "pattern")}
              </fieldset>
              {pattern === "fixed" ? (
                picks(true)
              ) : (
                <label className="grid grid-cols-[1fr_6rem] items-center gap-2 text-control">
                  {t("Minimum free days per week", "每周至少空出")}
                  <select
                    className={controlClass}
                    value={minimum}
                    onChange={(e) => {
                      clear();
                      setMinimum(Number(e.target.value));
                    }}
                  >
                    {Array.from({ length: days.length + 1 }, (_, n) => (
                      <option value={n} key={n}>
                        {n}
                        {t(n === 1 ? " day" : " days", " 天")}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <details>
                <summary className={summaryClass}>
                  {t("Weekdays & travel", "工作日范围与通勤")} ·{" "}
                  {days.length === 5
                    ? t("Mon–Fri", "周一至周五")
                    : days.map((d) => names[d]).join(" ")}
                </summary>
                <div className="grid min-w-0 gap-2">
                  {picks(false)}
                  <label className="grid min-w-0 gap-1.5 text-control">
                    {t(
                      "Travel between campuses in minutes (optional)",
                      "跨校通勤分钟数（可选）",
                    )}
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      step="any"
                      className={controlClass}
                      value={travel}
                      onChange={(e) => {
                        clear();
                        setTravel(e.target.value);
                      }}
                      aria-invalid={!validMinutes}
                    />
                  </label>
                  {!validMinutes && (
                    <p role="alert" className="m-0 text-control text-warning">
                      {t("Enter zero or more minutes.", "分钟数不得小于零。")}
                    </p>
                  )}
                </div>
              </details>
            </fieldset>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                ref={run}
                data-section-run=""
                disabled={disabled || invalid || !validMinutes}
                onClick={() => void check()}
              >
                {loading
                  ? t("Checking…", "核验中…")
                  : value || failure
                    ? t("Check again", "重新核验")
                    : t("Check sections and seats", "核验班次和余位")}
              </Button>
              {loading && (
                <Button
                  type="button"
                  ref={cancel}
                  data-section-cancel=""
                  variant="outline"
                  onClick={() => task.current?.abort()}
                >
                  {t("Cancel", "取消")}
                </Button>
              )}
              {invalid && (
                <span className="text-meta text-warning">
                  {t("Choose at least one day.", "至少选择一天。")}
                </span>
              )}
            </div>
            {failure && (
              <p role="alert" className="m-0 text-control text-warning">
                {failure === "timeout"
                  ? t(
                      "The check timed out. Try again or exit to keep a course draft.",
                      "核验超时。请重试，或退出后保留课程级草案。",
                    )
                  : t(
                      "Could not verify sections. Check the catalog and try again.",
                      "暂时无法核验班次。请核对目录后重试。",
                    )}
              </p>
            )}
          </div>
          <div className="@container/work min-w-0" ref={result}>
            {value && !loading ? (
              <Results {...{ value, locale, portfolio, select, active }} />
            ) : (
              <div className="grid gap-1 border-l-2 border-border pl-3 text-meta text-muted-foreground">
                <strong className="text-control text-foreground">
                  {localizedTermCode(term, locale)} ·{" "}
                  {t("Suggested courses", "建议课程")}
                </strong>
                <span>
                  {preview.picks
                    .filter((p) => p.term === term)
                    .map((p) => p.code)
                    .join(" · ") || t("No new courses", "无新增建议")}
                </span>
                <span>
                  {t(
                    "Existing courses are checked too. A course draft does not reserve seats.",
                    "已有课程也会一起核验。课程草案不保留席位。",
                  )}
                </span>
                {loading && (
                  <span role="status">
                    {t(
                      "Checking meetings and current seats…",
                      "正在核验上课时间和余位…",
                    )}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
