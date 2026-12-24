"use client";
import { Checkbox } from "@/components/ui/checkbox";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { text, type Locale, localizedCampus } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { resolveStudyCampuses } from "@/lib/planning/study-campus-choice";
import {
  previewStudy,
  replayDraftMove,
  type DraftMove,
} from "@/lib/planning/study-draft-move";
import {
  rememberStudy,
  studyPlanStamp,
  recalledStudy,
  forgetStudy,
  markActiveStudy,
} from "@/lib/planning/study-session";
import { StudySettings } from "./study-settings";
import { StudyCourseLinks } from "./study-course-links";
import { initialPace, parsePace } from "./study-pace";
import {
  initialStudy,
  studyRequest,
  editedStudyGoal,
} from "@/lib/planning/study-settings";
import { loadStudyCatalog } from "@/lib/planning/study-catalog";
import { loadSequence } from "@/lib/planning/reference-solver-sequence";
import { Iconify } from "@/components/ui/icons";
import type { Plan } from "@/lib/planning/model";
import { browserUuid } from "@/lib/uuid";
import { semesterLabel } from "@/lib/planning/workspace";
import type { RefTree } from "@/lib/planning/reference-model";
import {
  applyReferenceSchedule,
  readyProposal,
  studySnapshot,
  periodLabel,
  type StudyPlan,
  type StudyInput,
} from "@/lib/planning/reference-solver";
import { runStudyWorker } from "./study-worker-client";
import { StudyPreview } from "./study-preview";
import { recordedHours } from "@/lib/planning/reference-profile";

