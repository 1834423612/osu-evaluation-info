"use client";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { text, type Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { SearchField } from "@/components/ui/search-field";
import { Iconify } from "@/components/ui/icons";
import { normalizeLocalSearchText } from "@/lib/search/local-text";
import {
  referenceEdition,
  referenceUrl,
  type ReferenceIndex,
  type RefProgram,
  type RefTree,
} from "@/lib/planning/reference-model";
import type { Plan } from "@/lib/planning/model";
import { projectReference, sameReference } from "@/lib/planning/reference-plan";
import { suggestedVersion } from "@/lib/planning/study-settings";
import { ReferenceRules } from "./reference-rules";
import dynamic from "next/dynamic";
const StudyBuilder = dynamic(
  () => import("./study-builder").then((m) => m.StudyBuilder),
  { ssr: false },
);
export type ProgramChoice = { id: number; version: number };
type Props = {
  locale: Locale;
  plan: Plan;
  selection: ProgramChoice | null;
  initialQuery?: string;
  choose: (c: ProgramChoice | null) => void;
  examples: (programId: number) => void;
  attach: (p: Plan) => void;
  updateGoal: (p: Plan) => void;
  save: (p: Plan, copy: boolean, title: string) => void;
  jumpToBuilder: boolean;
  backToReports: () => void;
};

function useResource<T extends { edition: string }>(url: string) {
  const [attempt, retry] = useState(0);
  const [response, setResponse] = useState<{
    url: string;
    attempt: number;
    data: T | null;
  } | null>(null);
  useEffect(() => {
    if (!url) return;
    const c = new AbortController();
    const timer = setTimeout(() => c.abort("timeout"), 20000);
    let done = false;
    fetch(url, { signal: c.signal, credentials: "omit" })
      .then(async (r) => {
        if (!r.ok) throw Error("unavailable");
        const data: T = await r.json();
        if (data.edition !== referenceEdition) throw Error("wrong edition");
        if (!done) setResponse({ url, attempt, data });
      })
      .catch(() => {
        if (!done) setResponse({ url, attempt, data: null });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      done = true;
      clearTimeout(timer);
      c.abort();
    };
  }, [url, attempt]);
  const data =
    response?.url === url && response.attempt === attempt
      ? response.data
      : undefined;
  return { data, retry: () => retry((n) => n + 1) };
}
export function ReferenceBrowser(props: Props) {
  const { locale, plan, selection, choose } = props;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { data: index, retry } = useResource<ReferenceIndex>(
    referenceUrl({ view: "index" }),
  );
  const [q, setQ] = useState(props.initialQuery ?? "");
  const query = useDeferredValue(normalizeLocalSearchText(q));
  const [category, changeCategory] = useState("");
  const [college, changeCollege] = useState("");
  const [limit, changeLimit] = useState(24);
  const [inPlan, onlyMine] = useState(false);
  const [available, setAvailable] = useState(false);
  const head = useRef<HTMLHeadingElement>(null);
  const lastSelection = useRef<number | null>(null);
  const tracked = useMemo(
    () =>
      new Set(
        plan.programs.flatMap((p) =>
          p.reference ? [p.reference.programId] : [],
        ),
      ),
    [plan.programs],
  );
  const rows = useMemo(
    () =>
      index?.programs
        .filter(
          (p) =>
            (!inPlan || tracked.has(p.id)) &&
            (!available || !p.hold) &&
            (!category || p.category === category) &&
            (!college || p.college === college) &&
            query
              .split(/\s+/)
              .every((k) =>
                normalizeLocalSearchText(
                  [
                    p.fullName,
                    p.title,
                    p.code,
                    p.id,
                    p.category,
                    p.categoryZh,
                    p.degree,
                    p.college,
                    p.career,
                    p.campuses.join(" "),
                    p.versions.map((v) => v.label).join(" "),
                  ].join(" "),
                ).includes(k),
              ),
        )
        .sort(
          (a, b) =>
            Number(tracked.has(b.id)) - Number(tracked.has(a.id)) ||
            Number(b.code === q.trim().toUpperCase()) -
              Number(a.code === q.trim().toUpperCase()) ||
            Number(normalizeLocalSearchText(b.title) === query) -
              Number(normalizeLocalSearchText(a.title) === query),
        ) ?? [],
    [index, q, query, category, college, inPlan, available, tracked],
  );
  function select(p: RefProgram) {
    const version = suggestedVersion(p, plan.programs);
    lastSelection.current = p.id;
    choose({ id: p.id, version: version.id });
    requestAnimationFrame(() => head.current?.focus());
  }
  function back() {
    choose(null);
    requestAnimationFrame(() =>
      (
        document.getElementById("ref-program-" + lastSelection.current) ||
        head.current
      )?.focus(),
    );
  }
  const program = index?.programs.find((p) => p.id === selection?.id);
  return (
    <section
      data-telemetry-private=""
      className="rr-block @container/ref mr-5 min-w-0 sm:mr-3 xl:mr-9 2xl:mr-0"
      aria-label={t("Program requirements", "专业与项目要求")}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2
          ref={head}
          tabIndex={-1}
          className="m-0 min-w-0 text-section-title font-semibold tracking-tight outline-none"
        >
          {selection ? (
            <button
              type="button"
              onClick={back}
              className="inline-flex min-h-10 items-center gap-1 rounded-sm text-control font-medium text-primary hover:underline"
            >
              <Iconify iconify="lucide:arrow-left" size={17} />
              {t("All programs", "全部项目")}
            </button>
          ) : props.jumpToBuilder ? (
            t("Choose a program to plan your terms", "选好专业，开始排课")
          ) : (
            t("Program requirements", "专业与项目要求")
          )}
        </h2>
        {index && (
          <span className="text-meta text-muted-foreground">
            BDP · {index.asOf.slice(0, 10)} · {index.edition}
          </span>
        )}
      </div>
      {index === undefined ? (
        <p role="status">{t("Loading programs…", "正在加载项目…")}</p>
      ) : !index ? (
        <Unavailable
          locale={locale}
          retry={retry}
          onReport={props.backToReports}
        />
      ) : selection ? (
        program ? (
          <ProgramDetail
            key={program.id + ":" + props.jumpToBuilder}
            {...props}
            program={program}
            version={
              selection.version || suggestedVersion(program, plan.programs).id
            }
            back={back}
          />
        ) : (
          <div role="alert">
            {t(
              "This program is not in the selected edition.",
              "本版资料库中没有此项目。",
            )}
            <Button onClick={back} variant="link">
              {t("Browse programs", "浏览项目")}
            </Button>
          </div>
        )
      ) : (
        <>
          <div className="grid min-w-0 gap-2 rounded-lg border border-border bg-card p-3 @min-[620px]/ref:grid-cols-2 @min-[960px]/ref:grid-cols-[minmax(200px,1.7fr)_minmax(158px,1fr)_minmax(160px,1.15fr)]">
            <label className="grid min-w-0 gap-1 text-meta font-medium text-muted-foreground @min-[620px]/ref:col-span-2 @min-[960px]/ref:col-span-1">
              {t("Program, code or version", "项目名称、代码或版本")}
              <span className="relative block min-w-0">
                <Iconify
                  iconify="lucide:search"
                  size={17}
                  className="pointer-events-none absolute inset-s-3 top-1/2 z-10 -translate-y-1/2"
                />
                <SearchField
                  appearance="field"
                  value={q}
                  onValueChange={(value) => {
                    setQ(value);
                    changeLimit(24);
                  }}
                  placeholder="Information Systems, INFOSYS-BS, AU2022"
                  className="h-11 w-full min-w-0 ps-10 text-control text-foreground max-sm:ps-10"
                />
              </span>
            </label>
            <label className="grid min-w-0 gap-1 text-meta font-medium text-muted-foreground">
              {t("Program type", "项目类型")}
              <ChoiceSelect
                aria-label={t("Program type", "项目类型")}
                className="h-11 w-full min-w-0 justify-between text-foreground"
                value={category}
                onValueChange={(v) => {
                  changeCategory(v);
                  changeLimit(24);
                }}
              >
                <option value="">{t("All types", "全部类型")}</option>
                {[
                  ...new Map(
                    index.programs.map((p) => [p.category, p.categoryZh]),
                  ),
                ]
                  .sort()
                  .map(([k, zh]) => (
                    <option key={k} value={k}>
                      {t(k, zh)}
                    </option>
                  ))}
              </ChoiceSelect>
            </label>
            <label className="grid min-w-0 gap-1 text-meta font-medium text-muted-foreground">
              {t("College", "学院")}
              <ChoiceSelect
                aria-label={t("College", "学院")}
                className="h-11 w-full min-w-0 justify-between text-foreground"
                value={college}
                onValueChange={(v) => {
                  changeCollege(v);
                  changeLimit(24);
                }}
              >
                <option value="">{t("All colleges", "全部学院")}</option>
                {[
                  ...new Set(
                    index.programs.map((p) => p.college).filter(Boolean),
                  ),
                ]
                  .sort()
                  .map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
              </ChoiceSelect>
            </label>
          </div>
          <div className="my-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-meta text-muted-foreground">
            <span
              role="status"
              className="mr-auto py-2 font-medium text-foreground"
            >
              {rows.length} / {index.programs.length} {t("programs", "个项目")}
            </span>
            {!!tracked.size && (
              <label className="flex min-h-10 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={inPlan}
                  onChange={(e) => onlyMine(e.target.checked)}
                />
                {t("Added to this plan", "已加入本方案")}
              </label>
            )}
            <label className="flex min-h-10 items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={available}
                onChange={(e) => setAvailable(e.target.checked)}
              />
              {t("Hide programs on hold", "隐藏暂缓项目")}
            </label>
            {(college || category || q || inPlan || available) && (
              <Button
                variant="link"
                onClick={() => {
                  setQ("");
                  onlyMine(false);
                  setAvailable(false);
                  changeCategory("");
                  changeCollege("");
                  changeLimit(24);
                }}
              >
                {t("Clear filters", "清除筛选")}
              </Button>
            )}
          </div>
          <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {!rows.length && (
              <p className="m-0 p-5 text-control">
                {t(
                  "No match. Try a shorter name or clear the filters.",
                  "没有匹配项。可以缩短关键词或清除筛选。",
                )}
              </p>
            )}
            {rows.slice(0, limit).map((p) => (
              <button
                key={p.id}
                id={"ref-program-" + p.id}
                type="button"
                onClick={() => select(p)}
                className="group grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-3 py-3 text-start hover:bg-[var(--subtle-surface)] @min-[740px]/ref:grid-cols-[minmax(0,1fr)_minmax(8rem,0.45fr)_minmax(7rem,0.38fr)_auto] @min-[740px]/ref:px-4"
              >
                <span className="grid min-w-0 gap-1">
                  <strong className="text-control font-semibold wrap-anywhere group-hover:text-primary">
                    {p.title}
                  </strong>
                  <span className="text-meta wrap-anywhere text-muted-foreground">
                    {[p.code, p.degree ?? p.career].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="min-w-0 text-meta wrap-anywhere text-muted-foreground max-[460px]:leading-relaxed">
                  {t(p.category, p.categoryZh)} · {p.college || p.career}
                </span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-meta text-muted-foreground">
                  {tracked.has(p.id) && (
                    <span className="font-medium text-[var(--positive)]">
                      {t("Added", "已加入")}
                    </span>
                  )}
                  {p.hold ? (
                    <span className="font-medium text-amber-800">
                      {t("On hold", "暂缓")}
                    </span>
                  ) : (
                    <span>
                      {t("Versions", "版本")} {p.versions.length}
                    </span>
                  )}
                  {p.examples > 0 && (
                    <span>
                      {t("Examples", "示例")} {p.examples}
                    </span>
                  )}
                </span>
                <Iconify
                  iconify="lucide:chevron-right"
                  size={17}
                  className="col-start-2 row-start-1 row-end-4 text-muted-foreground group-hover:text-primary @min-[740px]/ref:col-start-auto @min-[740px]/ref:row-auto"
                />
              </button>
            ))}
          </div>
          {rows.length > limit && (
            <div className="flex justify-center pt-4">
              <Button
                variant="outline"
                onClick={() => changeLimit((v) => v + 32)}
              >
                {t("Show more programs", "加载更多项目")} ·{" "}
                {rows.length - limit}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Unavailable({
  locale,
  retry,
  onReport,
}: {
  locale: Locale;
  retry: () => void;
  onReport: () => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <div
      className="rounded-md border border-border bg-card p-4 text-control"
      role="alert"
    >
      <p className="mt-0 mb-2">
        {t(
          "The reference edition could not be loaded. You can still use your own reports.",
          "暂时无法读取本版资料库。仍可使用自己的报告。",
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={retry}>
          {t("Retry", "重试")}
        </Button>
        <Button variant="link" onClick={onReport}>
          {t("My progress", "我的进度")}
        </Button>
      </div>
    </div>
  );
}

function ProgramDetail(
  props: Props & { program: RefProgram; version: number; back: () => void },
) {
  const { program: p, locale, plan } = props;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const v = p.versions.find((v) => v.id === props.version);
  const { data, retry } = useResource<RefTree>(
    v ? referenceUrl({ view: "tree", program: p.id, version: v.id }) : "",
  );
  const [tool, setTool] = useState<"rules" | "balance">(
    props.jumpToBuilder ? "balance" : "rules",
  );
  const [openedBuilder, setOpenedBuilder] = useState(!!props.jumpToBuilder);
  const [error, showError] = useState(false);
  const ref =
    data &&
    data.program.id === p.id &&
    data.version.id === props.version &&
    data.version.treeId === v?.treeId
      ? data
      : null;
  const held = p.hold || v?.state === "hold";
  const enabled = !!ref?.nodes.length && !held;
  const added =
    !!ref && plan.programs.some((program) => sameReference(program, ref));
  const balance = enabled && tool === "balance";
  return (
    <>
      <header className="grid min-w-0 gap-4 rounded-t-lg border border-border bg-[#eaf3f0] p-3 @min-[640px]/ref:p-5 @min-[880px]/ref:grid-cols-[minmax(0,1fr)_minmax(230px,0.45fr)]">
        <div className="min-w-0">
          <div className="text-meta font-medium wrap-anywhere text-[#316653]">
            {[p.college, t(p.category, p.categoryZh), p.code]
              .filter(Boolean)
              .join(" · ")}
          </div>
          <h3 className="my-1 text-section-title leading-tight font-semibold tracking-tight wrap-anywhere">
            {p.title}
          </h3>
          <p className="m-0 text-control wrap-anywhere text-muted-foreground">
            {[p.degree, p.career].filter(Boolean).join(" · ")}
          </p>
        </div>
        <label className="grid min-w-0 content-start gap-1 text-meta font-medium">
          {t("Audit version", "学业审核版本")}
          <ChoiceSelect
            aria-label={t("Audit version", "学业审核版本")}
            className="h-11 w-full min-w-0 justify-between bg-card"
            value={String(props.version)}
            onValueChange={(id) => {
              showError(false);
              setTool("rules");
              setOpenedBuilder(false);
              props.choose({ id: p.id, version: Number(id) });
            }}
          >
            {p.versions.map((item) => (
              <option key={item.id} value={String(item.id)}>
                {item.label} ·{" "}
                {item.treeId
                  ? t("Rules", "有规则树")
                  : t("Version only", "仅版次")}
              </option>
            ))}
          </ChoiceSelect>
          {v && (
            <span className="text-muted-foreground">
              {t(
                "Use the version shown in your BDP audit.",
                "请与 BDP 的审核版本保持一致。",
              )}
            </span>
          )}
        </label>
      </header>
      <div className="mb-4 flex flex-wrap items-center gap-1.5 rounded-b-lg border border-t-0 border-border bg-card px-3 py-2 text-control">
        {enabled && (
          <div className="mr-auto flex flex-wrap gap-1.5">
            <Button
              variant={balance ? "ghost" : "secondary"}
              aria-pressed={!balance}
              onClick={() => setTool("rules")}
            >
              <Iconify iconify="lucide:git-branch" size={16} />
              {t("Requirements", "专业要求")}
            </Button>
            <Button
              variant={balance ? "secondary" : "outline"}
              aria-pressed={balance}
              onClick={() => {
                setOpenedBuilder(true);
                setTool("balance");
              }}
            >
              <Iconify iconify="lucide:calendar-days" size={16} />
              {t("Balance semesters", "多学期排课")}
            </Button>
          </div>
        )}
        <Button asChild variant="link">
          <a href={p.url} target="_blank" rel="noreferrer">
            BDP <Iconify iconify="lucide:external-link" size={14} />
          </a>
        </Button>
        {!!p.examples && (
          <Button variant="ghost" onClick={() => props.examples(p.id)}>
            {t("Examples", "示例")} · {p.examples}
          </Button>
        )}
        {enabled && !balance && (
          <Button
            onClick={() => {
              if (added) {
                props.backToReports();
                return;
              }
              try {
                props.attach(projectReference(plan, ref!));
              } catch {
                showError(true);
              }
            }}
          >
            <Iconify
              iconify={added ? "lucide:check" : "lucide:plus"}
              size={16}
            />
            {added
              ? t("View my progress", "查看我的进度")
              : t("Add requirements", "加入本方案")}
          </Button>
        )}
      </div>
      {error && (
        <p role="alert">
          {t(
            "This plan is too large. Create a separate plan or remove an unused reference.",
            "方案空间不足。可另建方案或移除不用的参考项目。",
          )}
        </p>
      )}
      {!v ? (
        <Button variant="outline" onClick={props.back}>
          {t("Choose another version", "重新选择版本")}
        </Button>
      ) : data === undefined ? (
        <p role="status">{t("Loading rules…", "正在读取规则…")}</p>
      ) : !ref ? (
        <Unavailable
          locale={locale}
          retry={retry}
          onReport={props.backToReports}
        />
      ) : (
        <>
          {!!ref.notices.length && (
            <details
              className="mb-3 border-l-2 border-amber-600 bg-card px-3 py-2 text-control"
              open={held}
            >
              <summary className="cursor-pointer font-medium">
                {t("Admission and transition notices", "招生及过渡安排")} ·{" "}
                {ref.notices.length}
              </summary>
              <ul className="mb-1 grid gap-2 pl-4">
                {ref.notices.map((n, i) => (
                  <li key={i} className="wrap-anywhere">
                    {[n.date, n.label || n.kind, n.appliesTo]
                      .filter(Boolean)
                      .join(" · ")}{" "}
                    {n.url && (
                      <a
                        className="text-primary underline"
                        target="_blank"
                        rel="noreferrer"
                        href={n.url}
                      >
                        {t("Source", "来源")}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {!v.treeId ? (
            <p
              role="status"
              className="border-l-2 border-border px-4 text-control"
            >
              {t(
                "This version has a published label only. Its requirement tree hasn't been observed. Select another version to inspect its own rules.",
                "此版仅有发布信息，尚未取得对应规则树。可以切换版本查看该版自己的要求。",
              )}
            </p>
          ) : (
            <>
              {held && (
                <p
                  role="status"
                  className="text-control font-medium text-amber-800"
                >
                  {t(
                    "On hold. Read the admission notes before planning. Automatic placement is unavailable.",
                    "项目处于暂缓状态。请先查看招生说明，本版只供查阅。",
                  )}
                </p>
              )}
              {enabled && openedBuilder && (
                <div hidden={!balance}>
                  <StudyBuilder
                    key={v.id}
                    tree={ref}
                    plan={plan}
                    locale={locale}
                    save={props.save}
                    updateGoal={props.updateGoal}
                  />
                </div>
              )}
              {!balance && (
                <ReferenceRules key={v.id} tree={ref} locale={locale} />
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
