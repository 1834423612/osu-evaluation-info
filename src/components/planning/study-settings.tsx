"use client";
import { studyFeatures } from "@/lib/planning/study-features";
import { Checkbox } from "@/components/ui/checkbox";
import { browserStorage } from "@/lib/preferences/browser-storage";
import { studyStamp } from "@/lib/planning/study-session";
import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Popover } from "radix-ui";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { CampusSelect } from "@/components/ui/campus-select";
import { CampusIcon } from "@/components/ui/campus-label";
import { Iconify } from "@/components/ui/icons";
import {
  localizedCampus,
  localizedTermCode,
  text,
  type Locale,
} from "@/lib/i18n";
import {
  referenceCampuses,
  type Campus,
  type RefTree,
} from "@/lib/planning/reference-model";
import { academicRows } from "@/lib/planning/academic-evidence";
import { degreePolicy, universitySurvey } from "@/lib/planning/degree-policy";
import { studyTracks } from "@/lib/planning/degree-branches";
import { degreeTarget } from "@/lib/planning/degree-targets";
import {
  creditFields,
  invalidCreditFields,
  studyDates,
  updateDates,
  type CreditField,
  type StudyForm,
} from "@/lib/planning/study-settings";
import type { Plan } from "@/lib/planning/model";
import {
  transitionOrigin,
  explorationTerms,
  type ExplorationStart,
} from "@/lib/planning/program-stage";
import { explorationDirectory as exploration } from "@/lib/planning/exploration-fields";
import { FieldLinks, fieldLabel } from "./exploration-hub";
import { invalidPaceCodes, StudyPace, type PaceSettings } from "./study-pace";
import { StudyRouteWarning } from "./study-route-warning";
import { SeasonMark } from "./semester-visuals";
import { areas } from "./degree-checklist";

const control =
  "min-h-11 w-full min-w-0 justify-between border-muted-foreground/55 text-control font-normal text-foreground hover:border-[#165c59] data-[size=default]:min-h-11 max-sm:data-[size=default]:min-h-11";
const numberControl =
  "h-11 w-full min-w-0 rounded-md border border-muted-foreground/55 bg-card px-3 text-control text-foreground tabular-nums hover:border-[#165c59] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-invalid:border-destructive";
const referenceLink =
  "rounded-sm text-[#165c59] underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring";
const grid = "grid min-w-0 items-start gap-3 @min-[530px]/ref:grid-cols-2";
const note = "m-0 text-meta leading-relaxed text-muted-foreground";
const row =
  "flex min-h-11 min-w-0 cursor-pointer items-center gap-2 py-1.5 text-control leading-snug has-[:disabled]:cursor-default";
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid min-w-0 gap-1.5 text-meta font-medium text-foreground">
      {label}
      {children}
    </label>
  );
}
type Pair = [string, string];
function Choose({
  help,
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  help?: string;
  label: string;
  value: string;
  options: Pair[];
  disabled: boolean;
  onChange: (s: string) => void;
}) {
  return (
    <div className="grid min-w-0 gap-1.5 text-meta font-medium text-foreground">
      <span className="flex items-center gap-1">
        {label}
        {help && (
          <Popover.Root>
            <Popover.Trigger asChild>
              <button
                data-specialization-info=""
                type="button"
                aria-label={label + " ?"}
                className="-my-2 inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#165c59] hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring dark:text-foreground"
              >
                <Iconify iconify="lucide:info" size={16} />
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                aria-label={label}
                side="top"
                align="center"
                sideOffset={6}
                collisionPadding={16}
                className="z-[8600] w-[min(18rem,calc(100vw-2rem))] rounded-xl border border-border bg-card p-3 text-control leading-relaxed text-foreground shadow-lg"
              >
                {help}
                <Popover.Arrow className="fill-card" />
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        )}
      </span>
      <ChoiceSelect
        aria-label={label}
        className={control}
        optionIcon={(term) =>
          /^1\d{2}[248]$/.test(term) ? (
            <SeasonMark term={term} size={22} />
          ) : null
        }
        value={value}
        disabled={disabled}
        onValueChange={onChange}
      >
        {options.map(([code, title]) => (
          <option key={code} value={code}>
            {title}
          </option>
        ))}
      </ChoiceSelect>
    </div>
  );
}
function Check({
  label,
  value,
  onChange,
  filter,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  filter?: boolean;
}) {
  return (
    <label
      className={
        filter
          ? "flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-control leading-snug hover:border-[#165c59] has-[:disabled]:cursor-default has-[[data-state=checked]]:border-[#165c59]/35 has-[[data-state=checked]]:bg-[#e8f4f0] has-[[data-state=checked]]:text-[#165c59]"
          : row
      }
    >
      <Checkbox
        checked={value}
        onCheckedChange={onChange}
        className="hover:border-[#165c59] data-[state=checked]:border-[#165c59] data-[state=checked]:bg-[#165c59]"
      />
      {label}
    </label>
  );
}
function More({
  fold,
  title,
  summary,
  icon,
  error,
  children,
}: {
  fold: {
    open: boolean;
    onToggle: (e: React.SyntheticEvent<HTMLDetailsElement>) => void;
  };
  title: string;
  summary: string;
  icon: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <details
      {...fold}
      className="group/settings min-w-0 border-t border-border"
    >
      <summary className="grid min-h-14 cursor-pointer list-none grid-cols-[auto_1fr_auto] items-center gap-x-2.5 gap-y-0.5 rounded-md py-3 text-control font-semibold hover:text-[#165c59] focus-visible:outline-2 focus-visible:outline-ring @min-[540px]/ref:grid-cols-[auto_1fr_auto_auto] [&::-webkit-details-marker]:hidden">
        <Iconify iconify={icon} size={18} className="text-muted-foreground" />
        <span>{title}</span>
        <span
          className={
            "col-start-2 row-start-2 text-meta font-normal @min-[540px]/ref:col-start-3 @min-[540px]/ref:row-start-1 " +
            (error ? "text-destructive" : "text-muted-foreground")
          }
        >
          {error || summary}
        </span>
        <Iconify
          iconify="lucide:chevron-down"
          size={16}
          className="col-start-3 row-span-2 row-start-1 text-muted-foreground group-open/settings:rotate-180 @min-[540px]/ref:col-start-4 @min-[540px]/ref:row-span-1"
        />
      </summary>
      <div className="grid min-w-0 gap-3 pb-4">{children}</div>
    </details>
  );
}

