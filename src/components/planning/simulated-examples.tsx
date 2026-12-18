"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createLocalTextIndex } from "@/lib/search/local-text";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Iconify } from "@/components/ui/icons";
import { SearchField } from "@/components/ui/search-field";
import { StateNotice } from "@/components/ui/workspace-panel";
import { localizedTermCode, text, type Locale } from "@/lib/i18n";
import type { RefProgram } from "@/lib/planning/reference-model";
import { ProgramActions, type ProgramLink } from "./sample-detail";
import {
  simulationSchema,
  simulationTerms,
  type Simulation,
  type SimulationLibrary,
} from "./simulated-schema";

type Props = {
  locale: Locale;
  initialProgram?: number;
  edition?: string;
  directory: ReadonlyMap<number, RefProgram>;
  onPlanProgram?: (id: number) => void;
  onProgram?: ProgramLink;
};
const path = "/data/planning/ai-examples-au26.json";
const credits = (items: Simulation["terms"][number]) =>
  Number(items.reduce((sum, item) => sum + item[1], 0).toFixed(3));

export default function SimulatedExamples(props: Props) {
  const { locale } = props;
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<SimulationLibrary | "error" | null>(null);
  useEffect(() => {
    const reader = new AbortController();
    async function load() {
      try {
        const response = await fetch(path, {
          credentials: "omit",
          signal: reader.signal,
        });
        if (!response.ok) throw Error();
        const parsed = simulationSchema.parse(await response.json());
        if (!reader.signal.aborted) setData(parsed);
      } catch {
        if (!reader.signal.aborted) setData("error");
      }
    }
    void load();
    return () => reader.abort();
  }, [attempt]);
  if (data === "error")
    return (
      <StateNotice tone="error">
        {text(
          locale,
          "The AI examples could not be loaded. You can still browse OSU sources.",
          "暂时无法加载 AI 模拟示例，仍可浏览 OSU 资料。",
        )}{" "}
        <Button
          variant="link"
          onClick={() => {
            setData(null);
            setAttempt((n) => n + 1);
          }}
        >
          {text(locale, "Retry", "重试")}
        </Button>
      </StateNotice>
    );
  if (!data)
    return (
      <p role="status">
        {text(locale, "Loading AI simulations…", "正在读取 AI 模拟示例…")}
      </p>
    );
  return <Library {...props} data={data} />;
}

