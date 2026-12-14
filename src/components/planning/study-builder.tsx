"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { text, type Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { CampusSelect } from "@/components/ui/campus-select";
import { Iconify } from "@/components/ui/icons";
import type { Plan } from "@/lib/planning/model";
import { browserUuid } from "@/lib/uuid";
import {
  nextSemester,
  semesterCampus,
  semesterLabel,
} from "@/lib/planning/workspace";
import { semesterCatalogCode } from "@/lib/planning/simulation";
import { extendWorkload } from "@/lib/planning/reference-workload";
import {
  referenceUrl,
  referenceCareerKey,
  type RefTree,
  type ProgramCatalog,
  type Campus,
} from "@/lib/planning/reference-model";
import {
  applyReferenceSchedule,
  planningHorizon,
  periodLabel,
  type StudyOptions,
  type StudyPlan,
  type StudyInput,
} from "@/lib/planning/reference-solver";
import { StudyPreview } from "./study-preview";
import { recordedHours } from "@/lib/planning/reference-profile";

type Props = {
  locale: Locale;
  plan: Plan;
  tree: RefTree;
  save: (p: Plan, copy: boolean, title: string) => void;
};
type Job = { id: string; input: StudyInput; preview: StudyPlan };
function catalogUrl(tree: RefTree, campus: Campus) {
  return referenceUrl({
    view: "catalog",
    program: tree.program.id,
    version: tree.version.id,
    campus,
  });
}
async function readCatalog(
  tree: RefTree,
  campus: Campus,
  plan: Plan,
  signal: AbortSignal,
): Promise<ProgramCatalog> {
  const response = await fetch(catalogUrl(tree, campus), {
    signal,
    credentials: "omit",
    cache: "no-store",
  });
  if (!response.ok) throw Error("catalog");
  const data: ProgramCatalog = await response.json();
  if (
    data.programId !== tree.program.id ||
    data.versionId !== tree.version.id ||
    data.edition !== tree.edition ||
    data.campus !== campus ||
    data.status !== "published" ||
    !data.terms.length ||
    !data.publication
  )
    throw Error("catalog");
  return extendWorkload(
    data,
    referenceCareerKey(tree.program) ?? "",
    plan,
    signal,
  );
}
function work(input: StudyInput, signal: AbortSignal): Promise<StudyPlan> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./study.worker.ts", import.meta.url), {
      type: "module",
    });
    function clean() {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      worker.terminate();
    }
    function stop() {
      clean();
      reject(Error("aborted"));
    }
    const timer = setTimeout(() => {
      clean();
      reject(Error("timeout"));
    }, 45000);
    if (signal.aborted) return stop();
    signal.addEventListener("abort", stop, { once: true });
    worker.onmessage = (e) => {
      clean();
      if (e.data?.ok) resolve(e.data.result);
      else reject(Error("invalid"));
    };
    worker.onerror = () => {
      clean();
      reject(Error("worker"));
    };
    try {
      worker.postMessage(input);
    } catch {
      clean();
      reject(Error("worker"));
    }
  });
}
export function StudyBuilder({ locale, plan, tree, save }: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [first] = useState(() => semesterCatalogCode(nextSemester()));
  const [campus, setCampus] = useState<Campus>(() =>
    semesterCampus(plan, nextSemester()),
  );
  const [start, setStart] = useState(first);
  const [count, setCount] = useState(8);
  const [limit, setLimit] = useState("15");
  const [earned, setEarned] = useState("");
  const recorded = recordedHours(plan, start);
  const [focus, setFocus] = useState("");
  const [heavy, setHeavy] = useState(1);
  const [summer, setSummer] = useState(false);
  const [forecast, setForecast] = useState(true);
  const [honors, setHonors] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [status, setStatus] = useState<
    "idle" | "loading" | "solving" | "saving"
  >("idle");
  const [failure, setFailure] = useState("");
  const controller = useRef<AbortController | null>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const [copy, setCopy] = useState(true);
  const [selectedLinks, setSelectedLinks] = useState<string[]>([]);
  const [acknowledge, setAcknowledge] = useState(false);
  const record = JSON.stringify(plan);
  const sensitive = Array.from(
    new Set(
      focus
        .toUpperCase()
        .split(/[,，、;；\n]+/)
        .map((x) =>
          x
            .trim()
            .replace(/\s+/g, " ")
            .replace(/^([A-Z&]+)(\d)/, "$1 $2"),
        )
        .filter(Boolean),
    ),
  );
  const valid =
    sensitive.length <= 40 &&
    sensitive.every((code) =>
      /^[A-Z][A-Z& ]{1,11}(?: \d{4}(?:\.\d{1,2})?[A-Z]?)?$/.test(code),
    );
  const cap = Number(limit);
  const priorCredits = earned === "" ? recorded : Number(earned);
  const options: StudyOptions = {
    start,
    count,
    summer,
    forecast,
    limit: cap,
    heavyLimit: sensitive.length ? heavy : 20,
    sensitive,
    honors,
    priorCredits,
  };
  const id = JSON.stringify([tree.version.treeId, campus, options, record]);
  const current = job?.id === id ? job : null;
  const period = (v: string) => semesterLabel(periodLabel(v), locale);
  const active = status !== "idle";
  const validCampus =
    !tree.program.campuses.length || tree.program.campuses.includes(campus);
  const ok =
    validCampus &&
    valid &&
    cap >= 1 &&
    cap <= 30 &&
    Number.isInteger(cap * 2) &&
    priorCredits >= 0 &&
    priorCredits <= 999;
  const preview = current?.preview;
  const n = preview?.blockedByExisting
    ? 0
    : (preview?.picks.filter((p) => p.credits !== null).length ?? 0);
  const matches =
    preview && !preview.blockedByExisting
      ? preview.matches.filter((m) => !m.linked)
      : [];
  const links = matches.filter((m) => selectedLinks.includes(m.courseId));
  const canSave = n > 0 || links.length > 0;
  const nodeTitle = new Map(tree.nodes.map((node) => [node.path, node.title]));
  const review = useRef<HTMLDivElement>(null);
  useLayoutEffect(
    () => () => {
      controller.current?.abort();
    },
    [id],
  );
  function begin() {
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    setFailure("");
    return c;
  }
  function cancel() {
    controller.current?.abort();
    controller.current = null;
    setStatus("idle");
  }
  async function generate() {
    if (active || !ok) return;
    const c = begin();
    setStatus("loading");
    setJob(null);
    setSelectedLinks([]);
    setAcknowledge(false);
    try {
      const catalog = await readCatalog(
        tree,
        campus,
        plan,
        AbortSignal.any([c.signal, AbortSignal.timeout(25000)]),
      );
      if (c.signal.aborted) return;
      setStatus("solving");
      const input = { tree, plan, catalog, options };
      const preview = await work(input, c.signal);
      if (c.signal.aborted) return;
      setJob({ id, input, preview });
      requestAnimationFrame(() => head.current?.focus());
    } catch (e) {
      if (!c.signal.aborted)
        setFailure(e instanceof Error ? e.message : "unavailable");
    } finally {
      if (controller.current === c) setStatus("idle");
    }
  }
  async function accept() {
    if (!current || !canSave || active || !acknowledge) return;
    const c = begin();
    setStatus("saving");
    try {
      const catalog = await readCatalog(
        tree,
        campus,
        plan,
        AbortSignal.any([c.signal, AbortSignal.timeout(25000)]),
      );
      if (c.signal.aborted) return;
      const next = applyReferenceSchedule(
        { ...current.input, catalog, plan },
        current.preview,
        browserUuid,
        { acknowledge, links },
      );
      save(
        next,
        copy,
        (tree.program.code + " · " + period(start)).slice(0, 60),
      );
    } catch (e) {
      if (!c.signal.aborted) {
        setFailure(e instanceof Error ? e.message : "stale_preview");
        setAcknowledge(false);
        requestAnimationFrame(() => head.current?.focus());
      }
    } finally {
      if (controller.current === c) setStatus("idle");
    }
  }
  const busyLabel =
    status === "loading"
      ? t("Checking the published catalog…", "正在核对已发布目录…")
      : status === "saving"
        ? t("Rechecking before adding…", "加入前正在复核…")
        : t("Balancing terms on this device…", "正在本机计算学期负荷…");
  const control =
    "h-11 w-full min-w-0 justify-between text-control font-normal text-foreground";
  const field =
    "grid min-w-0 content-start gap-1 text-meta font-medium text-muted-foreground";
  return (
    <div
      data-telemetry-private=""
      className="rr-block grid min-w-0 items-start gap-5 @min-[980px]/ref:grid-cols-[minmax(17rem,0.85fr)_minmax(0,2fr)]"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void generate();
        }}
        className="min-w-0 rounded-lg border border-border bg-card p-3 @min-[540px]/ref:p-4"
      >
        <h3 className="mt-0 mb-3 text-card-title font-semibold">
          {t("Study preferences", "排课偏好")}
        </h3>
        <fieldset
          className="m-0 grid min-w-0 grid-cols-2 gap-x-3 gap-y-3 border-0 p-0"
          disabled={active}
        >
          <label className={field + " col-span-2"}>
            {t("Campus", "校区")}
            <CampusSelect
              className={control}
              locale={locale}
              aria-label={t("Campus", "校区")}
              value={campus}
              disabled={active}
              onValueChange={(v) => setCampus(v as Campus)}
            />
          </label>
          {!validCampus && (
            <p
              className="col-span-2 m-0 text-meta leading-relaxed text-warning"
              role="status"
            >
              {t(
                "This program lists these campuses. Choose one to continue.",
                "此项目列有以下校区，请选择其中一个继续。",
              )}{" "}
              {tree.program.campuses.join(" · ")}
            </p>
          )}
          <label className={field + " col-span-2"}>
            {t("First term", "开始学期")}
            <ChoiceSelect
              className={control}
              aria-label={t("First term", "开始学期")}
              value={start}
              disabled={active}
              onValueChange={setStart}
            >
              {planningHorizon(first, 9, true).map((v) => (
                <option key={v} value={v}>
                  {period(v)}
                </option>
              ))}
            </ChoiceSelect>
          </label>
          <label className={field}>
            {t("Terms", "学期数")}
            <ChoiceSelect
              className={control}
              aria-label={t("Terms", "学期数")}
              value={String(count)}
              disabled={active}
              onValueChange={(v) => setCount(+v)}
            >
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i} value={String(i + 1)}>
                  {i + 1}
                </option>
              ))}
            </ChoiceSelect>
          </label>
          <label className={field}>
            {t("Credit cap", "每学期上限")}
            <input
              className="h-11 min-w-0 rounded-md border border-border bg-background px-3 text-control text-foreground"
              type="number"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
              min="1"
              max="30"
              step="0.5"
              required
            />
          </label>
          {tree.program.career === "UGRD" && (
            <div className="col-span-2 grid min-w-0 gap-1.5">
              <label className={field}>
                {t(
                  "Total credits earned before this term",
                  "开始前已获得的总学分",
                )}
                <input
                  type="number"
                  min="0"
                  step="any"
                  max="999"
                  value={earned}
                  placeholder={String(recorded)}
                  onChange={(e) => setEarned(e.target.value)}
                  className="h-11 min-w-0 rounded-md border border-border bg-background px-3 text-control text-foreground"
                />
              </label>
              <p className="m-0 text-meta leading-relaxed text-muted-foreground">
                {t(
                  "Leave blank to use " +
                    recorded +
                    " from completed courses. Enter the full total to override it for this preview.",
                  "留空按已修记录估算 " +
                    recorded +
                    " 学分。填写总数仅替换本次预览的起点。",
                )}
              </p>
            </div>
          )}
          <div className="col-span-2 grid gap-2 border-t border-border pt-3">
            <label className={field}>
              {t(
                "Subjects or courses you find difficult",
                "觉得吃力的科目或课程",
              )}
              <SearchField
                appearance="field"
                placeholder="MATH 1151, STAT, CSE"
                value={focus}
                onValueChange={setFocus}
                className={control}
              />
            </label>
            <p className="m-0 text-meta text-muted-foreground">
              {valid
                ? t(
                    "Separate codes with commas. Related prerequisites affect the workload estimate.",
                    "用逗号分隔，相关先修课会影响负荷估计。",
                  )
                : t(
                    "Use codes such as MATH, CSE 1223.",
                    "请填写课程代码，如 MATH、CSE 1223。",
                  )}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {["MATH", "STAT", "CSE", "BUSOBA"].map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={sensitive.includes(s)}
                  className="min-h-9 rounded-md border border-border px-2 text-meta hover:bg-muted aria-pressed:border-[#43816e] aria-pressed:bg-[#e0f0e9] aria-pressed:text-[#185540]"
                  onClick={() =>
                    setFocus(
                      (sensitive.includes(s)
                        ? sensitive.filter((v) => v !== s)
                        : [...sensitive, s]
                      ).join(", "),
                    )
                  }
                >
                  {s}
                </button>
              ))}
            </div>
            {!!sensitive.length && (
              <label className={field}>
                {t("Maximum listed courses per term", "每学期最多安排上述课程")}
                <ChoiceSelect
                  aria-label={t("Strenuous course cap", "吃力课程上限")}
                  value={String(heavy)}
                  onValueChange={(v) => setHeavy(+v)}
                  className={control}
                  disabled={active}
                >
                  {[1, 2, 3, 4, 20].map((v) => (
                    <option key={v} value={String(v)}>
                      {v === 20 ? t("Balance only", "仅均衡负荷") : v}
                    </option>
                  ))}
                </ChoiceSelect>
              </label>
            )}
          </div>
          <div className="col-span-2 grid gap-1 border-t border-border pt-2 text-control">
            {(
              [
                [summer, setSummer, t("Include summer terms", "包含暑期")],
                [
                  forecast,
                  setForecast,
                  t("Preview unpublished terms", "预估未发布学期"),
                ],
                [
                  honors,
                  setHonors,
                  t("Include Honors options", "包含荣誉课程选项"),
                ],
              ] as const
            ).map(([value, change, label]) => (
              <label key={label} className="flex min-h-9 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 shrink-0 accent-primary"
                  checked={value}
                  onChange={(e) => change(e.target.checked)}
                />
                {label}
              </label>
            ))}
          </div>
          <Button
            disabled={!ok || active}
            className="col-span-2 min-h-11 w-full"
            type="submit"
          >
            <Iconify iconify="lucide:calendar-days" size={17} />
            {t("Preview schedule", "生成排课预览")}
          </Button>
        </fieldset>
        {active && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-meta">
            <span role="status">{busyLabel}</span>
            <Button type="button" variant="link" onClick={cancel}>
              {t("Cancel", "取消")}
            </Button>
          </div>
        )}
      </form>
      <section className="grid min-w-0 gap-3" aria-busy={active}>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h3
            className="m-0 scroll-mt-[calc(var(--app-header-height)+6rem)] text-card-title font-semibold tracking-tight outline-none"
            tabIndex={-1}
            ref={head}
          >
            {period(start)} –{" "}
            {period(planningHorizon(start, count, summer).at(-1)!)}
          </h3>
          {(n > 0 || matches.length > 0) && (
            <Button
              type="button"
              variant="link"
              className="px-0"
              disabled={active}
              onClick={() => {
                review.current?.focus({ preventScroll: true });
                review.current?.scrollIntoView({ block: "center" });
              }}
            >
              {t("Review and add", "复核后加入")}
              <Iconify iconify="lucide:arrow-down" size={16} />
            </Button>
          )}
        </div>
        {failure && (
          <p
            role="alert"
            className="m-0 rounded-md border-l-2 border-amber-600 bg-card p-3 text-control"
          >
            {failure === "catalog"
              ? t(
                  "No verified catalog publication is available. Retry later or inspect the rules.",
                  "当前没有可核验的完整目录批次。请稍后重试，或先查阅规则。",
                )
              : status === "idle" && current
                ? t(
                    "The plan, catalog or available space changed. Check the current plan and run again.",
                    "方案、目录或可用空间已改变。请检查方案并重新计算。",
                  )
                : t(
                    "Unable to finish the local search. Reduce the horizon or retry.",
                    "本地计算未能完成。请缩短规划期限或重试。",
                  )}
          </p>
        )}
        {job && !current && (
          <p role="status" className="m-0 text-meta text-muted-foreground">
            {t(
              "The inputs changed. Run again to refresh the preview.",
              "条件已改变，请重新生成预览。",
            )}
          </p>
        )}
        {!current || !preview ? (
          <div className="divide-y divide-border rounded-lg border border-border bg-card px-4">
            {[
              [
                t("Keep your current courses", "保留已有课程"),
                t(
                  "Uses the active plan. Completed work is kept. Registered and planned courses stay in place.",
                  "按当前方案计算，保留已修记录和已安排的课程。",
                ),
              ],
              [
                t("Check prerequisites first", "先看先修顺序"),
                t(
                  "Accounts for prerequisites, concurrent enrollment, exclusions and load caps. Permission, grades and residency need review.",
                  "检查先修、同修、互斥和负荷上限。许可、成绩和校内修读要求另行核对。",
                ),
              ],
              [
                t("Only published terms can be added", "只写入已发布学期"),
                t(
                  "Future previews reserve workload from the latest corresponding season. They do not contribute confirmed credits.",
                  "预测用最新同季开课情况估算负荷，不计入确定学分。",
                ),
              ],
              [
                t("Scope", "计算范围"),
                t(
                  "This version of one program. Other programs and university-wide requirements must be checked separately. The calculation runs on this device.",
                  "只计算所选项目的当前版本。其他项目和全校要求需另行核对，计算在本机完成。",
                ),
              ],
            ].map(([heading, body]) => (
              <div key={heading} className="grid gap-1 py-4">
                <strong className="text-control font-semibold">
                  {heading}
                </strong>
                <p className="m-0 text-control leading-relaxed text-muted-foreground">
                  {body}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <>
            {preview.blockedByExisting && (
              <p
                role="alert"
                className="m-0 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-control text-amber-950"
              >
                {t(
                  "A course already in the plan conflicts with a requirement. Review its term or prerequisites before adding this schedule.",
                  "已排课程与要求冲突。请先核对该课所在学期和先修条件，再加入本方案。",
                )}
              </p>
            )}
            <StudyPreview
              locale={locale}
              input={current.input}
              preview={preview}
            />
            {(n > 0 || matches.length > 0) && (
              <div
                ref={review}
                tabIndex={-1}
                className="grid min-w-0 gap-3 rounded-lg border border-border bg-card p-4 text-control"
              >
                {matches.length > 0 && (
                  <fieldset
                    data-match-options
                    className="m-0 grid min-w-0 gap-2 border-0 p-0"
                    disabled={active}
                  >
                    <legend className="font-semibold">
                      {t("Link existing courses", "关联已有课程")} ·{" "}
                      {links.length} / {matches.length}
                    </legend>
                    <p className="my-1 text-meta leading-relaxed text-muted-foreground">
                      {t(
                        "The preview considered these records. Select only the matches to count in your plan. Their status stays unchanged.",
                        "预览已考虑这些记录。仅勾选的关联会计入方案进度，修读状态保持不变。",
                      )}
                    </p>
                    <div className="grid max-h-64 divide-y divide-border overflow-y-auto rounded-md border border-border">
                      {matches.map((match) => (
                        <label
                          key={match.courseId}
                          className="flex cursor-pointer items-start gap-2 p-2.5 focus-within:bg-muted/60 hover:bg-muted/60"
                        >
                          <input
                            type="checkbox"
                            className="mt-1 size-4 shrink-0 accent-primary"
                            checked={selectedLinks.includes(match.courseId)}
                            onChange={(e) => {
                              setSelectedLinks(
                                e.target.checked
                                  ? [...selectedLinks, match.courseId]
                                  : selectedLinks.filter(
                                      (id) => id !== match.courseId,
                                    ),
                              );
                              setAcknowledge(false);
                            }}
                          />
                          <span className="grid min-w-0 gap-0.5 wrap-anywhere">
                            <span className="flex flex-wrap items-baseline gap-x-2">
                              <strong className="font-medium">
                                {match.code}
                              </strong>
                              <span className="text-meta text-muted-foreground">
                                {match.status === "completed"
                                  ? t("Completed", "已修")
                                  : match.status === "in-progress"
                                    ? t("In progress", "在修")
                                    : t("Planned", "计划中")}{" "}
                                · {semesterLabel(match.term, locale)}
                              </span>
                            </span>
                            <span className="text-meta text-muted-foreground">
                              {nodeTitle.get(match.path) ?? match.path}
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 shrink-0 accent-primary"
                    checked={copy}
                    disabled={active}
                    onChange={(e) => setCopy(e.target.checked)}
                  />
                  {t(
                    "Save as a separate plan and keep the original",
                    "保存为独立方案，保留原方案",
                  )}
                </label>
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 shrink-0 accent-primary"
                    checked={acknowledge}
                    disabled={active}
                    onChange={(e) => setAcknowledge(e.target.checked)}
                  />
                  {t(
                    "I reviewed the conditions. This adds draft courses only and does not enroll me or certify graduation.",
                    "我已查看限制条件。仅加入计划，不会选课注册或确认毕业资格。",
                  )}
                </label>
                <Button
                  disabled={active || !canSave || !acknowledge}
                  className="h-auto min-h-11 w-full whitespace-normal"
                  onClick={() => void accept()}
                >
                  {n > 0
                    ? copy
                      ? t(
                          "Create plan with " +
                            n +
                            (n === 1
                              ? " proposed course"
                              : " proposed courses"),
                          "新建方案并加入 " + n + " 门课",
                        )
                      : t(
                          "Add " +
                            n +
                            (n === 1 ? " course" : " courses") +
                            " to current plan",
                          "向当前方案加入 " + n + " 门课",
                        )
                    : copy
                      ? t(
                          "Create plan with selected links",
                          "新建方案并关联所选课程",
                        )
                      : t("Link selected courses", "关联所选课程")}
                  {n > 0 && links.length > 0
                    ? t(
                        " · link " + links.length,
                        " · 关联 " + links.length + " 门",
                      )
                    : ""}
                </Button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
