"use client";
import { resultCache, resultKey } from "@/lib/planning/study-result-cache";
import { useResultNavigation } from "./study-result-tabs";
import { readStudyView, rememberStudyView } from "@/lib/planning/study-display";
import { studyFeatures, studyActions } from "@/lib/planning/study-features";
import { assessStudy } from "@/lib/planning/study-assessment";
import { Checkbox } from "@/components/ui/checkbox";
import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { text, type Locale, localizedCampus } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { resolveStudyCampuses } from "@/lib/planning/study-campus-choice";
import {
  previewStudy,
  replayDraftMove,
  type StudyJob,
} from "@/lib/planning/study-draft-move";
import {
  openStudySession,
  studyPlanStamp,
  studyChoicesStamp,
  studyStamp,
  markActiveStudy,
  type SaveStudyPlan,
} from "@/lib/planning/study-session";
import { StudySettings } from "./study-settings";
import { transitionBlock } from "@/lib/planning/transition-policy";
import {
  StudyConflict,
  adjustStudy,
  updateEdits,
  type StudyEdit,
} from "@/lib/planning/study-adjustments";
import type { TryStudyEdit } from "./study-choices";
import { homeFor } from "@/lib/planning/study-campus";
import { automaticMatches } from "@/lib/planning/study-save";
import { StudyCourseLinks } from "./study-course-links";
import { initialPace, parsePace } from "./study-pace";
import {
  initialStudy,
  studyRequest,
  editedStudyGoal,
} from "@/lib/planning/study-settings";
import {
  loadStudyCatalog,
  loadStudyHistory,
  loadSeasonHistory,
} from "@/lib/planning/study-catalog";
import { fetchOfferingHistory } from "@/lib/history/offerings-client";
import { loadSequence } from "@/lib/planning/reference-solver-sequence";
import { Iconify } from "@/components/ui/icons";
import type { Plan } from "@/lib/planning/model";
import { browserUuid } from "@/lib/uuid";
import { semesterLabel } from "@/lib/planning/workspace";
import type { RefTree } from "@/lib/planning/reference-model";
import {
  applyReferenceSchedule,
  studySnapshot,
  readyProposal,
  periodLabel,
  type StudyInput,
} from "@/lib/planning/reference-solver";
import { runStudyWorker, runStudyComparison } from "./study-worker-client";
import {
  scenarioId,
  selectScenario,
  type StudyPortfolio,
} from "@/lib/planning/study-portfolio";
import { diffPlans, type StudyDiff } from "@/lib/planning/study-diff";
import { StudySections } from "./study-sections";
import { studySectionServices } from "./study-section-services";
import {
  recheckStudySections,
  sectionPortfolio,
  type StudySectionCheck,
} from "@/lib/planning/study-section-bridge";
import { StudyPreview } from "./study-preview";
import { recordedHours } from "@/lib/planning/reference-profile";

async function refreshEvidence(input: StudyInput, signal: AbortSignal) {
  const [history, offeringHistory] = await Promise.all([
    loadStudyHistory(input, signal),
    loadSeasonHistory(input, signal, fetchOfferingHistory),
  ]);
  signal.throwIfAborted();
  input.history = history;
  input.offeringHistory = offeringHistory;
}

