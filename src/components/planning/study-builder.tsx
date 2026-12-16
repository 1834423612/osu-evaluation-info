"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { text, type Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { StudySettings } from "./study-settings";
import { initialPace, parsePace } from "./study-pace";
import {
  initialStudy,
  studyRequest,
  editedStudyGoal,
} from "@/lib/planning/study-settings";
import { loadStudyCatalog } from "@/lib/planning/study-catalog";
import { Iconify } from "@/components/ui/icons";
import type { Plan } from "@/lib/planning/model";
import { browserUuid } from "@/lib/uuid";
import { semesterLabel } from "@/lib/planning/workspace";
import type { RefTree } from "@/lib/planning/reference-model";
import {
  applyReferenceSchedule,
  readyProposal,
  periodLabel,
  type StudyPlan,
  type StudyInput,
} from "@/lib/planning/reference-solver";
import { runStudyWorker } from "./study-worker-client";
import { StudyPreview } from "./study-preview";
import { recordedHours } from "@/lib/planning/reference-profile";

type Props = {
  locale: Locale;
  plan: Plan;
  tree: RefTree;
  updateGoal: (p: Plan) => void;
  save: (p: Plan, copy: boolean, title: string) => void;
};
type Job = { id: string; input: StudyInput; preview: StudyPlan };
export function StudyBuilder({ locale, plan, tree, save, updateGoal }: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [form, setForm] = useState(() => initialStudy(plan, new Date(), tree));
  const [pace, setPace] = useState(initialPace);
  const { start, campus } = form;
  const recorded = recordedHours(plan, start);
  const request = studyRequest(tree, form, parsePace(pace), recorded);
  const [drafts, setDrafts] = useState(false);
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
  const id = JSON.stringify([tree.version.treeId, campus, request, plan]);
  const current = job?.id === id ? job : null;
  const period = (v: string) => semesterLabel(periodLabel(v), locale);
  const active = status !== "idle";
  const preview = current?.preview;
  const readyPicks = preview && !preview.blockedByExisting ? preview.picks : [];
  const exact = readyPicks.filter(readyProposal).length;
  const tentative =
    current?.input.options.degree || current?.input.options.campusPlan
      ? readyPicks.length - exact
      : 0;
  const n = exact + (drafts ? tentative : 0);
  const matches =
    preview && !preview.blockedByExisting
      ? preview.matches.filter((m) => !m.linked)
      : [];
  const links = matches.filter((m) => selectedLinks.includes(m.courseId));
  const canSave = n > 0 || links.length > 0;
  const updatedGoal =
    request && editedStudyGoal(plan, tree, request.options, campus);
  const goalControl = updatedGoal && (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
      <p className="m-0 max-w-prose flex-[1_1_18rem] text-meta text-muted-foreground">
        {t(
          "Save dates, campus route and degree settings without changing courses. Workload preferences, interests and manually entered prior credits stay in this preview.",
          "只更新起止学期、校区路线和学位设置，保留所有课程。偏科、兴趣和手填的已修学分只用于当次预览。",
        )}
      </p>
      <Button
        type="button"
        className="min-h-11 w-full @min-[600px]/ref:w-auto"
        variant="outline"
        disabled={active}
        onClick={() => {
          setJob(null);
          setFailure("");
          setAcknowledge(false);
          updateGoal(updatedGoal);
        }}
      >
        <Iconify iconify="lucide:save" size={16} />
        {t("Save goal only", "仅保存目标")}
      </Button>
    </div>
  );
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
  function showPreview() {
    requestAnimationFrame(() => {
      if (!head.current?.getClientRects().length) return;
      head.current.focus({ preventScroll: true });
      head.current?.scrollIntoView({ block: "start" });
    });
  }
  async function generate() {
    if (active || !request) return;
    const c = begin();
    setStatus("loading");
    setJob(null);
    setSelectedLinks([]);
    setDrafts(false);
    setCopy(true);
    setAcknowledge(false);
    try {
      const fresh = await loadStudyCatalog(
        tree,
        campus,
        request.compare,
        AbortSignal.any([c.signal, AbortSignal.timeout(45000)]),
      );
      if (c.signal.aborted) return;
      setStatus("solving");
      const input = { tree, plan, ...fresh, options: request.options };
      const preview = await runStudyWorker(input, c.signal);
      if (c.signal.aborted) return;
      setJob({ id, input, preview });
      showPreview();
    } catch (e) {
      if (!c.signal.aborted)
        setFailure(e instanceof Error ? e.message : "unavailable");
    } finally {
      if (controller.current === c) setStatus("idle");
    }
  }
  function switchPreview(next: Job["preview"], input: StudyInput) {
    if (active || !current || !request || next.blockedByExisting) return;
    const trial = { ...pace, maxHeavy: 20 };
    const fresh = studyRequest(tree, form, parsePace(trial), recorded);
    if (
      !fresh ||
      JSON.stringify(fresh.options) !== JSON.stringify(input.options)
    )
      return;
    setSelectedLinks([]);
    setDrafts(false);
    setCopy(true);
    setAcknowledge(false);
    setFailure("");
    setPace(trial);
    setJob({
      id: JSON.stringify([tree.version.treeId, campus, fresh, plan]),
      input,
      preview: next,
    });
    showPreview();
  }
  async function accept() {
    if (
      !request ||
      !current ||
      !canSave ||
      active ||
      !acknowledge ||
      (drafts && !copy)
    )
      return;
    const c = begin();
    setStatus("saving");
    try {
      const fresh = await loadStudyCatalog(
        tree,
        campus,
        request.compare,
        AbortSignal.any([c.signal, AbortSignal.timeout(45000)]),
      );
      if (c.signal.aborted) return;
      const next = applyReferenceSchedule(
        { ...current.input, ...fresh, plan },
        current.preview,
        browserUuid,
        { acknowledge, links, drafts },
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
        showPreview();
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
  return (
    <div
      data-telemetry-private=""
      className="rr-block grid min-w-0 items-start gap-5"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void generate();
        }}
        className="min-w-0 rounded-lg border border-border bg-card p-3 @min-[540px]/ref:p-4"
      >
        <fieldset className="m-0 grid min-w-0 border-0 p-0" disabled={active}>
          <StudySettings
            locale={locale}
            plan={plan}
            tree={tree}
            value={form}
            onChange={setForm}
            pace={pace}
            onPace={setPace}
            recorded={recorded}
            active={active}
            invalid={!request}
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-meta text-muted-foreground">
              {t(
                "Preview privately on this device. Save only what you choose.",
                "本机预览，不改动现有方案。查看后再决定是否保存。",
              )}
            </span>
            <Button
              disabled={!request || active}
              className="min-h-11 w-full @min-[600px]/ref:w-auto"
              type="submit"
            >
              <Iconify iconify="lucide:calendar-days" size={17} />
              {t("Preview schedule", "生成排课预览")}
            </Button>
          </div>
          {!current && goalControl && <div className="mt-3">{goalControl}</div>}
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
        {(current || failure) && (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h3
              className="m-0 scroll-mt-[calc(var(--app-header-height)+6rem)] text-card-title font-semibold tracking-tight outline-none"
              tabIndex={-1}
              ref={head}
            >
              {period(start)} – {period(form.graduation)}
            </h3>
            {(n > 0 || tentative > 0 || matches.length > 0) && (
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
        )}
        {failure && (
          <p
            role="alert"
            className="m-0 rounded-md border-l-2 border-amber-600 bg-card p-3 text-control"
          >
            {failure === "catalog" && !current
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
        {current && preview && (
          <>
            {goalControl}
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
              active={active}
              onUncap={switchPreview}
            />
            {(n > 0 || tentative > 0 || matches.length > 0) && (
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
                            disabled={active}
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
                {current.input.options.degree && (
                  <p className="m-0 text-meta text-muted-foreground">
                    {t(
                      "The plan remembers your dates, campus route and degree options. Difficulty and interests stay in this preview.",
                      "方案会记住起止学期、校区和学位选项。偏科与兴趣只用于当次预览。",
                    )}
                  </p>
                )}
                {tentative > 0 && (
                  <label className="flex items-start gap-2 rounded-md bg-[var(--subtle-surface)] p-3">
                    <input
                      type="checkbox"
                      className="mt-1 size-4 shrink-0 accent-primary"
                      checked={drafts}
                      disabled={active}
                      onChange={(e) => {
                        setDrafts(e.target.checked);
                        setAcknowledge(false);
                        if (e.target.checked) setCopy(true);
                      }}
                    />
                    <span className="grid gap-1">
                      <strong className="font-medium">
                        {t(
                          "Include " +
                            tentative +
                            " tentative courses in a separate plan",
                          "另存方案时一并保留 " + tentative + " 门待确认课程",
                        )}
                      </strong>
                      <span className="text-meta text-muted-foreground">
                        {t(
                          "Forecasts and conditional choices stay unlinked and carry no confirmed credit. Check the new catalog when it’s published.",
                          "预测与有条件的课程仅作草稿，不关联专业要求，不写入确定学分。开课信息公布后请再确认。",
                        )}
                      </span>
                    </span>
                  </label>
                )}
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 shrink-0 accent-primary"
                    checked={copy}
                    disabled={active || drafts}
                    onChange={(e) => {
                      setCopy(e.target.checked);
                      setAcknowledge(false);
                    }}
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
                    disabled={active || !canSave}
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
                  {!canSave
                    ? tentative
                      ? t(
                          "Select “Include " +
                            tentative +
                            " tentative courses” first",
                          "请先勾选保留 " + tentative + " 门待确认课程",
                        )
                      : t(
                          "Select an existing course to link",
                          "请先勾选要关联的已有课程",
                        )
                    : n > 0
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
