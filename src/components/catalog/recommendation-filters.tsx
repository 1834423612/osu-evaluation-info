import { auditChoice } from "@/components/planning/audit-identity";
import { Checkbox } from "@/components/ui/checkbox";
import Link from "next/link";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Iconify } from "@/components/ui/icons";
import { localizedCampus, localizedTerm, text, type Locale } from "@/lib/i18n";
import type { Index } from "@/lib/catalog/recommendation-score";
import {
  initialOptions,
  openRequirements,
  programs,
  type Options,
} from "@/lib/catalog/recommendation-plan";
import type { Plan } from "@/lib/planning/model";
import { useMemo, useState, useId } from "react";

function Filter({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (s: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="grid min-w-0 content-start gap-1 text-meta font-medium text-muted-foreground">
      {label}
      <ChoiceSelect
        disabled={disabled}
        aria-label={label}
        className="h-11 w-full min-w-0 justify-between font-medium text-foreground"
        value={value}
        onValueChange={onChange}
      >
        {options.map(([id, title]) => (
          <option key={id} value={id}>
            {title}
          </option>
        ))}
      </ChoiceSelect>
    </label>
  );
}
export function RecommendationFilters({
  index,
  locale,
  options,
  plan,
  onScope,
  onChange,
  loading,
}: {
  index: Index;
  locale: Locale;
  options: Options;
  plan: Plan | null;
  onScope: (term: string, campus: string) => void;
  onChange: (o: Options) => void;
  loading: boolean;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const paths = programs(plan);
  const [expanded, setExpanded] = useState(false);
  const filterId = useId();
  const active = [
    options.subject,
    options.score !== "any",
    options.difficulty !== "any",
    options.query,
    plan && !options.hideTaken,
  ].filter(Boolean).length;
  const rules = useMemo(
    () => openRequirements(plan, options.program),
    [plan, options.program],
  );
  function change(patch: Partial<Options>) {
    onChange({ ...options, ...patch });
  }
  return (
    <section
      className="@container/filters min-w-0 border-y border-border bg-card px-3 py-3 sm:px-5 sm:py-4"
      aria-label={t("Find courses", "选课偏好")}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div
          className="grid w-full grid-cols-3 gap-0.5 @min-[35rem]/filters:flex @min-[35rem]/filters:w-auto"
          role="group"
          aria-label={t("Goal", "选课目标")}
        >
          {(["all", "first", "requirements"] as const).map((mode) => (
            <Button
              key={mode}
              variant="ghost"
              className="h-auto min-h-11 min-w-0 rounded-md px-3 whitespace-normal text-muted-foreground aria-pressed:bg-primary/10 aria-pressed:font-semibold aria-pressed:text-primary @max-[35rem]/filters:has-[>svg]:px-0.5"
              aria-pressed={options.mode === mode}
              onClick={() => change({ mode })}
            >
              <Iconify
                className="hidden @min-[35rem]/filters:block"
                iconify={
                  mode === "all"
                    ? "lucide:compass"
                    : mode === "first"
                      ? "lucide:sprout"
                      : "lucide:list-checks"
                }
                size={16}
              />
              {mode === "all" ? (
                t("Explore", "自由探索")
              ) : mode === "first" ? (
                t("First year", "新生入门")
              ) : (
                <>
                  <span className="hidden @min-[35rem]/filters:inline">
                    {t("My requirements", "规划要求")}
                  </span>
                  <span className="@min-[35rem]/filters:hidden">
                    {t("My plan", "规划要求")}
                  </span>
                </>
              )}
            </Button>
          ))}
        </div>
        <Button
          variant="ghost"
          className="hidden min-h-10 text-muted-foreground @min-[35rem]/filters:inline-flex"
          onClick={() =>
            onChange({
              ...initialOptions,
              program: paths.length === 1 ? paths[0].id : "",
            })
          }
        >
          <Iconify iconify="lucide:rotate-ccw" size={15} />
          {t("Reset filters", "重置筛选")}
        </Button>
      </div>
      {options.mode === "first" && (
        <p className="mt-2 text-control text-muted-foreground">
          {t(
            "1000–2999 courses without a listed prerequisite. Check placement and enrollment rules before registering.",
            "仅列出未标明先修要求的 1000–2999 级课程。选课前请核对分级考试和注册限制。",
          )}
        </p>
      )}
      {options.mode === "requirements" && (
        <div
          data-telemetry-private
          className="mt-3 grid min-w-0 gap-3 border-l-2 border-primary pl-3 @min-[40rem]/filters:grid-cols-2"
        >
          {paths.length > 0 && (
            <>
              <Filter
                label={t("Program and version", "专业及版本")}
                value={options.program}
                options={[
                  ["", t("Choose a program", "请选择专业")],
                  ...paths.map((p): [string, string] => [
                    p.id,
                    plan
                      ? auditChoice(plan, p, locale, true)
                      : (p.title ?? p.code ?? t("Program", "专业")),
                  ]),
                ]}
                onChange={(program) => change({ program, rule: "" })}
              />
              <Filter
                label={t("Open requirement", "待核对要求")}
                value={options.rule}
                options={[
                  ["", t("All open requirements", "全部待核对要求")],
                  ...rules.map((r): [string, string] => [r.id, r.title]),
                ]}
                disabled={!rules.length}
                onChange={(rule) => change({ rule })}
              />
            </>
          )}
          <p className="col-span-full m-0 text-control text-muted-foreground">
            {!paths.length
              ? t(
                  "Add a program to your plan to match courses here.",
                  "先在规划中添加专业，即可按要求查找课程。",
                )
              : !options.program
                ? t(
                    "Choose one version. Requirements are kept separate.",
                    "请选择一个专业版本，各版本要求独立匹配。",
                  )
                : !rules.length
                  ? t(
                      "No outstanding course options or recognized GE categories for this program.",
                      "此专业没有可匹配的待修课号或通识类别。",
                    )
                  : t(
                      "Matches listed alternatives and catalog categories. Confirm degree credit with your advisor.",
                      "按备选课号和目录类别匹配。学分如何计入学位，请向顾问确认。",
                    )}{" "}
            <Link
              href="/planning?tool=requirements"
              prefetch={false}
              className="font-medium text-primary underline underline-offset-4"
            >
              {t("Review plan", "查看规划")}
            </Link>
          </p>
        </div>
      )}
      <div className="mt-2 grid min-w-0 grid-cols-2 gap-2 @min-[35rem]/filters:grid-cols-3 @min-[63rem]/filters:grid-cols-[1.1fr_1fr_1fr_1.35fr_1.15fr_1.6fr]">
        <Filter
          disabled={loading}
          label={t("Term", "学期")}
          value={index.term}
          options={index.terms.map((s) => [
            s.code,
            localizedTerm(s.label, locale),
          ])}
          onChange={(term) => onScope(term, index.campus)}
        />
        <Filter
          disabled={loading}
          label={t("Campus", "校区")}
          value={index.campus}
          options={index.campuses.map((s) => [
            s.code,
            localizedCampus(s.name, locale),
          ])}
          onChange={(campus) => onScope(index.term, campus)}
        />
        <div className="col-span-2 flex flex-wrap justify-between @min-[35rem]/filters:hidden">
          <Button
            variant="ghost"
            className="min-h-11 text-primary"
            aria-expanded={expanded}
            aria-controls={filterId}
            onClick={() => setExpanded(!expanded)}
          >
            <Iconify iconify="lucide:sliders-horizontal" size={15} />
            {t("Filters", "筛选偏好")}
            {active > 0 ? " (" + active + ")" : ""}
            <Iconify
              iconify={expanded ? "lucide:chevron-up" : "lucide:chevron-down"}
              size={14}
            />
          </Button>
          <Button
            variant="ghost"
            className="min-h-11 text-muted-foreground"
            onClick={() =>
              onChange({
                ...initialOptions,
                program: paths.length === 1 ? paths[0].id : "",
              })
            }
          >
            {t("Reset filters", "重置筛选")}
          </Button>
        </div>
        <div
          id={filterId}
          className={
            expanded ? "contents" : "hidden @min-[35rem]/filters:contents"
          }
        >
          <Filter
            label={t("Subject", "学科")}
            value={options.subject}
            options={[
              ["", t("All subjects", "全部学科")],
              ...index.subjects.map((s): [string, string] => [s.code, s.code]),
            ]}
            onChange={(subject) => change({ subject })}
          />
          <Filter
            label={t("Official score", "正式评教")}
            value={options.score}
            options={[
              ["any", t("Any score", "全部评分")],
              ["4", "≥ 4.00"],
              ["4.5", "≥ 4.50"],
              ["reliable", t("Enough evidence", "样本充分")],
              ["unrated", t("No official score", "暂无正式评分")],
              ["none", t("No samples", "暂无样本")],
            ]}
            onChange={(score) => change({ score: score as Options["score"] })}
          />
          <Filter
            label={t("RMP difficulty", "RMP 难度偏好")}
            value={options.difficulty}
            options={[
              ["any", t("Any", "不限难度")],
              ["lighter", t("Prefer easier", "偏好轻松")],
              ["challenge", t("More challenge", "偏好挑战")],
            ]}
            onChange={(difficulty) =>
              change({ difficulty: difficulty as Options["difficulty"] })
            }
          />
          <label className="grid min-w-0 content-start gap-1 text-meta font-medium text-muted-foreground @min-[35rem]/filters:col-span-1">
            {t("Interests", "兴趣关键词")}
            <Input
              type="search"
              className="font-normal"
              maxLength={120}
              placeholder={t("Topic or course code", "主题或课号")}
              value={options.query}
              onChange={(e) => change({ query: e.target.value })}
            />
          </label>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 text-meta text-muted-foreground @min-[35rem]/filters:mt-2">
        {plan && (
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-control font-medium text-foreground">
            <Checkbox
              checked={options.hideTaken}
              onCheckedChange={(nextChecked) =>
                change({ hideTaken: nextChecked })
              }
            />
            {t(
              "Hide completed and scheduled courses",
              "隐藏已修、在修和已排课程",
            )}
          </label>
        )}
        <span className="hidden min-h-8 items-center gap-1.5 @min-[35rem]/filters:inline-flex">
          <Iconify iconify="lucide:lock-keyhole" size={14} />
          {t(
            "Plan matching and interests stay in your browser.",
            "规划匹配与兴趣筛选仅在浏览器内进行。",
          )}
        </span>
      </div>
    </section>
  );
}