function Library({
  locale,
  initialProgram,
  data,
  directory,
  edition,
  onProgram,
  onPlanProgram,
}: Props & { data: SimulationLibrary }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [selection, select] = useState(initialProgram);
  const [query, setQuery] = useState("");
  const [college, setCollege] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  const previous = useRef(selection);
  const programs = useMemo(
    () =>
      createLocalTextIndex(data.programs, (p) => [
        p.title,
        p.college,
        p.code,
        p.track,
        p.trackZh,
      ]),
    [data.programs],
  );
  const active = data.programs.find((p) => p.id === selection);
  const current =
    active && data.edition === edition ? directory.get(active.id) : undefined;
  useEffect(() => {
    const before = previous.current;
    if (selection === before) return;
    previous.current = selection;
    if (selection) title.current?.focus();
    else if (before)
      document.getElementById("simulation-row-" + before)?.focus();
  }, [selection]);

  if (active) {
    const lang = locale === "zh";
    const rows = active.terms;
    return (
      <article data-simulation={active.id} className="grid min-w-0 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <Button
            variant="ghost"
            className="min-h-11 px-0 text-primary"
            onClick={() => select(undefined)}
          >
            <Iconify iconify="lucide:arrow-left" size={16} />
            {t("All simulations", "全部模拟示例")}
          </Button>
          <span className="text-meta font-medium text-[#265e70]">
            {t("WahO! AI simulation · Read only", "蛙O！AI 模拟 · 只读")}
          </span>
        </div>
        <header className="grid min-w-0 gap-1">
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3
              tabIndex={-1}
              ref={title}
              className="m-0 min-w-0 scroll-mt-[calc(var(--app-header-height)+5rem)] text-section-title font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring"
            >
              {active.title}
            </h3>
            <span className="text-control font-medium tabular-nums">
              {credits(rows.flat())} {t("estimated credits", "预估学分")}
            </span>
          </div>
          <p className="m-0 text-control">
            {lang ? active.trackZh : active.track}
          </p>
          <p className="m-0 text-meta leading-relaxed text-muted-foreground">
            {active.code} · {t("Columbus", "哥伦布校区")} · AU26 – SP30 ·{" "}
            {t("Requirements", "要求版本")} {active.versionLabel} (#
            {active.version})
          </p>
        </header>
        <div className="border-s-2 border-[#b39260] ps-3 text-control leading-relaxed">
          {t(
            "This AI example is independent of the planner. It awards no credit and does not establish degree completion. Internships and practica are placeholders. Starting a plan uses only the program requirements.",
            "此 AI 示例与规划器独立，不授予学分，也不代表已经满足毕业要求。实习和实践只作预留。开始规划时仅使用专业要求，不会导入此课表。",
          )}
        </div>
        <details className="group/evidence min-w-0 border-y border-border text-control">
          <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 rounded-sm py-2 font-medium hover:text-primary focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
            <Iconify
              iconify="lucide:chevron-down"
              size={15}
              className="shrink-0 -rotate-90 group-open/evidence:rotate-0"
            />
            {t("Assumptions and OSU sources", "路径假设与 OSU 来源")}
            <span className="ms-auto text-meta font-normal text-muted-foreground">
              {t("Credit reference", "学分参考日期")}{" "}
              {data.publishedAt.slice(0, 10)} UTC
            </span>
          </summary>
          <p className="mt-0 mb-2 leading-relaxed wrap-anywhere">
            {lang ? active.assumptionsZh : active.assumptions}
          </p>
          <p className="m-0 text-meta leading-relaxed text-muted-foreground">
            {t(
              "The example uses estimated credits from reference edition ",
              "示例学分按资料版本 ",
            )}
            {data.edition}
            {t(
              ". Sources describe requirements. Confirm credits and availability with Ohio State.",
              " 估算。以下官网资料用于核对要求，实际学分和开课请以学校信息为准。",
            )}
          </p>
          <ul className="m-0 flex list-none flex-wrap gap-x-4 p-0">
            {active.sources.map((url, i) => (
              <li key={url + i} className="min-w-0">
                <a
                  className="inline-flex min-h-11 items-center gap-1 text-meta wrap-anywhere text-primary underline underline-offset-4"
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t("Source ", "来源 ")}
                  {i + 1} · {new URL(url).hostname.replace(/^www\./, "")}
                  <Iconify
                    iconify="lucide:external-link"
                    size={14}
                    className="shrink-0"
                  />
                </a>
              </li>
            ))}
          </ul>
        </details>
        <ol className="m-0 grid min-w-0 list-none gap-x-7 gap-y-4 p-0 @min-[36rem]/gallery:grid-cols-2">
          {rows.map((items, i) => {
            const term = simulationTerms[i];
            const seasonal = i >= 2;
            return (
              <li
                key={term}
                data-simulation-term={term}
                data-seasonal={seasonal}
                className="min-w-0"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <h4 className="m-0 text-card-title font-semibold">
                    {localizedTermCode(term, locale)}
                  </h4>
                  <span className="text-control font-medium tabular-nums">
                    {credits(items)} {t("credits", "学分")}
                  </span>
                </div>
                <p className="mt-1 mb-2 text-meta text-muted-foreground">
                  {seasonal
                    ? t("Seasonal estimate from ", "同季预测，参考 ") +
                      localizedTermCode(simulationTerms[i % 2], locale)
                    : t(
                        "Within the reference term range",
                        "在已收录学期范围内",
                      )}
                </p>
                <dl className="m-0 divide-y divide-border border-t border-border text-control">
                  {items.map(([code, hours, reserved], n) => (
                    <div
                      key={n}
                      className="flex min-h-9 items-center justify-between gap-2 py-1.5"
                    >
                      <dt className="min-w-0 wrap-anywhere">
                        {code}
                        {reserved && (
                          <span className="ms-2 text-meta text-amber-900">
                            {t("Reserved practicum", "实践预留")}
                          </span>
                        )}
                      </dt>
                      <dd className="m-0 shrink-0 tabular-nums">
                        {hours}
                        <span className="sr-only">
                          {" "}
                          {t("estimated credits", "预估学分")}
                        </span>
                      </dd>
                    </div>
                  ))}
                </dl>
              </li>
            );
          })}
        </ol>
        {current && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-3">
            <ProgramActions
              locale={locale}
              program={current}
              onProgram={onProgram}
              onPlanProgram={onPlanProgram}
            />
          </div>
        )}
      </article>
    );
  }
  const matched = programs
    .filter(query)
    .filter((p) => !college || college === p.college);
  return (
    <div className="grid min-w-0 gap-2">
      <p className="m-0 text-control leading-relaxed">
        {t(
          "Read-only AI simulations for Columbus students entering in Autumn 2026. These examples are independent of OSU’s sample schedules and do not award credit.",
          "以下为 2026 年秋季入学的哥伦布校区 AI 模拟课表，仅供阅读。示例由蛙O！独立制作，不属于校方课表，也不授予学分。",
        )}
      </p>
      {!!selection && (
        <StateNotice>
          {t(
            "No simulation is available for the selected program. Choose another below.",
            "所选专业暂无模拟示例，请从下方选择其他专业。",
          )}
        </StateNotice>
      )}
      <div className="grid min-w-0 gap-2 @min-[35rem]/gallery:grid-cols-2">
        <SearchField
          appearance="field"
          value={query}
          onValueChange={setQuery}
          aria-label={t("Find an AI simulation", "查找 AI 模拟示例")}
          placeholder={t("Program, code or track", "专业、代码或方向")}
        />
        <ChoiceSelect
          aria-label={t("College", "学院")}
          className="h-11 w-full min-w-0 justify-between"
          value={college}
          onValueChange={setCollege}
        >
          <option value="">{t("All colleges", "全部学院")}</option>
          {[...new Set(data.programs.map((p) => p.college))]
            .sort()
            .map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
        </ChoiceSelect>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <span role="status" className="text-meta text-muted-foreground">
          {matched.length} / {data.programs.length}{" "}
          {t("simulations", "份模拟示例")}
        </span>
        <Button
          variant="ghost"
          className="min-h-11 text-primary"
          onClick={() => {
            setQuery("");
            setCollege("");
            select(undefined);
          }}
        >
          {t("Clear filters", "清除筛选")}
        </Button>
      </div>
      {!matched.length && (
        <StateNotice>
          {t(
            "No matching simulations. Try a different program or college.",
            "没有匹配的模拟示例。请更换专业或学院。",
          )}
        </StateNotice>
      )}
      <div className="grid min-w-0 gap-x-6 @min-[38rem]/gallery:grid-cols-2 @min-[65rem]/gallery:grid-cols-3">
        {matched.map((p) => (
          <button
            key={p.id}
            id={"simulation-row-" + p.id}
            data-simulated-program={p.id}
            type="button"
            onClick={() => select(p.id)}
            className="group flex min-w-0 scroll-mt-[calc(var(--app-header-height)+5rem)] items-center justify-between gap-2 border-t border-border px-1 py-3 text-left hover:bg-card focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span className="grid min-w-0 gap-1 wrap-anywhere">
              <strong className="text-body leading-snug font-semibold group-hover:text-primary">
                {p.title}
              </strong>
              <span className="text-meta text-muted-foreground">
                {p.code} · {p.college}
              </span>
            </span>
            <Iconify
              iconify="lucide:chevron-right"
              size={16}
              className="shrink-0 text-primary"
            />
          </button>
        ))}
      </div>
    </div>
  );
}