type Props = {
  scope: string;
  visible: boolean;
  locale: Locale;
  plan: Plan;
  tree: RefTree;
  updateGoal: (p: Plan) => void;
  save: SaveStudyPlan;
};
type Job = StudyJob & {
  sections?: StudySectionCheck;
  portfolio?: StudyPortfolio;
  changed?: StudyDiff;
  unavailable?: boolean;
  uncap?: boolean;
  riskRemaining?: number;
  unapplied?: boolean;
  restored?: boolean;
  reused?: boolean;
  sourceKey?: string;
  id: string;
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
  const [session] = useState(() => openStudySession(scope, plan, tree));
  const navigation = useResultNavigation();
  const draft = session.draft;
  const [optionId, setOptionId] = useState(draft?.optionId);
  const [conflict, setConflict] = useState(false);
  const saving = useRef(false);
  const [edits, setEdits] = useState<StudyEdit[]>(draft?.adjustments ?? []);
  const [history, setHistory] = useState<
    { job: Job; edits: StudyEdit[]; optionId?: string }[]
  >([]);
  const [useSequence, setUseSequence] = useState(draft?.useSequence ?? false);
  const [remember, setRemember] = useState(!!draft);
  const [mode, setMode] = useState<"auto" | "later" | null>(
    draft?.mode ?? null,
  );
  const [runNumber, rerun] = useState(0);
  const scrollNext = useRef(false);
  const [form, setForm] = useState(
    () => draft?.form ?? initialStudy(plan, new Date(), tree),
  );
  const [pace, setPace] = useState(draft?.pace ?? initialPace);
  const { start, campus } = form;
  const actions = studyActions(studyFeatures, {
    visitMode: form.visitMode,
    optionId,
  });
  const recorded = recordedHours(plan, start);
  const blockedTransfer = transitionBlock(
    plan,
    tree.program,
    !!form.exploration ||
      form.entryPath === "current_osu" ||
      form.entryPath === "external_transfer",
  );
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
        blockedTransfer
          ? null
          : studyRequest(tree, form, parsePace(pace), recorded),
      ),
    [plan, form, tree, pace, recorded, blockedTransfer],
  );
  const [publishedOnly, setPublishedOnly] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [status, setStatus] = useState<
    "idle" | "loading" | "solving" | "comparing" | "saving"
  >("idle");
  const [failure, setFailure] = useState("");
  const controller = useRef<AbortController | null>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const settings = useRef<HTMLFormElement>(null);
  // The last pane highlights the shortcut. Moving the form below a newly
  // computed schedule would displace the field the student is editing.
  const [pane, setPane] = useState(() =>
    readStudyView("studyPane", draft?.mode ? "schedule" : "settings"),
  );
  const [folded, setFolded] = useState(false);
  const [editingField, setEditingField] = useState(false);
  const fieldsId = useId();
  function editSettings() {
    // Settle the toolbar before positioning the form. A recalculation
    // temporarily removes the result slide while the field is focused.
    resultSection.current?.dispatchEvent(new Event("reveal-plan-tools"));
    setFolded(false);
    rememberStudyView("studyPane", "settings");
    setPane("settings");
    requestAnimationFrame(() => {
      settings.current?.focus({ preventScroll: true });
      settings.current?.scrollIntoView({ block: "start" });
    });
  }
  const [separate, setCopy] = useState(true);
  const [cached, setCached] = useState<boolean | null>(null);
  const [selectedLinks, setSelectedLinks] = useState<string[] | null>(null);
  const [checkingSections, setCheckingSections] = useState(false);
  const [acknowledge, setAcknowledge] = useState(false);
  const boardStamp = useMemo(() => studyPlanStamp(plan), [plan]);
  const resultsCache = useMemo(
    () => resultCache(scope, tree, boardStamp),
    [scope, tree, boardStamp],
  );
  const inputId = JSON.stringify([
    scope,
    useMemo(() => studyStamp(tree), [tree]),
    form,
    pace,
    useSequence,
    mode,
    boardStamp,
  ]);
  const id = inputId + ":" + runNumber;
  const current = visible && !pending && job?.id === id ? job : null;
  // A program can reopen without first taking the user through its form.
  // Invalidate at the change, before the debounced request (including A → B → A).
  const lastId = useRef(inputId);
  useLayoutEffect(() => {
    if (
      inputId !== lastId.current ||
      conflict ||
      current?.uncap ||
      current?.unapplied
    )
      resultsCache.drop();
    lastId.current = inputId;
  }, [inputId, conflict, current?.uncap, current?.unapplied, resultsCache]);
  function sourceKey(input: StudyInput) {
    return resultKey(input, [
      boardStamp,
      mode,
      form,
      pace,
      useSequence,
      studyFeatures,
    ]);
  }
  useEffect(() => {
    if (
      !current?.sourceKey ||
      current.uncap ||
      current.unapplied ||
      conflict ||
      current.reused ||
      session.changed()
    )
      return;
    resultsCache.write(
      studyChoicesStamp([current.sourceKey, edits, optionId]),
      current,
    );
  }, [current, edits, optionId, resultsCache, conflict, session]);
  const move = current?.move;
  const explicitDraft = current?.input.options.adjustments?.some(
    (e) => e.kind === "draft",
  );
  useEffect(() => session.watch(() => setConflict(true)), [session]);
  useEffect(() => {
    if (!remember || !visible || conflict) return;
    let alive = true;
    void session
      .remember(plan, {
        adjustments: edits.length ? edits : undefined,
        form,
        pace,
        useSequence,
        mode,
        optionId,
      })
      .then((result) => {
        if (!alive) return;
        if (result === "conflict") setConflict(true);
        else setCached(result === "saved");
      });
    return () => {
      alive = false;
    };
  }, [
    session,
    plan,
    form,
    pace,
    useSequence,
    mode,
    remember,
    visible,
    edits,
    optionId,
    conflict,
  ]);
  useEffect(() => {
    if (!visible || !remember || !cached) return;
    return markActiveStudy(scope, tree);
  }, [scope, tree, visible, cached, remember]);
  const period = (v: string) => semesterLabel(periodLabel(v), locale);
  const shortPeriod = (term: string) => {
    const year = term.slice(1, 3);
    return term.endsWith("8")
      ? t("AU" + year, year + "秋")
      : term.endsWith("2")
        ? t("SP" + year, year + "春")
        : t("SU" + year, year + "夏");
  };
  const [resetting, setResetting] = useState(false);
  const active = resetting || status !== "idle";
  const [background, setBackground] = useState(false);
  const inputsBusy =
    resetting || status === "saving" || (active && !background);
  const preview = current?.preview;
  const readyPicks = preview && !preview.blockedByExisting ? preview.picks : [];
  const exact = readyPicks.filter(readyProposal).length;
  const tentative =
    current?.input.options.degree || current?.input.options.campusPlan
      ? readyPicks.length - exact
      : 0;
  const drafts = tentative > 0 && (!publishedOnly || !!move || !exact);
  const copy = separate || changedBoard || drafts || !!move;
  const n = exact + (drafts ? tentative : 0);
  const matches =
    preview && !preview.blockedByExisting
      ? preview.matches.filter((m) => !m.linked)
      : [];
  const automatic = automaticMatches(matches, tree);
  const selected = selectedLinks ?? automatic;
  const links = matches.filter((m) => selected.includes(m.courseId));
  const applyMode = useMemo(
    () => current && assessStudy(current.input, current.preview).apply,
    [current],
  );
  const canSave =
    actions.apply &&
    !checkingSections &&
    !conflict &&
    !current?.unapplied &&
    (applyMode === "ready" || applyMode === "acknowledge") &&
    (n > 0 || links.length > 0);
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
          "Save dates, campus route and degree settings without changing courses. Your preferences and manual credit entry stay on this device.",
          "只更新起止学期、校区路线和学位设置，保留所有课程。偏科、兴趣和手填的已修学分仅保存在此设备。",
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
          setMode(null);
          updateGoal(updatedGoal);
        }}
      >
        <Iconify iconify="lucide:save" size={16} />
        {t("Save goal only", "仅保存目标")}
      </Button>
    </div>
  );
  const review = useRef<HTMLDivElement>(null);
  const resultSection = useRef<HTMLElement>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const saveSummaryId = useId();
  useLayoutEffect(
    () => () => {
      controller.current?.abort();
    },
    [id, visible],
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
    scrollNext.current = false;
    if (status === "saving") setAcknowledge(false);
    else if (!current) setMode(null);
    setStatus("idle");
  }
  function showPreview() {
    setFolded(false);
    rememberStudyView("studyPane", "schedule");
    setPane("schedule");
    requestAnimationFrame(() => {
      resultSection.current?.dispatchEvent(new Event("reveal-study-tools"));
      requestAnimationFrame(() => {
        head.current?.focus({ preventScroll: true });
        const section = resultSection.current;
        if (section)
          window.scrollBy({
            top:
              section.getBoundingClientRect().top -
              (parseFloat(
                getComputedStyle(section).getPropertyValue(
                  "--planning-tools-offset",
                ),
              ) || 140),
            behavior: "instant",
          });
      });
    });
  }
  function generate(next: "auto" | "later" = "auto") {
    if (resetting || !request || pending || status === "saving") return;
    if (next !== mode && edits.some((e) => e.kind === "draft"))
      setEdits(edits.filter((e) => e.kind !== "draft"));
    setRemember(true);
    setReviewOpen(false);
    navigation.visit("terms", 0);
    scrollNext.current = true;
    setMode(next);
    setJob(null);
    rerun((n) => n + 1);
  }
  function edit() {
    resultsCache.drop();
    setReviewOpen(false);
    setRemember(true);
    setJob(null);
    setAcknowledge(false);
    setFailure("");
    if (mode) setMode("auto");
  }
  const calculate = useEffectEvent(async () => {
    if (!visible || !mode || !request || pending) return;
    const jump = scrollNext.current;
    scrollNext.current = false;
    const c = begin();
    const evidenceSignal = AbortSignal.any([
      c.signal,
      AbortSignal.timeout(40000),
    ]);
    const deadline = performance.now() + 40000;
    setBackground(!jump);
    setHistory([]);
    setStatus("loading");
    setJob(null);
    setSelectedLinks(null);
    setPublishedOnly(false);
    setCopy(true);
    setAcknowledge(false);
    try {
      const fresh = await loadStudyCatalog(
        tree,
        campus,
        request.compare,
        evidenceSignal,
      );
      if (c.signal.aborted) return;
      const input: StudyInput = {
        tree,
        plan: effectivePlan,
        ...fresh,
        options: request.options,
      };
      await refreshEvidence(input, evidenceSignal);
      if (useSequence)
        input.sequence = await loadSequence(input, evidenceSignal);
      if (c.signal.aborted) return;
      const source = sourceKey(input);
      const previous =
        !conflict &&
        !actions.unavailable &&
        !session.changed() &&
        resultsCache.read(
          studyChoicesStamp([source, edits, optionId]),
          edits.length
            ? { ...input, options: { ...input.options, adjustments: edits } }
            : input,
          plan,
        );
      if (previous) {
        setJob({
          ...previous,
          id,
          sourceKey: source,
          restored: true,
          reused: true,
          riskRemaining: 0,
        });
        if (jump) showPreview();
        return;
      }
      setStatus("solving");
      const run = (trial: StudyInput) =>
        runStudyWorker(
          trial,
          c.signal,
          Math.max(0, deadline - performance.now()),
        );
      const baseline = await previewStudy(input, run, plan, mode);
      let result = baseline;
      let unapplied = actions.unavailable;
      if (edits.length && !c.signal.aborted) {
        try {
          result = await adjustStudy(
            input,
            edits,
            run,
            plan,
            mode,
            baseline.preview,
          );
        } catch (error) {
          if (!(error instanceof Error) || error.message !== "study_conflict")
            throw error;
          unapplied = true;
        }
      }
      if (c.signal.aborted) return;
      let portfolio: StudyPortfolio | undefined;
      if (optionId && !unapplied && !result.preview.blockedByExisting) {
        try {
          portfolio = await runStudyComparison(
            result.input,
            result.preview,
            c.signal,
            Math.max(0, deadline - performance.now()),
            optionId,
          );
          const chosen = selectScenario(portfolio, optionId, result.input);
          result = { ...result, preview: chosen.preview };
        } catch {
          unapplied = true;
        }
      }
      if (c.signal.aborted) return;
      setJob({
        id,
        portfolio,
        ...result,
        sourceKey: source,
        restored: !jump,
        unapplied,
        riskRemaining: Math.max(
          0,
          Math.min(1500, deadline - performance.now()),
        ),
      });
      if (jump) showPreview();
    } catch (e) {
      if (!c.signal.aborted)
        setFailure(e instanceof Error ? e.message : "unavailable");
    } finally {
      if (controller.current === c) setStatus("idle");
    }
  });
  // Always refresh catalogs and evidence first. Only reuse the matching
  // result in this tab, never confirmations or time-sensitive seat checks.
  const runnable = visible && !!mode && !!request && !pending;
  useEffect(() => {
    if (!runnable) {
      queueMicrotask(() => {
        setStatus("idle");
        setJob(null);
        setAcknowledge(false);
      });
      return;
    }
    const timer = setTimeout(
      () => void calculate(),
      scrollNext.current ? 0 : 400,
    );
    return () => clearTimeout(timer);
  }, [id, runnable]);
  function rememberCurrent() {
    if (current)
      setHistory([...history.slice(-1), { job: current, edits, optionId }]);
    setAcknowledge(false);
    setPublishedOnly(false);
    setSelectedLinks(null);
    setFailure("");
  }
  const previous = history.at(-1);
  const canUndo = !conflict && previous?.job.id === id;
  function undo() {
    if (!previous || !canUndo || active || session.changed()) return;
    setJob({ ...previous.job, reused: false, sections: undefined });
    setEdits(previous.edits);
    setOptionId(previous.optionId);
    setHistory(history.slice(0, -1));
    setAcknowledge(false);
    setPublishedOnly(false);
    setSelectedLinks(null);
    setFailure("");
  }
  async function compare() {
    if (!actions.compare || active || !current) return;
    const c = begin();
    setStatus("comparing");
    setBackground(false);
    setAcknowledge(false);
    try {
      const portfolio = await runStudyComparison(
        current.input,
        current.preview,
        c.signal,
        40000,
        optionId,
      );
      if (!c.signal.aborted)
        setJob({
          ...current,
          sections: undefined,
          portfolio,
          reused: false,
          unavailable: false,
          riskRemaining: 0,
        });
    } catch {
      if (!c.signal.aborted) setJob({ ...current, unavailable: true });
    } finally {
      if (controller.current === c) setStatus("idle");
    }
  }
  function select(id: string) {
    if (active || !current?.portfolio || conflict || session.changed()) return;
    try {
      const choice = selectScenario(current.portfolio, id, current.input);
      rememberCurrent();
      setOptionId(id);
      setJob({
        ...current,
        sections: undefined,
        unapplied:
          !!current.unapplied &&
          !!edits.length &&
          !current.input.options.adjustments?.length,
        reused: false,
        preview: choice.preview,
        changed: diffPlans(
          current.preview,
          choice.preview,
          current.input,
          current.input,
        ),
        riskRemaining: 0,
      });
    } catch {
      setFailure("changed");
    }
  }
  async function applyEdits(next: StudyEdit[], focus?: string, reset = false) {
    if (conflict || session.changed())
      return t("Review the other tab first.", "请先核对另一个标签页的修改。");
    if (active || !current || !request || !mode)
      return t("Wait for recalculation.", "请等待当前计算完成。");
    const c = begin();
    const evidenceSignal = AbortSignal.any([
      c.signal,
      AbortSignal.timeout(40000),
    ]);
    setStatus("solving");
    const deadline = performance.now() + 40000;
    setBackground(false);
    try {
      const fresh = await loadStudyCatalog(
        tree,
        campus,
        request.compare,
        evidenceSignal,
      );
      const base: StudyInput = {
        tree,
        plan: effectivePlan,
        options: current.uncap
          ? { ...request.options, heavyLimit: current.input.options.heavyLimit }
          : request.options,
        ...fresh,
      };
      await refreshEvidence(base, evidenceSignal);
      if (useSequence) base.sequence = await loadSequence(base, evidenceSignal);
      if (c.signal.aborted) return null;
      const job = await adjustStudy(
        base,
        next,
        (i) =>
          runStudyWorker(
            i,
            c.signal,
            Math.max(0, deadline - performance.now()),
          ),
        plan,
        mode,
        current.preview,
      );
      if (c.signal.aborted) return null;
      let portfolio: StudyPortfolio | undefined;
      if (actions.compare && !reset && (optionId || current.portfolio)) {
        portfolio = await runStudyComparison(
          job.input,
          job.preview,
          c.signal,
          Math.max(0, deadline - performance.now()),
          optionId,
        );
        if (c.signal.aborted) return null;
        const choice = portfolio.options.find((o) => o.scenarioId === optionId);
        if (choice)
          job.preview = selectScenario(
            portfolio,
            choice.scenarioId,
            job.input,
          ).preview;
      }
      if (session.changed()) {
        setConflict(true);
        return t("The saved settings changed.", "已保存的条件已变化。");
      }
      rememberCurrent();
      setEdits(next);
      setOptionId(portfolio ? scenarioId(job.preview) : undefined);
      setJob({
        id,
        ...job,
        sourceKey: sourceKey(base),
        portfolio,
        uncap: current.uncap,
        changed: diffPlans(
          current.preview,
          job.preview,
          current.input,
          job.input,
        ),
        riskRemaining: Math.max(
          0,
          Math.min(1500, deadline - performance.now()),
        ),
      });
      if (focus) {
        const to =
          job.preview.picks.find((p) => p.code === focus)?.term ??
          (job.move?.code === focus ? job.move.to : undefined);
        navigation.visit(
          "terms",
          job.preview.terms.findIndex((t) => t.term === to),
        );
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (c.signal.aborted) return;
            const row = resultSection.current?.querySelector<HTMLElement>(
              '[data-study-course="' + CSS.escape(focus) + '"]',
            );
            if (!row) return;
            const reduced = window.matchMedia(
              "(prefers-reduced-motion: reduce)",
            ).matches;
            row.focus({ preventScroll: true });
            row.scrollIntoView({
              block: "center",
              behavior: reduced ? "instant" : "smooth",
            });
            if (!reduced)
              row.animate(
                [
                  {
                    transform: "translateY(10px)",
                    boxShadow: "0 0 0 4px #bb23444d",
                  },
                  {
                    transform: "translateY(0)",
                    boxShadow: "0 0 0 0 transparent",
                  },
                ],
                { duration: 700, easing: "ease-out" },
              );
          }),
        );
      }
      return null;
    } catch (e) {
      if (e instanceof StudyConflict && e.conflicts.length) {
        const rows = e.conflicts
          .map(
            (c) =>
              (c.term ? period(c.term) + " · " : "") + c.courses.join(", "),
          )
          .join(" / ");
        const why = e.reasons.includes("multiple_visits")
          ? t(
              "Multiple visits require approval. Use comparison mode to explore them.",
              "同学期多门跨校课需要审批，可切换至比较模式试算。",
            )
          : e.reasons.includes("equal_load")
            ? t(
                "The campuses have equal hours. Check registration and billing separately.",
                "两校学分相等，请分别确认注册和计费。",
              )
            : e.reasons.includes("prior_short")
              ? t(
                  "The threshold has not been reached before this term.",
                  "该学期开始前还未达到学分门槛。",
                )
              : {
                  earlier_prerequisite: t(
                    "Try a later term after prerequisites.",
                    "请先排入先修课，再试较晚学期。",
                  ),
                  locked_load: t(
                    "Try unlocking a course in the full term.",
                    "学期容量不足，可尝试解除其中一门课的锁定。",
                  ),
                  pinned_conflict: t(
                    "Check the existing course and unlock a conflicting choice.",
                    "请核对已有课程，尝试解除冲突的锁定。",
                  ),
                  credit_regression: t(
                    "Try a higher-credit choice to avoid a shortfall.",
                    "预计学分缺口扩大，可试选学分更高的课程。",
                  ),
                  degree_regression: t(
                    "This drops a covered requirement. Try a different elective.",
                    "已覆盖的要求会落空，可尝试其他选修。",
                  ),
                  gap_regression: t(
                    "A new gap appeared. Try another term.",
                    "出现新的未排要求，可尝试其他学期。",
                  ),
                  stale: t(
                    "Refresh the catalog and try again.",
                    "请刷新目录后重算。",
                  ),
                  campus_policy: t(
                    "Try a different campus or term.",
                    "校区条件不满足，可换校区或调整学期。",
                  ),
                }[e.reason];
        return [
          rows,
          why,
          t("The preview is unchanged.", "已保留原预览。"),
        ].join(" ");
      }
      return e instanceof Error && e.message === "study_conflict"
        ? t(
            "This change would leave a requirement or term unresolved. Check prerequisites, campus and available credits. Your preview is unchanged.",
            "这次调整会留下未排入的课程或要求。请检查先修、校区或剩余学分，当前方案已保留。",
          )
        : t(
            "Could not recheck the catalog. Your preview is unchanged.",
            "未能完成目录复核，已保留当前方案。",
          );
    } finally {
      if (controller.current === c) setStatus("idle");
    }
  }
  const adjust: TryStudyEdit = (change, pool) =>
    applyEdits(
      updateEdits(edits, change, pool),
      change.kind === "pool"
        ? (change.codes.find((c) => !pool?.active.includes(c)) ??
            change.codes[0])
        : change.code,
    );
  async function recheckInput(input: StudyInput, evidenceSignal: AbortSignal) {
    if (!request) throw Error("changed");
    const fresh = await loadStudyCatalog(
      tree,
      campus,
      request.compare,
      evidenceSignal,
    );
    evidenceSignal.throwIfAborted();
    const refreshed = {
      ...input,
      ...fresh,
      tree,
      plan: effectivePlan,
    };
    await refreshEvidence(refreshed, evidenceSignal);
    const checked = replayDraftMove(refreshed, move, plan);
    if (useSequence)
      checked.sequence = await loadSequence(checked, evidenceSignal);
    evidenceSignal.throwIfAborted();
    return checked;
  }
  async function switchPreview(next: Job["preview"], input: StudyInput) {
    if (
      active ||
      !current ||
      next.blockedByExisting ||
      (input.options.heavyLimit !== 20 &&
        input.options.heavyLimit !== current.input.options.heavyLimit + 1)
    )
      return;
    if (!request || conflict || session.changed()) return;
    const c = begin();
    setStatus("loading");
    setAcknowledge(false);
    try {
      const checked = await recheckInput(
        input,
        AbortSignal.any([c.signal, AbortSignal.timeout(40000)]),
      );
      if (c.signal.aborted) return;
      if (session.changed()) {
        setConflict(true);
        return;
      }
      if (
        studySnapshot(checked) !== next.key ||
        checked.catalog.publication !== next.publication
      )
        throw Error("changed");
      rememberCurrent();
      setJob({
        ...current,
        input: checked,
        preview: next,
        uncap: true,
        sections: undefined,
        portfolio: undefined,
        changed: diffPlans(current.preview, next, current.input, input),
        riskRemaining: 0,
      });
    } catch {
      if (!c.signal.aborted) setFailure("changed");
    } finally {
      if (controller.current === c) setStatus("idle");
    }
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
    if (saving.current) return;
    if (session.changed()) {
      setConflict(true);
      return;
    }
    saving.current = true;
    const c = begin();
    const evidenceSignal = AbortSignal.any([
      c.signal,
      AbortSignal.timeout(40000),
    ]);
    setStatus("saving");
    try {
      const checked = await recheckInput(current.input, evidenceSignal);
      if (current.sections?.status === "confirmed") {
        try {
          await recheckStudySections(
            checked,
            current.preview,
            current.sections,
            studySectionServices(evidenceSignal),
          );
        } catch {
          throw Error("changed_sections");
        }
      }
      evidenceSignal.throwIfAborted();
      if (c.signal.aborted) return;
      if (session.changed()) {
        setConflict(true);
        setAcknowledge(false);
        return;
      }
      const next = applyReferenceSchedule(
        checked,
        current.preview,
        browserUuid,
        { acknowledge, links, drafts },
      );
      setAcknowledge(false);
      save(
        next,
        copy,
        (tree.program.code + " · " + period(start)).slice(0, 60),
        { tree, form, pace, useSequence },
      );
    } catch (e) {
      if (!c.signal.aborted) {
        if (e instanceof Error && e.message === "changed_sections")
          setJob((old) =>
            old === current ? { ...current, sections: undefined } : old,
          );
        setFailure(e instanceof Error ? e.message : "stale_preview");
        setAcknowledge(false);
        showPreview();
      }
    } finally {
      saving.current = false;
      if (controller.current === c) setStatus("idle");
    }
  }
  const busyLabel =
    status === "loading"
      ? t("Checking the published catalog…", "正在核对已发布目录…")
      : status === "saving"
        ? t("Rechecking before adding…", "加入前正在复核…")
        : t("Balancing terms on this device…", "正在本机计算学期负荷…");
  const compact =
    folded || (!!current && pane === "schedule" && !!request && !editingField);
  const editor = (
    <form
      ref={settings}
      tabIndex={-1}
      aria-label={t("Schedule settings", "排课设置")}
      data-plan-settings=""
      onSubmit={(e) => {
        e.preventDefault();
        void generate();
      }}
      className="min-w-0 scroll-mt-[var(--planning-tools-offset,4.75rem)] rounded-xl border border-border bg-card p-3 focus-visible:outline-2 focus-visible:outline-ring @min-[540px]/ref:p-4 @min-[1060px]/ref:p-5"
    >
      <div className="mb-2 flex min-h-11 flex-wrap items-center justify-between gap-x-2">
        <h3 className="m-0 flex items-center gap-2 text-card-title font-semibold">
          <Iconify iconify="lucide:sliders-horizontal" size={18} />
          {t("Schedule settings", "排课设置")}
        </h3>
        <Button
          type="button"
          variant="outline"
          data-settings-expand={compact ? "" : undefined}
          data-settings-collapse={compact ? undefined : ""}
          aria-expanded={!compact}
          aria-controls={fieldsId}
          onClick={
            compact
              ? editSettings
              : () => {
                  setFolded(true);
                  if (current) {
                    setPane("schedule");
                    rememberStudyView("studyPane", "schedule");
                  }
                }
          }
          className="ml-auto min-h-10 gap-1.5 border-[#98bcb4] bg-[#ecf5f1] px-3 text-control font-semibold text-[#13564f] hover:bg-[#ddeee8] dark:bg-card dark:text-foreground"
        >
          <Iconify
            iconify={compact ? "lucide:chevron-down" : "lucide:chevron-up"}
            size={17}
          />
          {compact ? t("Edit settings", "展开设置") : t("Collapse", "收起设置")}
        </Button>
        {mode && (
          <Button
            type="button"
            variant={pane === "schedule" ? "secondary" : "ghost"}
            className="min-h-11 gap-1.5 text-[#165c59] dark:text-foreground"
            onClick={showPreview}
            disabled={!current}
          >
            {t("View results", "查看结果")}
            <Iconify iconify="lucide:arrow-down" size={16} />
          </Button>
        )}
      </div>
      {conflict && (
        <div
          role="alert"
          data-study-conflict=""
          className="mb-3 grid scroll-mt-36 items-center gap-3 rounded-lg bg-warning-soft p-3 text-control text-warning @min-[620px]/ref:grid-cols-[1fr_auto]"
        >
          <p>
            {t(
              "Settings changed in another tab. This preview is still available for export. Reload to replace these local edits.",
              "其他标签页更新了设置。当前预览仍可导出，重新载入会替换本页的修改。",
            )}
          </p>
          <Button
            type="button"
            onClick={() => {
              controller.current?.abort();
              const other = session.reload(plan);
              setJob(null);
              setHistory([]);
              setSelectedLinks(null);
              setAcknowledge(false);
              setFailure("");
              setStatus("idle");
              setConflict(false);
              setRemember(!!other);
              setCached(null);
              setEdits(other?.adjustments ?? []);
              setOptionId(other?.optionId);
              setUseSequence(other?.useSequence ?? false);
              setMode(other?.mode ?? null);
              setForm(other?.form ?? initialStudy(plan, new Date(), tree));
              setPace(other?.pace ?? initialPace);
              rerun((n) => n + 1);
            }}
          >
            {t("Load saved settings", "载入最新设置")}
          </Button>
        </div>
      )}
      {!remember || cached === null ? (
        <div className="-mt-1 mb-2 flex min-h-11 items-center gap-1.5 text-meta text-muted-foreground">
          <Iconify iconify="lucide:hard-drive" size={16} />
          {t("Changes save on this device", "更改将保存在此设备")}
        </div>
      ) : (
        <div className="-mt-1 mb-2 grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 text-meta">
          <span
            role="status"
            className={
              cached
                ? "flex min-w-0 flex-auto items-center gap-1.5 text-muted-foreground"
                : "flex min-w-0 flex-auto items-center gap-1.5 text-warning"
            }
            data-study-saved={cached ? "" : undefined}
            data-study-restored={current?.restored ? "" : undefined}
            data-study-reused={current?.reused ? "" : undefined}
          >
            <Iconify
              iconify={cached ? "lucide:hard-drive" : "lucide:alert-triangle"}
              size={16}
              className="shrink-0"
            />
            {!cached
              ? t(
                  "Storage unavailable. Settings may be lost on refresh.",
                  "设备存储不可用，刷新后可能丢失设置。",
                )
              : current?.reused
                ? t("Schedule restored", "已恢复上次课表")
                : current?.restored
                  ? t("Preview recalculated", "已恢复设置并重新排课")
                  : t("Saved on this device", "设置已保存在此设备")}
          </span>
          <Button
            type="button"
            disabled={active}
            variant="ghost"
            className="min-h-11 gap-1.5 px-1.5 text-meta text-[#165c59] hover:bg-[#e8f4f0] hover:text-[#165c59]"
            onClick={async () => {
              setResetting(true);
              const result = await session.forget();
              setResetting(false);
              if (result !== "saved") {
                if (result === "conflict") setConflict(true);
                else setCached(false);
                return;
              }
              resultsCache.drop();
              setOptionId(undefined);
              setRemember(false);
              setEdits([]);
              setHistory([]);
              setMode(null);
              setForm(initialStudy(plan, new Date(), tree));
              setPace(initialPace);
              setUseSequence(false);
              setSelectedLinks(null);
              setPublishedOnly(false);
              setCopy(true);
              setJob(null);
              setAcknowledge(false);
              setFailure("");
              setCached(null);
            }}
          >
            <Iconify iconify="lucide:rotate-ccw" size={15} />
            {t("Reset settings", "清空排课设置")}
          </Button>
        </div>
      )}
      <fieldset
        className="m-0 grid min-w-0 border-0 p-0"
        disabled={inputsBusy}
        onFocusCapture={(e) =>
          setEditingField(
            e.target.matches(
              "input,textarea,select,[role=combobox],[role=radio]",
            ),
          )
        }
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget))
            setEditingField(false);
        }}
      >
        {blockedTransfer === "entry_unavailable" && (
          <p
            data-entry-block=""
            role="status"
            className="rounded-xl bg-warning-soft p-3 text-control text-warning"
          >
            {t(
              "Biomedical Science accepts incoming first-year students only. Select another major for a change or transfer.",
              "生物医学科学仅在首次入学时招生。转专业或转学生请返回选择其他目标。",
            )}
          </p>
        )}
        <StudySettings
          scope={scope}
          collapsed={compact}
          fieldsId={fieldsId}
          locale={locale}
          plan={plan}
          tree={tree}
          value={form}
          onChange={(next) => {
            setForm(next);
            edit();
          }}
          pace={
            current?.uncap
              ? { ...pace, maxHeavy: current.input.options.heavyLimit }
              : pace
          }
          onPace={(next) => {
            // The selected trial is visible in the form. Editing another
            // field must not persist its temporary limit as a default.
            if (current?.uncap) {
              if (next.maxHeavy === current.input.options.heavyLimit)
                next = { ...next, maxHeavy: pace.maxHeavy };
              rerun((n) => n + 1);
            }
            setPace(next);
            edit();
          }}
          recorded={recorded}
          active={inputsBusy}
          invalid={!request}
        >
          <label className="mt-2 flex min-h-11 cursor-pointer items-start gap-2.5 py-2 text-control has-[:disabled]:cursor-default">
            <Checkbox
              checked={useSequence}
              disabled={inputsBusy}
              className="mt-1 hover:border-[#165c59] data-[state=checked]:border-[#165c59] data-[state=checked]:bg-[#165c59]"
              onCheckedChange={(value) => {
                setUseSequence(value === true);
                edit();
              }}
            />
            <span className="grid gap-0.5 font-medium">
              {t("Use reviewed course order", "参考已审核的课程顺序")}
              <span className="text-meta font-normal text-muted-foreground">
                {t(
                  "Use public examples to break timing ties. If none match, keep the usual order.",
                  "排课条件相同时参考公开样例。没有匹配的样例时保留原顺序。",
                )}
              </span>
            </span>
          </label>
          <div className="mt-2 grid min-w-0 items-center gap-3 border-t border-border pt-4 @min-[600px]/ref:grid-cols-[minmax(0,1fr)_auto]">
            <span
              className={
                pending
                  ? "flex min-w-0 items-center gap-2 text-control font-medium text-warning"
                  : "flex min-w-0 items-center gap-2 text-meta text-muted-foreground"
              }
            >
              <Iconify
                iconify={pending ? "lucide:alert-triangle" : "lucide:info"}
                size={16}
                className="shrink-0"
              />
              {pending
                ? t(
                    "Choose the term campuses above first.",
                    "请先核对上方学期校区。",
                  )
                : t(
                    "Saved on this device. Unchanged schedules reopen after a data check.",
                    "设置保存在本机。重开时核对数据，有变化才重算。",
                  )}
            </span>
            <Button
              disabled={!request || inputsBusy || pending > 0}
              className="min-h-12 w-full gap-2 px-5 font-semibold @min-[600px]/ref:w-auto"
              type="submit"
            >
              <Iconify iconify="lucide:calendar-days" size={18} />
              {t("Preview schedule", "生成排课预览")}
              <Iconify iconify="lucide:arrow-right" size={16} />
            </Button>
          </div>
          {!move && goalControl && <div className="mt-3">{goalControl}</div>}
        </StudySettings>
      </fieldset>
      {resetting && (
        <span role="status" data-study-resetting="" className="text-meta">
          {t("Resetting settings…", "正在清空排课设置…")}
        </span>
      )}
      {active && !resetting && status !== "saving" && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted px-3 text-control">
          <span
            role="status"
            className="inline-flex min-w-0 items-center gap-2"
          >
            <Iconify
              iconify="lucide:loader-circle"
              size={17}
              className="shrink-0 motion-safe:animate-spin"
            />
            {busyLabel}
          </span>
          <Button
            type="button"
            variant="link"
            className="text-[#165c59]"
            onClick={cancel}
          >
            {t("Cancel", "取消")}
          </Button>
        </div>
      )}
    </form>
  );
  const results = (
    <section
      ref={resultSection}
      data-study-result=""
      className="grid min-w-0 scroll-mt-[var(--planning-tools-offset)] gap-3 empty:hidden @max-[580px]/ref:gap-2"
      aria-busy={active}
    >
      {!current && failure && (
        <h3
          ref={head}
          tabIndex={-1}
          className="scroll-mt-[4.75rem] font-semibold"
        >
          {period(start)} – {period(form.graduation)}
        </h3>
      )}
      {failure && (
        <p
          role="alert"
          className="m-0 rounded-md border-l-2 border-amber-600 bg-card p-3 text-control"
        >
          {failure === "changed_sections"
            ? t(
                "The section check changed or expired and has been cleared. Check again or save a course-only draft. No changes were saved.",
                "班次或席位已变化，或核验已过期。旧结果已清除。请重新核验，也可只保存课程草案。尚未写入。",
              )
            : failure === "changed"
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
      {runnable && job && !current && (
        <p role="status" className="m-0 text-meta text-muted-foreground">
          {t("Settings changed. Recalculating…", "排课条件已变化，正在重算…")}
        </p>
      )}
      {current && preview && (
        <>
          {mode === "later" && move && !explicitDraft && (
            <Button
              type="button"
              onClick={() => generate("auto")}
              disabled={active}
              variant="outline"
              className="h-auto min-h-11 w-fit whitespace-normal"
            >
              <Iconify iconify="lucide:route" size={16} />
              {t(
                "Recheck cross-campus and later options",
                "重新比较跨校与延后方案",
              )}
            </Button>
          )}
          {move && (
            <div
              data-study-draft-move={move.visit ? "visit" : "later"}
              className="grid min-w-0 gap-2 rounded-xl border border-[#cadbeb] bg-[#f1f6fc] p-3 text-control text-[#253f65] sm:p-4"
            >
              <strong className="flex flex-wrap items-center gap-x-2 gap-y-1 text-card-title font-semibold wrap-anywhere">
                <Iconify iconify="lucide:arrow-right-left" size={18} />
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
                      "Your home campus stays the same. Columbus requires campus-change eligibility even for Distance Learning. Check sections and confirm permission with your advisor.",
                      "本学期仍以分校为主。哥伦布线上班（Distance Learning）也要求具备转校区资格，请核对班次并向顾问确认。",
                    )
                  : t(
                      "The original campus has no matching same-season listing. A later term leaves room for prerequisites. Check earlier cross-campus or online sections when the schedule opens.",
                      "原校区缺少同季开课记录。延后这门课可为先修课腾出位置。你也可以在班次公布后核对更早的跨校或线上选择。",
                    )}
              </p>
              {move.visit && mode === "later" && !explicitDraft && (
                <p className="m-0 rounded-lg bg-white/70 px-3 py-2 font-medium">
                  {t(
                    "No later term worked as well with your current settings. The cross-campus suggestion is still shown.",
                    "按当前条件，延后修读无法排出同样完整的课表。已保留跨校建议。",
                  )}
                </p>
              )}
              {move.visit && mode !== "later" && !explicitDraft && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto min-h-11 w-fit whitespace-normal"
                  disabled={active}
                  onClick={() => generate("later")}
                >
                  {t("Try a later term", "改为延后修读")}
                </Button>
              )}
              <details
                data-study-original-conflict=""
                className="border-t border-[#cadbeb]"
              >
                <summary className="cursor-pointer rounded-sm py-3 font-medium focus-visible:outline-2 focus-visible:outline-ring">
                  {t("Why adjust this course?", "为什么要调整这门课？")}
                </summary>
                <div className="grid min-w-0 gap-1 pb-1 leading-relaxed">
                  <strong className="font-semibold">
                    {t("Original schedule", "原安排")} · {move.code} ·{" "}
                    {period(move.from)} ·{" "}
                    {localizedCampus(homeFor(current.input, move.from), locale)}
                  </strong>
                  <p className="m-0">
                    {t(
                      "The original campus has no matching same-season offering. Without a credit estimate for this course, the planner could not schedule the remaining courses.",
                      "原校区缺少这门课的同季开课记录。学分无法估算，系统就无法继续安排后续课程。",
                    )}
                  </p>
                  {!!current.originalPrerequisites?.length && (
                    <p className="m-0">
                      {t(
                        "Prerequisites to check in the original schedule",
                        "原安排中先修条件待核对的课程",
                      )}{" "}
                      ·{" "}
                      {current.originalPrerequisites.join(
                        locale === "zh" ? "、" : ", ",
                      )}
                    </p>
                  )}
                  <p className="m-0 text-meta">
                    {t(
                      "Only the preview has changed. Your original plan is unchanged.",
                      "调整只用于本次预览，原课表保持不变。",
                    )}
                  </p>
                </div>
              </details>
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
          {current.uncap && (
            <p
              role="status"
              className="rounded-lg border border-amber-600 p-3 text-meta"
            >
              {t(
                current.input.options.heavyLimit === 20
                  ? "What-if preview without the difficult-course cap. Your defaults are unchanged."
                  : `What-if preview with up to ${current.input.options.heavyLimit} demanding courses. Your defaults are unchanged.`,
                current.input.options.heavyLimit === 20
                  ? "假设方案已放开高难度门数限制。默认偏好保持原样。"
                  : `本次试算允许最多 ${current.input.options.heavyLimit} 门高负荷课程，默认偏好保持原样。`,
              )}
            </p>
          )}
          {current.unapplied && (
            <div
              role="alert"
              className="rounded-lg border border-amber-600 p-3 text-meta"
            >
              {t(
                "Your last selection could not be verified. The automatic preview cannot be applied until you choose again.",
                "上次选择无法复核。当前为自动试算，请重新选择再应用。",
              )}
              <Button
                type="button"
                disabled={active || conflict}
                onClick={() => {
                  void applyEdits([], undefined, true).then((error) => {
                    if (error) setFailure("changed");
                  });
                }}
              >
                {t("Return to automatic", "恢复自动")}
              </Button>
            </div>
          )}
          <StudyPreview
            toolbar={
              <>
                <h3
                  className="m-0 flex min-w-0 shrink-0 items-center gap-1 px-1 text-control font-semibold whitespace-nowrap outline-none @max-[690px]/ref:mr-auto @max-[300px]/ref:px-0 @max-[300px]/ref:text-meta @max-[540px]/ref:[&_svg]:hidden"
                  aria-label={period(start) + " – " + period(form.graduation)}
                  tabIndex={-1}
                  ref={head}
                >
                  <Iconify
                    iconify="lucide:calendar-days"
                    size={19}
                    className="text-[#21665d]"
                  />
                  <span className="@max-[540px]/ref:hidden">
                    {period(start)} – {period(form.graduation)}
                  </span>
                  <span className="@min-[540px]/ref:hidden">
                    {shortPeriod(start)} – {shortPeriod(form.graduation)}
                  </span>
                </h3>
                <Button
                  type="button"
                  data-edit-schedule=""
                  variant="ghost"
                  aria-label={t("Settings", "排课设置")}
                  title={t("Settings", "排课设置")}
                  className="order-2 h-9 min-h-9 px-2 text-control @max-[690px]/ref:w-9"
                  onClick={editSettings}
                >
                  <Iconify iconify="lucide:sliders-horizontal" size={16} />
                  <span className="@max-[690px]/ref:sr-only">
                    {t("Settings", "排课设置")}
                  </span>
                </Button>
              </>
            }
            comparison={
              !actions.compare
                ? undefined
                : {
                    readOnly: conflict || (active && status !== "comparing"),
                    portfolio: sectionPortfolio(
                      current.portfolio,
                      current.sections,
                    ),
                    activeId: scenarioId(current.preview),
                    changed: current.changed,
                    loading: status === "comparing",
                    compare,
                    select,
                    adjust: applyEdits,
                    edits,
                    undo,
                    canUndo,
                    cancel,
                    unavailable: current.unavailable,
                  }
            }
            riskRemaining={active ? 0 : current.riskRemaining}
            rememberRisks={(risks) => {
              if (
                current.sourceKey &&
                !current.uncap &&
                !current.unapplied &&
                !conflict &&
                !session.changed()
              )
                resultsCache.write(
                  studyChoicesStamp([current.sourceKey, edits, optionId]),
                  { ...current, preview: { ...current.preview, risks } },
                );
            }}
            adjust={adjust}
            draft={move}
            controls={
              (!!edits.length || !!history.length) && (
                <div
                  className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-control"
                  data-study-changes=""
                >
                  <span className="flex-1 basis-48" role="status">
                    {current.unapplied
                      ? t(
                          "Saved choices no longer fit. Showing the automatic plan. Your choices are still saved.",
                          "已选条件与当前课表冲突，暂时展示自动方案。选择仍保留。",
                        )
                      : t("Custom selections", "自选调整") +
                        " · " +
                        edits.length}
                  </span>
                  {canUndo && (
                    <Button
                      type="button"
                      variant="outline"
                      data-study-undo=""
                      disabled={active}
                      onClick={undo}
                    >
                      <Iconify iconify="lucide:rotate-ccw" size={15} />
                      {t("Undo", "撤销")}
                    </Button>
                  )}
                  {!!edits.length && (
                    <Button
                      type="button"
                      variant="link"
                      className="text-[#165c59]"
                      disabled={active}
                      onClick={async () => {
                        const error = await applyEdits([]);
                        if (error) setFailure("changed");
                      }}
                    >
                      {t("Clear choices", "清除自选调整")}
                    </Button>
                  )}
                </div>
              )
            }
            locale={locale}
            input={current.input}
            preview={preview}
            active={active}
            onUncap={switchPreview}
            navigation={navigation}
            sections={
              studyFeatures.sections && (
                <StudySections
                  key={id + ":" + scenarioId(current.preview)}
                  locale={locale}
                  input={current.input}
                  preview={current.preview}
                  active={active || conflict}
                  portfolio={current.portfolio}
                  value={current.sections}
                  onBusy={setCheckingSections}
                  onChange={(sections) => {
                    setJob((old) =>
                      old?.preview === current.preview
                        ? { ...old, sections }
                        : old,
                    );
                    setAcknowledge(false);
                    setFailure("");
                  }}
                  select={select}
                />
              )
            }
            savePanel={
              (n > 0 || tentative > 0 || matches.length > 0) && (
                <footer
                  data-study-save-footer=""
                  data-floating-obstacle={!reviewOpen || undefined}
                  className={
                    "z-20 grid min-w-0 gap-2 rounded-xl border border-border bg-card shadow-sm " +
                    (reviewOpen
                      ? ""
                      : "sticky bottom-[max(.5rem,env(safe-area-inset-bottom))]")
                  }
                >
                  <button
                    type="button"
                    data-study-review=""
                    className="flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-xl bg-[#185b55] px-4 py-2 text-left text-control font-semibold text-white shadow-sm hover:bg-[#114944] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-wait"
                    disabled={status === "saving"}
                    aria-expanded={reviewOpen}
                    aria-controls={saveSummaryId}
                    onClick={() => {
                      setReviewOpen(!reviewOpen);
                      if (!reviewOpen)
                        requestAnimationFrame(() => {
                          review.current?.focus({ preventScroll: true });
                          review.current?.scrollIntoView({ block: "start" });
                        });
                    }}
                  >
                    <Iconify iconify="lucide:save" size={18} />
                    {t("Save schedule", "保存课表")}
                    <span className="ml-auto text-meta font-normal">
                      {copy
                        ? t("New plan", "另存方案")
                        : t("Current plan", "当前方案")}
                      {n > 0 ? " · " + n + t(" courses", " 门") : ""}
                    </span>
                    <Iconify
                      iconify={
                        reviewOpen ? "lucide:chevron-up" : "lucide:chevron-down"
                      }
                      size={16}
                    />
                  </button>
                  <div
                    id={saveSummaryId}
                    hidden={!reviewOpen}
                    ref={review}
                    data-study-save-paused={!actions.apply ? "" : undefined}
                    tabIndex={-1}
                    className="hidden:hidden grid min-w-0 scroll-mt-[var(--planning-tools-offset)] gap-3 rounded-lg bg-card p-4 text-control focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {matches.length > 0 && (
                      <StudyCourseLinks
                        automatic={automatic}
                        locale={locale}
                        matches={matches}
                        selected={selected}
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
                      <p className="m-0 text-meta font-medium text-[#165c59]">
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
                    {tentative > 0 && (
                      <section
                        data-study-save-summary=""
                        className="grid min-w-0 gap-2 rounded-xl bg-[#edf5f2] p-3 text-[#174e43]"
                      >
                        <h4 className="flex items-center gap-2 text-card-title font-semibold">
                          <Iconify iconify="lucide:calendar-days" size={18} />
                          {t("What gets saved", "将保存哪些课程")}
                        </h4>
                        <p className="m-0 leading-relaxed">
                          {t(
                            "The new plan includes all " +
                              (exact + tentative) +
                              " suggestions by default. " +
                              tentative +
                              " still depend on future offerings or eligibility. Check those before registration.",
                            "默认将 " +
                              (exact + tentative) +
                              " 门建议课全部排进新方案。其中 " +
                              tentative +
                              " 门要等开课信息或修读条件确认，选课前再核对即可。",
                          )}
                        </p>
                        <p className="m-0 text-meta leading-relaxed">
                          {t(
                            "They reserve space in the schedule. They do not add earned credits or enroll you.",
                            "这些课会预留学期负荷，不增加已获学分，也不会替你注册。",
                          )}
                        </p>
                        {exact > 0 && !move && (
                          <label className="flex min-h-11 cursor-pointer items-center gap-2 border-t border-[#c6dfd7] pt-2 text-control">
                            <Checkbox
                              checked={publishedOnly}
                              disabled={active}
                              onCheckedChange={(v) => {
                                setPublishedOnly(v);
                                setCopy(true);
                                if (!copy) setSelectedLinks(null);
                                setAcknowledge(false);
                              }}
                            />
                            {t(
                              "Only add the " +
                                exact +
                                " courses with confirmed offerings",
                              "只添加已有明确开课依据的 " + exact + " 门课",
                            )}
                          </label>
                        )}
                      </section>
                    )}
                    {copy && (drafts || changedBoard || !!move) ? (
                      <p className="m-0 flex items-center gap-2 font-medium">
                        <Iconify iconify="lucide:copy" size={17} />
                        {t(
                          "Save a separate plan. Your original stays unchanged.",
                          "另存为新方案，原方案保持不变。",
                        )}
                      </p>
                    ) : (
                      <label className="flex items-start gap-2">
                        <Checkbox
                          className="mt-0.5"
                          checked={copy}
                          disabled={active || drafts || changedBoard || !!move}
                          onCheckedChange={(nextChecked) => {
                            setCopy(nextChecked);
                            setSelectedLinks(null);
                            setAcknowledge(false);
                          }}
                        />
                        {t(
                          "Save as a separate plan and keep the original",
                          "保存为独立方案，保留原方案",
                        )}
                      </label>
                    )}
                    {!actions.apply && (
                      <p role="status" className="text-meta font-medium">
                        {actions.unavailable
                          ? t(
                              "This saved scenario is unavailable. Check the choices before using another preview.",
                              "已保存的情景暂不可用，采用其他预览前请先核对条件。",
                            )
                          : t(
                              "Saving schedules is paused. You can still view and export this draft.",
                              "暂时无法保存排课结果，仍可查看和导出草案。",
                            )}
                      </p>
                    )}
                    <p
                      data-study-apply-counts=""
                      className="text-meta font-medium"
                    >
                      {t(
                        "Add " +
                          n +
                          " · Move " +
                          Number(!!move) +
                          " · Remove 0 · Review " +
                          (drafts ? tentative : 0),
                        "新增 " +
                          n +
                          " 门 · 移动 " +
                          Number(!!move) +
                          " 门 · 移除 0 门 · 待确认 " +
                          (drafts ? tentative : 0) +
                          " 门",
                      )}
                      {" · "}
                      {copy
                        ? t("Separate copy", "仅另存副本")
                        : t("Current plan", "当前方案")}
                    </p>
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
                    {status === "saving" && (
                      <div
                        data-saving-indicator=""
                        className="sticky bottom-3 z-10 flex min-w-0 items-center gap-3 rounded-xl border border-[#b8d8ce] bg-[#ecf7f2] p-3 text-[#164944] shadow-md"
                      >
                        <Iconify
                          iconify="lucide:loader-circle"
                          className="shrink-0 motion-safe:animate-spin"
                          size={22}
                        />
                        <div role="status" className="grid flex-1 gap-1">
                          <strong>
                            {t("Saving schedule…", "正在保存课表…")}
                          </strong>
                          <span className="text-meta">
                            {t(
                              "Checking for course or section changes. Keep this page open.",
                              "正在核对课程与班次变动，请保留此页面。",
                            )}
                          </span>
                        </div>
                        <Button type="button" variant="ghost" onClick={cancel}>
                          {t("Cancel", "取消")}
                        </Button>
                      </div>
                    )}
                    <Button
                      disabled={active || !canSave || !acknowledge}
                      className="h-auto min-h-11 w-full whitespace-normal"
                      onClick={() => void accept()}
                    >
                      {status === "saving"
                        ? busyLabel
                        : !actions.apply
                          ? t("Preview only", "仅供预览")
                          : checkingSections
                            ? t("Checking sections…", "正在核验班次…")
                            : conflict || current.unapplied
                              ? t(
                                  "Review changed settings first",
                                  "请先复核变动的条件",
                                )
                              : !canSave
                                ? t(
                                    "Choose an existing course to count",
                                    "请选择要计入要求的已有课程",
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
                                        "Save requirement choices in a new plan",
                                        "把所选课程的归类保存到新方案",
                                      )
                                    : t(
                                        "Save requirement choices",
                                        "保存课程归类",
                                      )}
                      {n > 0 && links.length > 0
                        ? t(
                            " · count " + links.length + " existing",
                            " · 归类已有 " + links.length + " 门",
                          )
                        : ""}
                    </Button>
                  </div>
                </footer>
              )
            }
          />
        </>
      )}
    </section>
  );
  return (
    <div
      data-telemetry-private=""
      className="rr-block grid min-w-0 items-start gap-5"
    >
      {editor}
      {results}
    </div>
  );
}