type Props = {
  scope: string;
  visible: boolean;
  locale: Locale;
  plan: Plan;
  tree: RefTree;
  updateGoal: (p: Plan) => void;
  save: (p: Plan, copy: boolean, title: string) => void;
};
type Job = {
  move?: DraftMove;
  restored?: boolean;
  id: string;
  input: StudyInput;
  preview: StudyPlan;
};
export function StudyBuilder({
  locale,
  plan,
  tree,
  save,
  updateGoal,
  scope,
  visible,
}: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [draft] = useState(() => recalledStudy(scope, plan, tree));
  const [useSequence, setUseSequence] = useState(!!draft?.preview.sequence);
  const [form, setForm] = useState(
    () => draft?.form ?? initialStudy(plan, new Date(), tree),
  );
  const [pace, setPace] = useState(draft?.pace ?? initialPace);
  const { start, campus } = form;
  const recorded = recordedHours(plan, start);
  const {
    request,
    plan: effectivePlan,
    changedBoard,
    custom,
    pending,
  } = useMemo(
    () =>
      resolveStudyCampuses(
        plan,
        form,
        studyRequest(tree, form, parsePace(pace), recorded),
      ),
    [plan, form, tree, pace, recorded],
  );
  const [drafts, setDrafts] = useState(draft?.drafts ?? false);
  const [job, setJob] = useState<Job | null>(null);
  const [status, setStatus] = useState<
    "idle" | "loading" | "solving" | "saving" | "restoring"
  >(draft ? "restoring" : "idle");
  const [failure, setFailure] = useState("");
  const controller = useRef<AbortController | null>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const [separate, setCopy] = useState(draft?.copy ?? true);
  const [cached, setCached] = useState<boolean | null>(null);
  const [selectedLinks, setSelectedLinks] = useState<string[]>(
    draft?.links ?? [],
  );
  const [acknowledge, setAcknowledge] = useState(false);
  const boardStamp = useMemo(() => studyPlanStamp(plan), [plan]);
  function identity(value: typeof request) {
    return JSON.stringify([
      tree.version.treeId,
      useSequence,
      campus,
      value,
      boardStamp,
      form.campusChoices,
    ]);
  }
  const id = identity(request);
  const current = !pending && job?.id === id ? job : null;
  const move = current?.move;
  const copy = separate || changedBoard || drafts || !!move;
  // Only on opening this version. A recalculation always goes through generate().
  const [initial] = useState(() => ({
    original: plan,
    id,
    tree,
    request,
    campus,
    plan: effectivePlan,
    pending,
  }));
  useEffect(() => {
    if (!draft) return;
    const c = new AbortController();
    controller.current = c;
    async function restore() {
      try {
        const { tree, request, campus, plan, id, pending } = initial;
        if (!request || pending) throw Error("changed");
        const fresh = await loadStudyCatalog(
          tree,
          campus,
          request.compare,
          AbortSignal.any([c.signal, AbortSignal.timeout(45000)]),
        );
        if (c.signal.aborted || !draft) return;
        const input = replayDraftMove(
          {
            tree,
            plan,
            ...fresh,
            options: request.options,
          },
          draft.move,
          initial.original,
        );
        if (draft.preview.sequence)
          input.sequence = await loadSequence(input, c.signal);
        if (c.signal.aborted) return;
        if (
          input.catalog.publication !== draft.preview.publication ||
          studySnapshot(input) !== draft.preview.key
        )
          throw Error("changed");
        if (draft.move) setDrafts(true);
        setJob({
          id,
          input,
          preview: draft.preview,
          move: draft.move,
          restored: true,
        });
      } catch (error) {
        if (!c.signal.aborted)
          setFailure(
            error instanceof Error && error.message === "changed"
              ? "changed"
              : "catalog",
          );
      } finally {
        if (controller.current === c) setStatus("idle");
      }
    }
    void restore();
    return () => c.abort();
  }, [initial, draft]);
  useEffect(() => {
    if (!current) return;
    const ok = rememberStudy(scope, plan, tree, {
      form,
      pace,
      preview: current.preview,
      move: current.move,
      copy,
      drafts,
      links: selectedLinks,
    });
    queueMicrotask(() => setCached(ok));
  }, [scope, plan, tree, form, pace, current, copy, drafts, selectedLinks]);
  useEffect(() => {
    if (!visible || !cached || !current) return;
    return markActiveStudy(scope, tree);
  }, [scope, tree, visible, cached, current]);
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
  const canSave = (!move || drafts) && (n > 0 || links.length > 0);
  const updatedGoal =
    !pending &&
    !changedBoard &&
    !custom &&
    request &&
    editedStudyGoal(plan, tree, request.options, campus);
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
  async function generate(mode: "auto" | "original" | "later" = "auto") {
    if (active || !request || pending) return;
    const c = begin();
    setStatus("loading");
    setCached(null);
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
      const input: StudyInput = {
        tree,
        plan: effectivePlan,
        ...fresh,
        options: request.options,
      };
      if (useSequence) input.sequence = await loadSequence(input, c.signal);
      if (c.signal.aborted) return;
      const run = (trial: StudyInput) => runStudyWorker(trial, c.signal);
      const result: Omit<Job, "id"> =
        mode === "original"
          ? { input, preview: await run(input) }
          : await previewStudy(input, run, plan, mode === "auto");
      if (c.signal.aborted) return;
      setDrafts(!!result.move);
      setJob({ id, ...result });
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
    const { request: fresh } = resolveStudyCampuses(
      plan,
      form,
      studyRequest(tree, form, parsePace(trial), recorded),
    );
    if (
      !fresh ||
      JSON.stringify(fresh.options) !== JSON.stringify(input.options)
    )
      return;
    setSelectedLinks([]);
    setDrafts(!!move);
    setCopy(true);
    setAcknowledge(false);
    setFailure("");
    setPace(trial);
    setJob({
      id: identity(fresh),
      move,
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
      const checked = replayDraftMove(
        { ...current.input, ...fresh, tree, plan: effectivePlan },
        move,
        plan,
      );
      if (useSequence) checked.sequence = await loadSequence(checked, c.signal);
      if (c.signal.aborted) return;
      const next = applyReferenceSchedule(
        checked,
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
    status === "restoring"
      ? t("Checking your saved preview…", "正在核对上次预览…")
      : status === "loading"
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
        {current && cached !== null && (
          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-[var(--subtle-surface)] px-3 py-1 text-meta">
            <span
              role="status"
              className="flex min-w-0 flex-auto items-center gap-1.5"
              data-study-saved={cached ? "" : undefined}
              data-study-restored={current.restored ? "" : undefined}
            >
              <Iconify
                iconify={cached ? "lucide:history" : "lucide:alert-triangle"}
                size={16}
                className="shrink-0"
              />
              {!cached
                ? t(
                    "Tab storage unavailable. Refreshing will lose this preview.",
                    "暂存空间不可用，刷新会丢失预览。",
                  )
                : current.restored
                  ? t(
                      "Preview restored · review before saving",
                      "已恢复预览 · 保存前请重新确认",
                    )
                  : t("Preview saved in this tab", "预览已暂存于当前标签页")}
            </span>
            <Button
              type="button"
              variant="link"
              className="min-h-10 px-0"
              onClick={showPreview}
            >
              {t("View results", "查看结果")}
            </Button>
            <Button
              type="button"
              disabled={active}
              variant="ghost"
              className="min-h-10 px-1"
              onClick={() => {
                forgetStudy(scope, tree);
                setJob(null);
                setAcknowledge(false);
                setFailure("");
                setCached(null);
              }}
            >
              {t("Clear preview", "清除预览")}
            </Button>
          </div>
        )}
        <fieldset className="m-0 grid min-w-0 border-0 p-0" disabled={active}>
          <StudySettings
            locale={locale}
            plan={plan}
            tree={tree}
            value={form}
            onChange={(next) => {
              setForm(next);
              setAcknowledge(false);
            }}
            pace={pace}
            onPace={(next) => {
              setPace(next);
              setAcknowledge(false);
            }}
            recorded={recorded}
            active={active}
            invalid={!request}
          />
          <label className="mt-3 flex min-h-11 items-start gap-2 py-1 text-control">
            <Checkbox
              checked={useSequence}
              disabled={active}
              className="mt-1"
              onCheckedChange={(value) => {
                setUseSequence(value === true);
                setAcknowledge(false);
              }}
            />
            <span className="grid gap-1">
              {t("Use reviewed course order", "参考已审核的课程顺序")}
              <span className="text-meta text-muted-foreground">
                {t(
                  "Use public examples to break timing ties. If none match, keep the usual order.",
                  "排课条件相同时参考公开样例。没有匹配的样例时保留原顺序。",
                )}
              </span>
            </span>
          </label>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-meta text-muted-foreground">
              {pending
                ? t(
                    "Choose the term campuses above first.",
                    "请先核对上方学期校区。",
                  )
                : t(
                    "Previews stay in this tab until you close it.",
                    "预览暂存在当前标签页，刷新后可继续。",
                  )}
            </span>
            <Button
              disabled={!request || active || pending > 0}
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
            {failure === "changed"
              ? t(
                  "Catalog or settings changed. Generate a fresh preview.",
                  "目录或条件已更新，请重新生成预览。",
                )
              : failure === "catalog" && !current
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
            {!move && goalControl}
            {move && (
              <div
                data-study-draft-move={move.visit ? "visit" : "later"}
                role="status"
                className="grid min-w-0 gap-2 rounded-md border border-border bg-card p-3 text-control"
              >
                <strong className="font-medium wrap-anywhere">
                  {move.visit
                    ? t(
                        "Cross-campus draft · approval pending",
                        "跨校修读 · 待确认",
                      )
                    : t("Proposed draft move", "建议延后修读")}{" "}
                  · {move.code} · {period(move.from)}{" "}
                  {move.visit
                    ? "· " +
                      localizedCampus(campus, locale) +
                      " → " +
                      localizedCampus("COL", locale) +
                      " (COL)"
                    : "→ " + period(move.to)}
                </strong>
                <p className="m-0 leading-relaxed">
                  {move.visit
                    ? t(
                        "Only this course moves to Columbus. Your home campus stays the same. Columbus accounts for less than half the projected hours. Check the offering, travel, 30 post-high-school credits, OSU GPA of at least 2.0 and permission with your advisor. Saving creates a separate plan.",
                        "仅这门课暂排在哥伦布，学籍校区不变。主校学分预计少于本学期的一半。请和顾问核对开课、通勤、高中毕业后取得的 30 学分、OSU 累计 GPA 是否达到 2.0 及选课许可。保存时只会另存新方案。",
                      )
                    : t(
                        "The original campus has no matching offering in the same season. This preview moves one draft to make room for prerequisites. The new term is an estimate. Saving creates a separate plan and keeps your original unchanged.",
                        "原校区的同季目录未列出这门课，无法估算该学期的负荷。预览将这一门草稿移到后续学期，为先修课留出位置。开课仍需确认。保存时只会另存新方案，原方案保持不变。",
                      )}
                </p>
                <div className="flex flex-wrap gap-2">
                  {move.visit && (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-auto min-h-11 whitespace-normal"
                      disabled={active}
                      onClick={() => void generate("later")}
                    >
                      {t("Try a later term", "改为延后修读")}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    className="h-auto min-h-11 whitespace-normal"
                    disabled={active}
                    onClick={() => void generate("original")}
                  >
                    {t("Check original plan", "按原方案重新核对")}
                  </Button>
                </div>
              </div>
            )}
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
                  <StudyCourseLinks
                    locale={locale}
                    matches={matches}
                    selected={selectedLinks}
                    copy={copy}
                    disabled={active}
                    nodes={tree.nodes}
                    onChange={(ids) => {
                      setSelectedLinks(ids);
                      setAcknowledge(false);
                    }}
                  />
                )}
                {(changedBoard || custom) && (
                  <p className="m-0 text-meta font-medium text-primary">
                    {changedBoard
                      ? t(
                          "Only the new plan will use the changed campuses. Recheck sections in those terms.",
                          "仅在新方案中更改校区，改动学期需重新选择班次。",
                        )
                      : t(
                          "Using your term campuses. Check the route again for future schedules.",
                          "本次按所选学期校区排课。下次排课时请复核路线。",
                        )}
                  </p>
                )}
                {!custom && current.input.options.degree && (
                  <p className="m-0 text-meta text-muted-foreground">
                    {t(
                      "The plan remembers your dates, campus route and degree options. Difficulty and interests stay in this preview.",
                      "方案会记住起止学期、校区和学位选项。偏科与兴趣只用于当次预览。",
                    )}
                  </p>
                )}
                {tentative > 0 && (
                  <label className="flex items-start gap-2 rounded-md bg-[var(--subtle-surface)] p-3">
                    <Checkbox
                      className="mt-1"
                      checked={drafts}
                      disabled={active || !!move}
                      onCheckedChange={(nextChecked) => {
                        setDrafts(nextChecked);
                        setAcknowledge(false);
                        if (nextChecked) setCopy(true);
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
                  <Checkbox
                    className="mt-0.5"
                    checked={copy}
                    disabled={active || drafts || changedBoard || !!move}
                    onCheckedChange={(nextChecked) => {
                      setCopy(nextChecked);
                      setAcknowledge(false);
                    }}
                  />
                  {t(
                    "Save as a separate plan and keep the original",
                    "保存为独立方案，保留原方案",
                  )}
                </label>
                <label className="flex items-start gap-2">
                  <Checkbox
                    className="mt-0.5"
                    checked={acknowledge}
                    disabled={active || !canSave}
                    onCheckedChange={setAcknowledge}
                  />
                  {move?.visit
                    ? t(
                        "I reviewed the Columbus visit for " +
                          move.code +
                          " and the other drafts. Save a separate plan only. This does not register classes or certify graduation.",
                        "我已核对将 " +
                          move.code +
                          " 暂排到哥伦布跨校修读及其余草稿的建议。仅另存方案，不会选课注册或确认毕业资格。",
                      )
                    : move
                      ? t(
                          "I reviewed the move of " +
                            move.code +
                            " to " +
                            period(move.to) +
                            " and the other drafts. Save a separate plan only. This does not register classes or certify graduation.",
                          "我已核对将 " +
                            move.code +
                            " 暂排到 " +
                            period(move.to) +
                            " 及其余草稿的建议。仅另存方案，不会选课注册或确认毕业资格。",
                        )
                      : t(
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