/** Contiguous runs preserve one-off campus choices as well as transfer dates. */
function Itinerary({
  locale,
  value,
  periods,
}: {
  locale: Locale;
  value: StudyForm;
  periods: string[];
}) {
  if (!periods.length) return null;
  const runs: { campus: Campus; terms: string[] }[] = [];
  for (const term of periods) {
    const campus =
      value.campusChoices?.[term] ??
      (value.move && term >= value.move ? "COL" : value.campus);
    const last = runs.at(-1);
    if (last?.campus === campus) last.terms.push(term);
    else runs.push({ campus, terms: [term] });
  }
  const label = (term: string) => localizedTermCode(term, locale);
  return (
    <figure
      data-study-itinerary=""
      className="m-0 grid min-w-0 scroll-mt-44 items-center gap-x-5 gap-y-2 rounded-xl bg-[#114b49] px-4 py-3.5 text-[#fff7e1] @min-[800px]/ref:grid-cols-[minmax(9rem,auto)_1fr] @min-[800px]/ref:px-5"
    >
      <figcaption className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 @min-[800px]/ref:grid">
        <span className="text-card-title font-semibold">
          {text(locale, "Planned route", "排课路线")}
        </span>
        <span className="text-meta font-medium text-[#c5e9df] tabular-nums">
          {text(
            locale,
            periods.length + (periods.length === 1 ? " term" : " terms"),
            periods.length + " 个学期",
          )}
        </span>
      </figcaption>
      <ol className="m-0 grid min-w-0 list-none divide-y divide-white/20 border-t border-white/20 p-0 @min-[800px]/ref:border-s @min-[800px]/ref:border-t-0 @min-[800px]/ref:ps-5">
        {runs.map(({ campus, terms }) => (
          <li
            key={terms[0]}
            className="grid min-w-0 items-center gap-x-4 gap-y-2 py-2 last:pb-0 @min-[590px]/ref:grid-cols-[15rem_minmax(0,1fr)] @min-[800px]/ref:first:pt-0"
          >
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 @min-[590px]/ref:grid">
              <span className="inline-flex items-center gap-1.5 font-semibold [&_svg]:text-[#9ae6d3]">
                <CampusIcon value={campus} />
                {localizedCampus(campus, locale)}
              </span>
              <span className="text-meta text-[#c5e9df] tabular-nums">
                {label(terms[0])}
                {terms.length > 1 && " – " + label(terms.at(-1)!)}
              </span>
            </div>
            <ol
              key={terms.join("-")}
              className="@container/rail m-0 flex min-w-0 list-none items-center p-0"
            >
              {terms.map((term) => (
                <li
                  key={term}
                  data-route-term={term}
                  data-route-campus={campus}
                  title={label(term)}
                  className="relative grid min-w-0 flex-1 justify-items-center gap-1 text-meta tabular-nums before:absolute before:inset-x-0 before:top-3 before:h-px before:bg-[#87bcb3] first:before:start-1/2 last:before:end-1/2"
                >
                  <span
                    className={
                      terms.length > 8
                        ? "relative grid h-6 place-items-center @max-[308px]/rail:[&>span]:size-4!"
                        : "relative grid"
                    }
                  >
                    <SeasonMark term={term} size={24} />
                  </span>
                  <span className="sr-only">{label(term)}</span>
                  <span
                    aria-hidden="true"
                    className={
                      terms.length <= 4
                        ? "hidden @min-[208px]/rail:block"
                        : terms.length <= 8
                          ? "hidden @min-[416px]/rail:block"
                          : "hidden @min-[624px]/rail:block"
                    }
                  >
                    {locale === "zh"
                      ? term.slice(1, 3) +
                        "年" +
                        (term.endsWith("2")
                          ? "春"
                          : term.endsWith("4")
                            ? "夏"
                            : "秋")
                      : (term.endsWith("2")
                          ? "SP"
                          : term.endsWith("4")
                            ? "SU"
                            : "AU") +
                        " " +
                        term.slice(1, 3)}
                  </span>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
    </figure>
  );
}

function revealField(id: string) {
  const input = document.getElementById(id);
  if (!input) return;
  const container = input.closest("details");
  if (container) container.open = true;
  input.focus({ preventScroll: true });
  input.scrollIntoView({ block: "center" });
}

const linkedFields = [
  "entry",
  "start",
  "graduation",
  "move",
  "campusApproved",
  "regional",
  "regionalFrom",
  "admission",
  "specialization",
  "visitMode",
  "earned",
  "target",
  "civicExempt",
] as const;
type LinkedField = (typeof linkedFields)[number];

export function StudySettings({
  scope,
  collapsed,
  fieldsId,
  children,
  locale,
  tree,
  plan,
  value: v,
  onChange,
  pace,
  onPace,
  recorded,
  active,
  invalid,
}: {
  locale: Locale;
  tree: RefTree;
  plan: Plan;
  value: StudyForm;
  onChange: (form: StudyForm) => void;
  pace: PaceSettings;
  onPace: (s: PaceSettings) => void;
  recorded: number;
  active: boolean;
  invalid: boolean;
  scope: string;
  collapsed: boolean;
  fieldsId: string;
  children: ReactNode;
}) {
  const id = useId();
  const storageKey =
    "course-atlas:study-disclosure:v1:" +
    studyStamp([scope, tree.program.id, tree.version.id]);
  const [initialOpen] = useState(() => {
    try {
      const value = Number(browserStorage().getItem(storageKey));
      return Number.isInteger(value) && value >= 0 && value < 16 ? value : 0;
    } catch {
      return 0;
    }
  });
  const disclosure = useRef(initialOpen);
  function fold(mask: number) {
    return {
      open: !!(initialOpen & mask),
      onToggle(e: React.SyntheticEvent<HTMLDetailsElement>) {
        if (e.target !== e.currentTarget) return;
        const open = disclosure.current;
        const next = e.currentTarget.open ? open | mask : open & ~mask;
        if (open === next) return;
        disclosure.current = next;
        try {
          browserStorage().setItem(storageKey, String(next));
        } catch {
          /* Keep the controls usable without storage. */
        }
      },
    };
  }
  const [changes, setChanges] = useState<LinkedField[]>([]);
  const t = (en: string, zh: string) => text(locale, en, zh);
  const label = (s: string) => localizedTermCode(s, locale);
  const terms = (options: string[]): Pair[] =>
    options.map((term) => [term, label(term)]);
  const update = (patch: Partial<StudyForm>) => {
    setChanges((old) => old.filter((field) => !(field in patch)));
    onChange({ ...v, ...patch });
  };
  const dates = studyDates(v);
  const date = (patch: Parameters<typeof updateDates>[1]) => {
    const next = updateDates(v, patch);
    setChanges(
      linkedFields.filter((field) => {
        if (field in patch || v[field] === next[field]) return false;
        if (field === "regional") return v.regional.length > 0;
        if (field === "regionalFrom") return !!next.regionalFrom;
        return true;
      }),
    );
    onChange(next);
  };
  const adjustedLabels: Record<LinkedField, string> = {
    entry: t("Entry term", "入学学期") + " · " + label(v.entry),
    start: t("Planning starts", "开始排课") + " · " + label(v.start),
    graduation: t("Graduation", "预计毕业") + " · " + label(v.graduation),
    move: v.move
      ? t(
          "Your first planned term (" +
            label(v.move) +
            ") is at Columbus. Check the move date.",
          "从首个排课学期（" +
            label(v.move) +
            "）起按主校排课，请核对转校日期。",
        )
      : t(
          "Move date cleared. Staying at the selected campus.",
          "转校学期已清空，暂按所选校区排课。",
        ),
    campusApproved: v.move
      ? t("Confirm campus approval again.", "请重新确认转校许可。")
      : t("Campus approval selection cleared.", "已取消勾选转校许可。"),
    regional: t("Regional course choices cleared.", "跨校修课选择已清空。"),
    regionalFrom: v.regionalFrom
      ? t("Regional courses from ", "允许跨校修课的起始学期已改为 ") +
        label(v.regionalFrom)
      : "",
    admission: t("Admission date reset to unsure.", "录取学期已改为还不确定。"),
    specialization: t(
      "Check when the specialization takes effect.",
      "请重新核对专业方向生效时间。",
    ),
    visitMode: t(
      "Check your pre-move campus choices again.",
      "请重新核对转校前的跨校偏好。",
    ),
    earned: t(
      "Entered credits cleared. Your plan shows " + recorded + " earned.",
      "手填的已获学分已清空，方案中已有 " + recorded + " 学分。",
    ),
    target: t(
      "Custom graduation credit target cleared.",
      "自定毕业学分目标已清空。",
    ),
    civicExempt: t("Civic literacy exemption cleared.", "公民素养豁免已清除。"),
  };
  const { program } = tree;
  const origin = transitionOrigin(plan);
  const nursing = program.code === "NURSING-BS";
  const expCode =
    origin?.stage === "exploration" ? origin.code : v.exploration?.code;
  const finalExp =
    v.exploration &&
    explorationTerms(v.exploration.start, v.exploration.role).at(-1);
  const policy = degreePolicy(program, {
    entry: v.entry,
    graduation: v.graduation,
    education: v.education,
    admission: v.admission,
  });
  const tracks = useMemo(
    () => studyTracks(tree, v.honors, v.tracks),
    [tree, v.honors, v.tracks],
  );
  const goal = degreeTarget(
    program,
    v.entry,
    tree.version.label,
    tracks.map((x) => x.selected.title),
    v.admission,
  );
  const rows = useMemo(() => academicRows(plan), [plan]);
  const survey = useMemo(
    () => (policy.bachelor ? universitySurvey(plan) : null),
    [plan, policy.bachelor],
  );
  const checkEarth =
    policy.newGE &&
    rows.some(
      ({ course: c, semester: s }) =>
        c.subject === "EARTHSC" &&
        c.number === "1121" &&
        c.status === "completed" &&
        !c.term &&
        !s.term,
    );
  const visitMode = v.visitMode ?? "strict";
  const visitHelp = {
    strict: t(
      "The planner checks one course at a time from year two. Confirm enrollment with your advisor.",
      "从大二起，每学期按最多一门跨校课试排。注册资格仍需向顾问确认。",
    ),
    compare: t(
      "Compare selected courses together. Multiple visits need approval and stay in the preview.",
      "合并比较你选定的跨校课。同学期多门需要批准，只能预览。",
    ),
    no_col: t(
      "Excludes courses offered by Columbus, including online sections.",
      "排除主校开设的所有课程，包括网课。",
    ),
    no_travel: t(
      "Exclude travel to Columbus. Online sections still need permission. Check any missing locations.",
      "排除需要去主校上课的班次。网课仍需许可，地点不明须核实。",
    ),
  };
  const language = policy.newGE && policy.language;
  const creditErrors = invalidCreditFields(v, recorded).filter(
    (field) =>
      field === "limit" ||
      field === "preferredLimit" ||
      (field === "earned" ? program.career === "UGRD" : policy.bachelor),
  );
  const paceErrors = invalid ? invalidPaceCodes(pace) : [];
  const fields = [...creditErrors, ...paceErrors];
  const fieldLabels = {
    limit: t("Credits per term, max", "每学期学分上限"),
    preferredLimit: t("Preferred credits per term", "每学期希望不超过"),
    earned: t(
      "Total earned before planning starts",
      "开始排课前已获得的总学分",
    ),
    target: t("Graduation credit target", "毕业学分目标"),
    challenge: t("Challenging courses or subjects", "你觉得吃力的课程或学科"),
    interests: t("Subjects to explore", "感兴趣的学科"),
  };
  const checkField = t("Check your entries", "请检查输入");
  function creditField(field: CreditField, placeholder?: string) {
    const bounds = creditFields[field],
      error = creditErrors.includes(field);
    const max =
      field === "preferredLimit" && Number(v.limit) >= 1
        ? Math.min(Number(v.limit), bounds.max)
        : bounds.max;
    const range = bounds.min + "–" + max;
    const hint =
      bounds.step === "any"
        ? t(
            "Enter " + range + " credits or leave blank.",
            "请填写 " + range + " 学分，或留空。",
          )
        : t(
            "Enter " + range + " credits in steps of " + bounds.step + ".",
            "请填写 " + range + " 学分，可按 " + bounds.step + " 学分递增。",
          );
    return (
      <div className="grid min-w-0 gap-1">
        <Field label={fieldLabels[field]}>
          <input
            id={id + field}
            key={
              field === "earned"
                ? v.start
                : field === "target"
                  ? v.entry
                  : field
            }
            type="number"
            className={numberControl}
            {...bounds}
            max={max}
            placeholder={placeholder}
            value={v[field] ?? ""}
            onInput={(e) => {
              const incompleteCredits = (v.incompleteCredits ?? []).filter(
                (name) => name !== field,
              );
              if (e.currentTarget.validity.badInput)
                incompleteCredits.push(field);
              update({ [field]: e.currentTarget.value, incompleteCredits });
            }}
            aria-invalid={error}
            aria-describedby={error ? id + field + "-error" : undefined}
            onInvalid={(e) => revealField(e.currentTarget.id)}
          />
        </Field>
        {error && (
          <span
            id={id + field + "-error"}
            className="text-meta text-destructive"
          >
            {hint}
          </span>
        )}
      </div>
    );
  }
  const available = Number(v.limit) * dates.periods.length;
  const deficit =
    Number(v.target || goal.hours) -
    (v.earned === "" ? recorded : Number(v.earned)) -
    available;
  const short =
    !creditErrors.length &&
    policy.bachelor &&
    deficit > 0 &&
    !rows.some(({ course }) =>
      ["in-progress", "completed"].includes(course.status),
    ) &&
    Number(v.limit) >= 1;
  const adjusted = Object.values(pace.pace).filter(
    (key) => key !== "normal",
  ).length;
  const campusLabel =
    v.move === v.start
      ? t("Campus before the move", "转校前的校区")
      : t("Starting campus", "开始排课时的校区");
  const degreeName = policy.newGE
    ? t("New GE", "新版通识")
    : t("Previous GE", "旧版通识");
  const mandatory = policy.bachelor
    ? [
        t("Major", "专业"),
        degreeName,
        ...(policy.civic ? [t("Ohio civic literacy", "州公民素养")] : []),
        survey
          ? survey.code +
            " · " +
            (survey.confirmed
              ? t("Survey on record", "已找到入学课")
              : t("Check survey", "入学课待核"))
          : t("Survey", "入学课"),
      ].join(" · ")
    : t("Selected program only", "仅此项目");
  return (
    <>
      <Itinerary locale={locale} periods={dates.periods} value={v} />
      <div id={fieldsId} data-settings-fields="" hidden={collapsed}>
        <div className="grid min-w-0 gap-3 py-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h3 className="m-0 flex items-center gap-2 text-card-title font-semibold">
              <Iconify
                iconify="lucide:calendar-days"
                size={18}
                className="text-[#165c59]"
              />
              {t("Terms and credits", "学期与学分")}
            </h3>
            <span className="text-meta text-muted-foreground">
              {v.earned !== "" && !creditErrors.includes("earned")
                ? t("Starting credits for this preview", "本次手填起始学分") +
                  " · " +
                  Number(v.earned)
                : t("Already earned ", "已获得 ") +
                  recorded +
                  t(" credits on file", " 学分 · 来自当前方案")}
            </span>
          </div>
          <div className="grid min-w-0 gap-3 @min-[400px]/ref:grid-cols-2 @min-[840px]/ref:grid-cols-[1fr_1fr_1fr_minmax(10rem,0.74fr)]">
            <Choose
              label={t("First term at Ohio State", "入学学期")}
              value={v.entry}
              options={terms(dates.entry)}
              onChange={(entry) => date({ entry })}
              disabled={active}
            />
            <Choose
              label={t("Start planning in", "开始排课")}
              value={v.start}
              options={terms(dates.start)}
              onChange={(start) => date({ start })}
              disabled={active}
            />
            <Choose
              label={t("Target graduation", "预计毕业")}
              value={v.graduation}
              options={terms(dates.graduation)}
              onChange={(graduation) => date({ graduation })}
              disabled={active}
            />
            {creditField("limit")}
          </div>
          <details
            {...fold(1)}
            data-study-preference=""
            className="group/preference -my-1.5 min-w-0"
          >
            <summary className="inline-flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-2 rounded-md text-control font-medium hover:text-[#165c59] focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
              <Iconify
                iconify="lucide:chevron-right"
                size={16}
                className="text-muted-foreground group-open/preference:rotate-90"
              />
              {t("Workload preference", "学分偏好")}
              <span
                className={
                  creditErrors.includes("preferredLimit")
                    ? "text-meta text-destructive"
                    : "text-meta font-normal text-muted-foreground"
                }
              >
                {creditErrors.includes("preferredLimit")
                  ? checkField
                  : v.preferredLimit
                    ? t(
                        "Aim for up to " + v.preferredLimit + " credits",
                        "尽量不超过 " + v.preferredLimit + " 学分",
                      )
                    : t("Optional", "选填")}
              </span>
            </summary>
            <div className="grid items-end gap-2 pb-3 @min-[540px]/ref:grid-cols-[minmax(10rem,1fr)_2fr]">
              {creditField("preferredLimit", t("No preference", "不设偏好"))}
              <p className={note}>
                {t(
                  "The maximum applies from " +
                    label(v.start) +
                    ". The planner may go above your preference to fit a required course, up to that maximum.",
                  "从 " +
                    label(v.start) +
                    " 起执行学分上限。为了排入必修课，建议负荷可能超过偏好，但仍受上限约束。",
                )}
              </p>
            </div>
          </details>
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label={t("Planning options", "排课选项")}
          >
            <Check
              filter
              label={t("Include summers", "包含暑期")}
              value={v.summer}
              onChange={(summer) => date({ summer })}
            />
            <Check
              filter
              label={t("Estimate unpublished terms", "预估未发布学期")}
              value={v.forecast}
              onChange={(forecast) => update({ forecast })}
            />
            {v.forecast && studyFeatures.historyEvidence && (
              <Check
                filter
                label={t("Use same-season history", "参考历年同季记录")}
                value={v.offeringHistory ?? false}
                onChange={(offeringHistory) => update({ offeringHistory })}
              />
            )}
          </div>
          {v.forecast && v.offeringHistory && studyFeatures.historyEvidence && (
            <p className={note}>
              {t(
                "Use recurring offerings at this campus to estimate future terms. Published schedules take priority.",
                "根据本校区历年的开课规律推算未来学期，已公布的学期按正式课表安排。",
              )}{" "}
              <a
                href="/methodology#offering-history"
                target="_blank"
                rel="noreferrer"
                className={referenceLink}
              >
                {t("How records are used", "历史记录的使用方式")}
              </a>
            </p>
          )}
          {changes.length === 1 && changes[0] === "graduation" ? (
            <p role="status" className={note}>
              {t(
                "Target graduation updated to " + label(v.graduation) + ".",
                "预计毕业学期已调整为 " + label(v.graduation) + "。",
              )}
            </p>
          ) : (
            changes.length > 0 && (
              <div
                role="status"
                className="rounded-md bg-warning-soft p-3 text-control leading-relaxed text-warning"
              >
                <strong className="font-semibold">
                  {t("Review related changes", "请核对自动调整的设置")}
                </strong>
                <ul className="m-0 grid list-disc gap-x-8 ps-5 @min-[840px]/ref:grid-cols-2">
                  {changes.map((field) => (
                    <li key={field}>{adjustedLabels[field]}</li>
                  ))}
                </ul>
              </div>
            )
          )}
        </div>
        <div
          className={
            "grid min-w-0 border-t border-border " +
            (policy.bachelor ? "@min-[1060px]/ref:grid-cols-2" : "")
          }
        >
          <div className="grid min-w-0 content-start gap-3 py-4 @min-[1060px]/ref:pe-5">
            <h3 className="m-0 flex items-center gap-2 text-card-title font-semibold">
              <Iconify
                iconify="lucide:map-pin"
                size={18}
                className="text-[#165c59]"
              />
              {t("Campus choices", "校区安排")}
            </h3>
            <div className={grid}>
              <Field label={campusLabel}>
                <CampusSelect
                  className={control}
                  locale={locale}
                  aria-label={campusLabel}
                  value={v.campus}
                  disabled={active}
                  onValueChange={(c) => date({ campus: c as Campus })}
                />
              </Field>
              {v.campus !== "COL" ? (
                <Choose
                  label={t("Move to Columbus", "从何时转到主校")}
                  value={v.move}
                  onChange={(move) => date({ move })}
                  options={[
                    ["", t("Stay here through graduation", "一直留在该校区")],
                    ...terms(dates.periods),
                  ]}
                  disabled={active}
                />
              ) : (
                <p className={note + " self-end pb-1"}>
                  {t(
                    "Columbus is your main campus. Add other campuses below for individual courses.",
                    "默认在主校上课。可在下方勾选分校，只到分校修个别课程。",
                  )}
                </p>
              )}
            </div>
            <StudyRouteWarning
              plan={plan}
              route={v}
              locale={locale}
              edit={(next) => {
                setChanges(
                  linkedFields.filter(
                    (field) =>
                      field !== "move" &&
                      v[field] !== next[field] &&
                      (field !== "regional" || v.regional.length > 0),
                  ),
                );
                onChange(next);
              }}
            />
            {v.campus !== "COL" && !v.move && !dates.col.length && (
              <p className={note}>
                {t(
                  "We’ll check each requirement here through graduation. Columbus is for comparison only.",
                  "将逐项核对该校区从现在到毕业的课程。主校只用于对照，不会自动跨校排课。",
                )}
              </p>
            )}
            {v.move === v.start && !changes.includes("move") && (
              <p className={note}>
                {t(
                  "Your first planned term is already at Columbus. Confirm the move with your advisor.",
                  "从排课的第一个学期起就在主校上课，请和顾问确认转校安排。",
                )}
              </p>
            )}
            {!!v.move &&
              !Object.entries(v.campusChoices ?? {}).some(
                ([term, location]) =>
                  location !== (term >= v.move ? "COL" : v.campus),
              ) && (
                <Check
                  label={t(
                    "My campus change has been approved",
                    "我已获准转到主校",
                  )}
                  value={v.campusApproved}
                  onChange={(campusApproved) => update({ campusApproved })}
                />
              )}
            {program.career === "UGRD" &&
              v.campus !== "COL" &&
              v.move > v.start && (
                <div className="grid min-w-0 gap-1.5">
                  <Choose
                    label={t(
                      "Columbus courses before the move",
                      "转校前的主校课程",
                    )}
                    value={visitMode}
                    options={(
                      [
                        ["strict", t("One course at most", "每学期最多一门")],
                        [
                          "compare",
                          t(
                            "Compare courses needing approval",
                            "比较需批准的跨校安排",
                          ),
                        ],
                        [
                          "no_col",
                          t("No Columbus courses", "不选主校开设的课"),
                        ],
                        [
                          "no_travel",
                          t("No travel to Columbus", "不到主校现场上课"),
                        ],
                      ] as Pair[]
                    ).filter(
                      ([key]) =>
                        key !== "compare" ||
                        studyFeatures.visitScenarios ||
                        visitMode === "compare",
                    )}
                    disabled={active}
                    onChange={(value) =>
                      update({ visitMode: value as StudyForm["visitMode"] })
                    }
                  />
                  <p data-visit-mode={visitMode} role="status" className={note}>
                    {visitHelp[visitMode]}
                  </p>
                </div>
              )}
            {dates.col.length > 0 && (
              <details
                {...fold(2)}
                className="rounded-md bg-muted px-3 text-control"
              >
                <summary className="min-h-11 cursor-pointer rounded-sm py-2.5 font-medium focus-visible:outline-2 focus-visible:outline-ring">
                  {t(
                    "Also consider individual regional courses",
                    "允许在分校修个别课程",
                  )}
                  {v.regional.length > 0
                    ? " · " +
                      v.regional
                        .map((c) => localizedCampus(c, locale))
                        .join(" / ")
                    : ""}
                </summary>
                <div className="flex flex-wrap gap-x-5">
                  {referenceCampuses
                    .filter((c) => c !== "COL")
                    .map((c) => (
                      <Check
                        key={c}
                        label={localizedCampus(c, locale)}
                        value={v.regional.includes(c)}
                        onChange={(allow) => {
                          const regional = allow
                            ? [...v.regional, c]
                            : v.regional.filter((other) => other !== c);
                          update({
                            regional,
                            regionalFrom: regional.length
                              ? v.regionalFrom || dates.col[0]
                              : "",
                          });
                        }}
                      />
                    ))}
                </div>
                {!!v.regional.length && (
                  <div className="mb-3 max-w-sm">
                    <Choose
                      disabled={active}
                      label={t(
                        "Allow regional courses from",
                        "从此学期起允许跨校修课",
                      )}
                      value={v.regionalFrom || dates.col[0]}
                      options={terms(dates.col)}
                      onChange={(regionalFrom) => update({ regionalFrom })}
                    />
                  </div>
                )}
                <p className={note + " pb-3"}>
                  {t(
                    "Columbus takes priority after the move. Check permission, travel and class times for any secondary campus.",
                    "在主校就读时优先使用主校课程。跨校修课还需确认许可、通勤和上课时间。",
                  )}
                </p>
              </details>
            )}
          </div>

          {policy.bachelor && (
            <div className="grid min-w-0 content-start gap-3 border-t border-border py-4 @min-[1060px]/ref:border-s @min-[1060px]/ref:border-t-0 @min-[1060px]/ref:ps-5">
              <h3 className="m-0 flex items-center gap-2 text-card-title font-semibold">
                <Iconify
                  iconify="lucide:graduation-cap"
                  size={19}
                  className="text-[#165c59]"
                />
                {t("Program and admission", "专业与录取")}
              </h3>
              {(expCode || v.exploration) && (
                <div className="grid min-w-0 gap-2 rounded-xl bg-[#f1eefb] p-3 text-[#494172]">
                  <strong className="flex flex-wrap items-center gap-1.5 text-control">
                    <Iconify iconify="lucide:compass" size={17} />
                    {expCode} → {program.code}
                  </strong>
                  <FieldLinks code={program.code} locale={locale} />
                  <div className={grid}>
                    {!origin && v.exploration && (
                      <Choose
                        label={t(
                          "EXP area for this scenario",
                          "本次试排的探索方向",
                        )}
                        disabled={active}
                        value={v.exploration.code}
                        options={exploration.tracks.map(
                          (x) =>
                            [
                              x.code,
                              fieldLabel(x.code, locale) + " · " + x.code,
                            ] as Pair,
                        )}
                        onChange={(code) =>
                          update({ exploration: { ...v.exploration!, code } })
                        }
                      />
                    )}
                    <Choose
                      label={t("Entered EXP as", "进入 EXP 时的身份")}
                      disabled={active}
                      value={v.exploration?.role ?? ""}
                      options={[
                        ["", t("Show all timelines", "对比全部期限")],
                        ["firstYear", t("First-year student", "普通新生")],
                        [
                          "honorsOrAthlete",
                          t("First-year honors or athlete", "荣誉或校队新生"),
                        ],
                        [
                          "change",
                          t(
                            "Campus, college or major change",
                            "转校区、转学或转专业进入",
                          ),
                        ],
                      ]}
                      onChange={(role) =>
                        update({
                          exploration: role
                            ? {
                                code: expCode ?? "EXPLORING",
                                start: v.exploration?.start ?? v.entry,
                                role: role as ExplorationStart,
                              }
                            : undefined,
                        })
                      }
                    />
                    {v.exploration && (
                      <Choose
                        label={t("First EXP term", "开始探索的学期")}
                        disabled={active}
                        value={v.exploration.start}
                        options={terms(
                          dates.entry.filter(
                            (date) => date >= v.entry && date <= v.graduation,
                          ),
                        )}
                        onChange={(start) =>
                          update({ exploration: { ...v.exploration!, start } })
                        }
                      />
                    )}
                  </div>
                  <span className="text-meta" role="status">
                    {finalExp
                      ? t("Last EXP term · ", "探索最后一学期 · ") +
                        label(finalExp)
                      : t(
                          "Count from entry to EXP. Summers do not count.",
                          "从进入 EXP 时算起，暑期不计。",
                        )}
                  </span>
                </div>
              )}
              {!origin && !v.exploration && (
                <button
                  type="button"
                  className="inline-flex min-h-10 w-fit cursor-pointer items-center gap-1 text-control text-[#494172] underline underline-offset-4"
                  disabled={active}
                  onClick={() =>
                    update({
                      exploration: {
                        code: exploration.tracks[0].code,
                        role: "firstYear",
                        start: v.entry,
                      },
                    })
                  }
                >
                  <Iconify iconify="lucide:compass" size={16} />
                  {t(
                    "Plan from University Exploration",
                    "从 EXP 探索阶段开始规划",
                  )}
                </button>
              )}
              <div className={grid}>
                <Choose
                  label={t("Application path", "申请身份")}
                  value={v.entryPath ?? "unknown"}
                  options={[
                    [
                      "unknown",
                      t("Compare both paths", "还不确定，对比两种身份"),
                    ],
                    ["current_osu", t("Current OSU student", "OSU 在校生")],
                    [
                      "external_transfer",
                      t("Transferring from another school", "从其他学校转入"),
                    ],
                  ]}
                  disabled={active}
                  onChange={(value) =>
                    update({ entryPath: value as StudyForm["entryPath"] })
                  }
                />
                {!nursing && (
                  <Choose
                    label={t("College admission", "学院录取时间")}
                    value={v.admission}
                    options={[
                      ["pending", t("Not sure yet", "还不确定")],
                      ["admitted", t("Already admitted", "已经录取")],
                      ...terms(dates.periods),
                    ]}
                    disabled={active}
                    onChange={(admission) => update({ admission })}
                  />
                )}
                <Choose
                  label={
                    nursing
                      ? t("Target BSN intake", "目标 BSN 录取学期")
                      : t("Specialization takes effect", "专业方向生效时间")
                  }
                  help={
                    nursing
                      ? t(
                          "Plan prerequisites first. An autumn target is a scenario only. Only an official Nursing record establishes admission.",
                          "先排申请先修课。目标秋季仅用于试算，正式护理录取以学籍记录为准。",
                        )
                      : t(
                          "Choose the first term your program officially recognizes your specialization for restricted courses, or leave it unconfirmed if you don't know yet.",
                          "这是学院从哪个学期开始正式承认你的专业方向，决定何时能选仅向该方向开放的课。",
                        )
                  }
                  value={
                    nursing && !v.specialization?.endsWith("8")
                      ? "pending"
                      : (v.specialization ?? "pending")
                  }
                  options={[
                    ["pending", t("Not yet confirmed", "尚未确认")],
                    ...(!nursing
                      ? [
                          [
                            "admitted",
                            t("Already effective", "已经生效"),
                          ] as Pair,
                        ]
                      : []),
                    ...terms(
                      dates.periods.filter(
                        (term) => !nursing || term.endsWith("8"),
                      ),
                    ),
                  ]}
                  disabled={active}
                  onChange={(specialization) => update({ specialization })}
                />
                {tracks.map((tr, i) => (
                  <Choose
                    key={tr.path}
                    disabled={active}
                    label={tr.label}
                    value={tr.selected.path}
                    options={tr.choices.map((c) => [c.path, c.title])}
                    onChange={(path) =>
                      update({
                        tracks: {
                          ...Object.fromEntries(
                            tracks
                              .slice(0, i)
                              .map((a) => [a.path, a.selected.path]),
                          ),
                          [tr.path]: path,
                        },
                      })
                    }
                  />
                ))}
                {language && (
                  <Choose
                    label={t("World language", "外语选择")}
                    value={v.language}
                    disabled={active}
                    options={[
                      [
                        "",
                        t(
                          "Use existing work or review later",
                          "沿用已修课程或稍后确认",
                        ),
                      ],
                      [
                        "proficiency",
                        t("Check placement or exemption", "需核对分级或免修"),
                      ],
                      ...[
                        "SPANISH",
                        "FRENCH",
                        "GERMAN",
                        "CHINESE",
                        "JAPANSE",
                        "ITALIAN",
                        "KOREAN",
                        "ARABIC",
                        "RUSSIAN",
                        "ASL",
                      ].map((c) => [c, c] as Pair),
                    ]}
                    onChange={(language) => update({ language })}
                  />
                )}
                {policy.newGE && (
                  <Choose
                    label={t("Second GE theme", "自选通识主题")}
                    value={v.theme}
                    disabled={active}
                    options={[
                      [
                        "",
                        t(
                          "Continue existing theme or find a fit",
                          "优先接续已选主题",
                        ),
                      ],
                      ...["T2", "T3", "T4", "T5", "T6", "T7", "T8"].map(
                        (key) => [key, t(...areas[key])] as Pair,
                      ),
                    ]}
                    onChange={(theme) => update({ theme })}
                  />
                )}
              </div>
              {tracks.length > 0 && (
                <p className={note}>
                  {t(
                    "Change the suggested track to match your specialization. Your major declaration will stay as it is.",
                    "专业方向可以更换，预览选择不会修改你的专业登记。",
                  )}
                </p>
              )}
              {policy.fisherChange && (
                <p className={note}>
                  {t(
                    "Fisher changes its curriculum in autumn 2027. Check your admission term and audit version.",
                    "Fisher 将从 2027 秋季调整课程要求，请核对正式录取学期与审核版本。",
                  )}{" "}
                  <a
                    href="https://fisher.osu.edu/undergraduate/academics/curriculum-requirements"
                    target="_blank"
                    rel="noreferrer"
                    className={referenceLink}
                  >
                    {t("Fisher curriculum", "查看学院说明")} ↗
                  </a>
                </p>
              )}
              {checkEarth && (
                <div className="grid min-w-0 gap-1">
                  <Check
                    label={t(
                      "I took EARTHSC 1121 in autumn 2021 or later. Check whether I can add the lab.",
                      "我在 2021 年秋季或之后修读了 EARTHSC 1121，检查能否补修实验课。",
                    )}
                    value={v.recentEarthScience}
                    onChange={(recentEarthScience) =>
                      update({ recentEarthScience })
                    }
                  />
                  <p className={note}>
                    {t(
                      "Check your original course date. If eligible, the 1-credit lab may complete Natural Science without another 4-credit course.",
                      "请核对原课修读日期。如果符合条件，可以尝试补 1 学分实验课，避免重修一门 4 学分的自然科学课。",
                    )}{" "}
                    <a
                      className={referenceLink}
                      href="https://earthsciences.osu.edu/academics/courses/earthsc1200"
                      target="_blank"
                      rel="noreferrer"
                    >
                      EARTHSC 1200 ↗
                    </a>
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
        <More
          fold={fold(4)}
          icon="lucide:layers"
          title={t("Workload and interests", "偏科、学习负担与兴趣")}
          error={paceErrors.length ? checkField : undefined}
          summary={
            pace.challenge || pace.interests || adjusted || pace.maxHeavy !== 20
              ? t("Customized", "已调整")
              : t("Tell us what feels hard", "标出较吃力的课，尽量分开排")
          }
        >
          <StudyPace
            tree={tree}
            idPrefix={id}
            locale={locale}
            value={pace}
            onChange={onPace}
          />
        </More>
        <More
          fold={fold(8)}
          icon="lucide:list-checks"
          title={t("Credits and exceptions", "学分与特殊情况")}
          error={
            creditErrors.some(
              (field) => field === "earned" || field === "target",
            )
              ? checkField
              : undefined
          }
          summary={
            policy.bachelor
              ? t(
                  (v.target || goal.hours) + " credit target",
                  "目标 " + (v.target || goal.hours) + " 学分",
                )
              : t("More options", "更多设置")
          }
        >
          <div className={grid}>
            {program.career === "UGRD" && (
              <div className="grid min-w-0 gap-2">
                {creditField("earned", String(recorded))}
                <p className={note}>
                  {t(
                    "Leave blank to use " +
                      recorded +
                      " credits on file. Enter the full total to replace this estimate for this preview only.",
                    "默认使用记录中的 " +
                      recorded +
                      " 学分。填写总数仅替换本次预览的起点。",
                  )}
                </p>
              </div>
            )}
            {policy.bachelor && (
              <div className="grid min-w-0 gap-2">
                {creditField("target", String(goal.hours))}
                <p className={note}>
                  {locale === "zh" ? goal.notesZh : goal.notes}{" "}
                  {goal.source && (
                    <a
                      href={goal.source}
                      rel="noreferrer"
                      target="_blank"
                      className={referenceLink}
                    >
                      {t("Source", "来源")} ↗
                    </a>
                  )}
                </p>
              </div>
            )}
            {policy.bachelor && (
              <Choose
                label={t("General education (GE)", "通识要求版本")}
                value={v.education}
                disabled={active}
                options={[
                  [
                    "auto",
                    t("By entry term", "按入学学期判断") + " · " + degreeName,
                  ],
                  ["new", t("New GE", "新版通识")],
                  [
                    "legacy",
                    t("Legacy GE (manual review)", "旧版通识，需人工核实"),
                  ],
                ]}
                onChange={(education) =>
                  update({
                    education: education as StudyForm["education"],
                    connection: false,
                  })
                }
              />
            )}
          </div>
          <div className="grid min-w-0 gap-x-5 @min-[640px]/ref:grid-cols-2">
            {policy.bachelor && (
              <Check
                label={t(
                  "Suggest electives toward the credit target",
                  "推荐可补足目标学分的选修课",
                )}
                value={v.complete}
                onChange={(complete) => update({ complete })}
              />
            )}
            <Check
              label={t("Include Honors options", "包含荣誉课程选项")}
              value={v.honors}
              onChange={(honors) => update({ honors, tracks: {} })}
            />
            {policy.bachelor && (
              <Check
                label={t(
                  "My placement allows college-level math and writing",
                  "我的分级允许直接修读大学数学和写作",
                )}
                value={v.entryReady}
                onChange={(entryReady) => update({ entryReady })}
              />
            )}
            {policy.newGE && (
              <Check
                label={t(
                  "My transfer audit uses GE Connection",
                  "我的转学审核要求 GE Connection 衔接课",
                )}
                value={v.connection}
                onChange={(connection) => update({ connection })}
              />
            )}
            {policy.civic && (
              <Check
                label={t(
                  "Ohio State confirmed my civic literacy exemption",
                  "学校已确认我豁免州公民素养要求",
                )}
                value={v.civicExempt}
                onChange={(civicExempt) => update({ civicExempt })}
              />
            )}
          </div>
        </More>
        {short && (
          <div
            role="status"
            className="mb-2 rounded-md bg-warning-soft p-3 text-control leading-relaxed text-warning"
          >
            {t(
              "Even at " +
                v.limit +
                " credits for " +
                dates.periods.length +
                " terms, you would be " +
                Number(deficit.toFixed(2)) +
                " credits short. Try an extra term" +
                (!v.summer ? " or include summers." : "."),
              "按 " +
                dates.periods.length +
                " 个学期、每学期 " +
                v.limit +
                " 学分算，即使排满仍差 " +
                Number(deficit.toFixed(2)) +
                " 学分。可以延后毕业" +
                (!v.summer ? "或加入暑期。" : "。"),
            )}
          </div>
        )}
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border pt-4 text-meta">
          <span className="flex min-w-0 items-start gap-2 font-medium text-foreground">
            <Iconify
              iconify="lucide:book-open"
              size={17}
              className="shrink-0 text-muted-foreground"
            />
            {mandatory}
          </span>
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <Iconify iconify="lucide:lock-keyhole" size={15} />
            {t("Keeps courses in place", "保留已有安排")}
          </span>
        </div>
        {invalid && (
          <div
            role="alert"
            className="mt-3 grid min-w-0 gap-1 text-control text-destructive"
          >
            {fields.length ? (
              <>
                <span className="font-medium">
                  {t(
                    "Review these fields before previewing",
                    "请先修正以下项目，再生成预览",
                  )}
                </span>
                {fields.map((field) => (
                  <button
                    key={field}
                    type="button"
                    aria-controls={id + field}
                    className="min-h-11 w-fit max-w-full rounded-sm text-start underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
                    onClick={() => revealField(id + field)}
                  >
                    {fieldLabels[field]}
                  </button>
                ))}
              </>
            ) : (
              t(
                "Check your dates, campuses and workload settings.",
                "请检查学期、校区及学习负担设置。",
              )
            )}
          </div>
        )}
        {children}
      </div>
    </>
  );
}
