"use client";
import { authClient } from "@/lib/auth/client";
import { archiveFilename } from "@/lib/timetable/export-name";
import { readStudyView, rememberStudyView } from "@/lib/planning/study-display";
import { replaceDetailParams } from "@/lib/preferences/detail-route";
import {
  planChoice,
  rememberPlanChoice,
  type TransferScope,
} from "@/lib/planning/plan-transfer";
import { PlanTransferDialog, TransferButton } from "./plan-transfer";
import { SemesterExport } from "./study-export";
import {
  studyScope,
  pruneStudyResults,
  forgetStudy,
  recentStudy,
  activeStudy,
  rememberStudyCopy,
  requestedStudyView,
} from "@/lib/planning/study-session";
import { AuditRole, auditName } from "./audit-identity";
import { AuditOverview } from "./audit-overview";
import { progressProgram } from "@/lib/planning/programs";
import { calculateGpa, displayGpa } from "@/lib/gpa/calculation";
import { courseCampus } from "@/lib/planning/schedule";
import { PlannerArtwork } from "./planner-paper";
import {
  PlanningDialog,
  PlanningSurface,
  PlanningShell,
} from "./planning-surface";
import { useActionNotice } from "@/hooks/use-action-notice";
import { FeatureSyncStatus } from "@/components/sync/feature-sync-status";
import { trackUmamiEvent } from "@/components/analytics/umami-analytics";
import { Button } from "@/components/ui/button";
import {
  type CSSProperties,
  useMemo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import dynamic from "next/dynamic";
import { DropdownMenu } from "radix-ui";
import {
  Iconify,
  FileUp,
  CalendarDays,
  GitBranch,
  BookOpen,
} from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page-header";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { usePreferences } from "@/hooks/use-preferences";
import { useDraftGuard } from "@/components/forms/draft-guard";
import { text } from "@/lib/i18n";
import { serializePlan, type Plan } from "@/lib/planning/model";
import { extractPlan } from "@/lib/planning/pdf";
import { periodLabel } from "@/lib/planning/reference-profile";
import {
  parseCampus,
  pinnedCampus,
  referenceDestination,
  insertReferenceCourse,
  prepareAssignment,
  type Destination,
} from "@/lib/planning/reference-placement";
import { ReferenceTarget } from "./reference-target";
import {
  assignmentLookup,
  fixedCatalogCredits,
} from "@/lib/planning/course-catalog";
import { assignRequirement } from "@/lib/planning/groups";
import { pruneAllocations } from "@/lib/planning/snapshots";
import {
  clearActivePlan,
  removeReportSource,
} from "@/lib/planning/report-sources";
import { importPlanningFiles } from "@/lib/planning/batch-import";
import {
  batchLimits,
  planningBatches,
  importLimits,
} from "@/lib/planning/import-limits";
import { ImportRecovery, type Recovery } from "./import-recovery";
import { readPlanBackup } from "@/lib/planning/backup";
import { ImportGuard } from "@/lib/planning/import-guard";
import {
  importProfile,
  type ImportProfile,
} from "@/lib/planning/import-profile";
import {
  plannedPlacement,
  boardCourses,
  nextSemester,
  semesterLabel,
  semesterCampus,
} from "@/lib/planning/workspace";
import { browserUuid } from "@/lib/uuid";
import { PlanningCatalogProvider, usePlanningCatalog } from "./course-catalog";
import { CourseInspector, useCourseInspection } from "./course-inspector";
import {
  planningScope,
  subscribePlanningScope,
} from "@/lib/planning/client-sync";
import { usePlanningWorkspace } from "./use-planning-workspace";
import { PlanLibrary } from "./plan-library";
import { PlanRecoveryNotice } from "./plan-recovery";
import { useProgressProgram } from "./use-progress-program";
import { PlanningBarProvider, PlanningToolbar } from "./planning-toolbar";
import { PlanningExchange } from "./planning-exchange";
import {
  scenarioPlan,
  editScenario,
  createScenario,
} from "@/lib/planning/scenarios";
import { semesterCatalogCode } from "@/lib/planning/simulation";
import type { ProgramChoice } from "./reference-browser";
import { ImportGuide } from "./import-guide";
// The board depends on browser storage and the current personal scenario.
const SemesterBoard = dynamic(
  () => import("./semester-board").then((m) => m.SemesterBoard),
  { ssr: false },
);
import { ProgressNavigation } from "./progress-navigation";
const RequirementMap = dynamic(() =>
  import("./requirement-map").then((m) => m.RequirementMap),
);
const SampleGallery = dynamic(() =>
  import("./sample-gallery").then((m) => m.SampleGallery),
);
const EducationBrowser = dynamic(() =>
  import("./education-browser").then((m) => m.EducationBrowser),
);
const ReferenceBrowser = dynamic(() =>
  import("./reference-browser").then((m) => m.ReferenceBrowser),
);
export function PlanningWorkspace() {
  const account = useSyncExternalStore(
    subscribePlanningScope,
    planningScope,
    () => null,
  );
  return (
    <PlanningWorkspaceCatalog key={account ?? "guest"} account={account} />
  );
}
function PlanningWorkspaceCatalog({ account }: { account: string | null }) {
  const [catalogTerm, setCatalogTerm] = useState("");
  return (
    <PlanningCatalogProvider campus="COL" term={catalogTerm}>
      <PlanningWorkspaceBody
        account={account}
        onCatalogTermChange={setCatalogTerm}
      />
    </PlanningCatalogProvider>
  );
}
function PlanningWorkspaceBody({
  account,
  onCatalogTermChange,
}: {
  account: string | null;
  onCatalogTermChange: (value: string) => void;
}) {
  const { locale } = usePreferences();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const workspace = usePlanningWorkspace(account);
  const { storageError, persist } = workspace;
  const auth = authClient.useSession();
  // A guest is also the transient scope while SyncProvider resolves the
  // account. Never prune a user's results using that temporary board.
  const verified = auth.data?.user.emailVerified ? auth.data.user.id : null;
  const ready = workspace.ready && !auth.isPending && account === verified;
  const [selectedPlan, setSelectedPlan] = useState<string | null>();
  const [transferScope, setTransferScope] = useState<TransferScope | null>(
    null,
  );
  function selectPlan(id: string | null) {
    setSelectedPlan(id);
    rememberPlanChoice(account, id);
    // An old share/timetable link must not undo an explicit plan change.
    const params = new URLSearchParams(location.search);
    if (params.has("plan") || params.has("term")) {
      params.delete("plan");
      params.delete("term");
      try {
        replaceDetailParams(params);
      } catch {
        /* History can be read-only. */
      }
    }
  }
  const activePlan =
    selectedPlan === undefined && ready
      ? planChoice(
          workspace.plan,
          account,
          new URLSearchParams(location.search),
        )
      : workspace.plan.scenarios?.some((s) => s.id === selectedPlan)
        ? (selectedPlan ?? null)
        : null;
  const plan = useMemo(
    () => scenarioPlan(workspace.plan, activePlan),
    [workspace.plan, activePlan],
  );
  const grades = useMemo(() => calculateGpa(plan), [plan]);
  const saved =
    workspace.saved === JSON.stringify(workspace.plan)
      ? JSON.stringify(plan)
      : workspace.saved;
  const setPlan = (value: Plan | ((previous: Plan) => Plan)) =>
    workspace.setPlan((current) =>
      editScenario(current, activePlan, (p) =>
        typeof value === "function" ? value(p) : value,
      ),
    );
  const [tab, setTab] = useState<"board" | "map" | "official" | "import">(
    "board",
  );
  const [referenceMode, setReferenceMode] = useState<
    "catalog" | "mine" | "education" | null
  >(null);
  function visitTab(next: typeof tab) {
    rememberStudyView("planView", next);
    setTab(next);
  }
  function visitProgress(next: NonNullable<typeof referenceMode>) {
    rememberStudyView("progressView", next);
    setReferenceMode(next);
  }
  const [choice, choose] = useState<ProgramChoice | null>(null);
  const scope = studyScope(account, activePlan);
  useLayoutEffect(() => {
    if (ready && !storageError) pruneStudyResults(workspace.plan, account);
  }, [ready, storageError, workspace.plan, account]);
  const resume = useMemo(
    () => (ready && tab === "board" ? recentStudy(scope, plan) : null),
    [ready, scope, plan, tab],
  );
  function resumeStudy(program: ProgramChoice, restore = false) {
    choose({ id: program.id, version: program.version });
    setJump(true);
    if (!restore) {
      rememberStudyView("progressView", "catalog");
      rememberStudyView("planView", "map");
    }
    setReferenceMode("catalog");
    setTab("map");
  }
  const [exampleProgram, setExampleProgram] = useState<number>();
  const [jump, setJump] = useState(true);
  const [progressId, focusProgram] = useProgressProgram(scope, plan, ready);
  const [arrival, setArrival] = useState<string | null>(null);
  const mine = referenceMode
    ? referenceMode === "mine"
    : plan.requirements.length > 0;
  const shown = useMemo(
    () => progressProgram(plan, progressId),
    [plan, progressId],
  );
  const savedReference = plan.programs.find(
    (p) => p.reference && !plan.hiddenPrograms?.includes(p.code ?? ""),
  )?.reference;
  function openPrograms(balance = false, program?: Plan["programs"][number]) {
    choose(null);
    if (program) focusProgram(program.id);
    setJump(balance);
    visitProgress("catalog");
    visitTab("map");
  }
  const catalog = usePlanningCatalog();
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useActionNotice();
  const [progress, setProgress] = useState("");
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [backup, setBackup] = useState<Plan | null>(null);
  const backupInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null),
    profile = useRef<ImportProfile | null>(null);
  const guard = useRef(new ImportGuard());
  const assignments = useRef<AbortController | null>(null);
  function assignmentSignal() {
    assignments.current ??= new AbortController();
    return assignments.current.signal;
  }
  function cancelAssignments() {
    assignments.current?.abort();
    assignments.current = null;
  }
  useLayoutEffect(() => cancelAssignments, [activePlan, tab, referenceMode]);
  const selectedFromLink = useRef(false);
  useEffect(() => {
    if (!ready || selectedFromLink.current) return;
    selectedFromLink.current = true;
    // A different incoming link always wins. Some embedded browsers have
    // no navigation timing entry, so match the saved address directly.
    const parameters = new URLSearchParams(location.search);
    const id = parameters.get("plan");
    const restored = planChoice(workspace.plan, account, parameters);
    const currentScope = studyScope(account, restored);
    const last = activeStudy(currentScope)
      ? recentStudy(currentScope, scenarioPlan(workspace.plan, restored))
      : null;
    if (last && activeStudy(currentScope, last)) {
      queueMicrotask(() => {
        setSelectedPlan(restored);
        resumeStudy(last, true);
      });
      return;
    }
    const semester = parameters.get("term");
    if (
      semester &&
      /^(Autumn|Spring|Summer)20\d{2}$/.test(semester) &&
      (!id || workspace.plan.scenarios?.some((s) => s.id === id))
    )
      queueMicrotask(() => setArrival(semester));
    if (!semester && !id && !parameters.has("tool")) {
      const requestedView =
        requestedStudyView(parameters).tab ??
        readStudyView("planView", "board");
      if (requestedView !== "board")
        queueMicrotask(() => {
          if (requestedView === "map")
            setReferenceMode(
              readStudyView(
                "progressView",
                scenarioPlan(workspace.plan, restored).requirements.length
                  ? "mine"
                  : "catalog",
              ),
            );
          setTab(requestedView);
        });
    }
    if (parameters.get("tool") === "education")
      queueMicrotask(() => {
        setReferenceMode("education");
        setTab("map");
      });
    if (parameters.get("tool") === "requirements")
      queueMicrotask(() => {
        setReferenceMode("catalog");
        setJump(false);
        setTab("map");
      });
    queueMicrotask(() => setSelectedPlan(restored));
  }, [ready, account, workspace.plan]);
  const {
    selected: inspected,
    inspect,
    navigate,
    close: closeInspection,
    opener: inspectionOpener,
  } = useCourseInspection();
  const fingerprint = JSON.stringify(plan);
  useEffect(() => {
    const current = guard.current;
    return () => current.invalidate();
  }, []);
  useDraftGuard(
    busy || (ready && !!plan.documents.length && fingerprint !== saved),
  );
  function update(fn: (p: Plan) => Plan) {
    guard.current.invalidate();
    setBusy(false);
    setPlan((p) => pruneAllocations(fn(p)));
  }
  function switchPlan(id: string | null) {
    cancelAssignments();
    guard.current.invalidate();
    setRecovery(null);
    setReferenceMode(null);
    choose(null);
    setExampleProgram(undefined);
    setJump(true);
    selectPlan(id);
    setTarget(undefined);
    setEducationTarget(undefined);
    setArrival(null);
    closeInspection();
  }
  const canTransfer = ready && !busy && !!workspace.plan.scenarios?.length;
  async function importFiles(
    files: File[],
    autoSplit = false,
    selected = profile.current,
  ) {
    if (!files.length) return;
    cancelAssignments();
    const token = guard.current.start();
    profile.current = null;
    setMessage("");
    const limits = batchLimits(files);
    if (!autoSplit && limits.length) {
      setRecovery({
        kind: "batch",
        limits,
        files,
        profile: selected,
        target: activePlan,
        batches: planningBatches(files).length,
      });
      if (fileInput.current) fileInput.current.value = "";
      return;
    }
    const choice = selected ? importProfile(selected) : null;
    const recoverable = new Map<number, Plan>();
    setRecovery(null);
    setBusy(true);
    try {
      const result = await importPlanningFiles(files, {
        existing: plan,
        replace: false,
        autoSplit,
        recover: (file, plan) => recoverable.set(file, plan),
        signal: token.signal,
        extract: async (file) =>
          (
            await extractPlan(
              file as File,
              choice?.source ?? "auto",
              token.signal,
            )
          ).plan,
        progress: (done, total, batch, batches) => {
          if (guard.current.current(token.generation))
            setProgress(
              (batches > 1
                ? t(
                    `Batch ${batch}/${batches} · `,
                    `第 ${batch}/${batches} 批 · `,
                  )
                : "") + `${done}/${total}`,
            );
        },
      });
      if (!guard.current.current(token.generation)) return;
      const { imported, updated, unchanged, stale, failed, empty } = result;
      const recognized = imported + unchanged + stale;
      if (result.issues.length)
        setRecovery({
          kind: "results",
          target: activePlan,
          issues: result.issues,
          plans: recoverable,
          imported,
        });
      if (imported) {
        setPlan(result.plan);
        if (result.plan.requirements.length) setReferenceMode("mine");
        visitTab("board");
      }
      trackUmamiEvent("planning_import", {
        area: "planning_reports",
        operation: "pdf",
        status: recognized
          ? failed || empty
            ? "partial"
            : "success"
          : "empty",
        count: imported,
        path: "/planning",
      });
      if (!recognized) {
        if (result.issues.length) return;
        setMessage(
          t(
            "No academic records found. Choose a BDP text PDF or a plan backup.",
            "未找到学业记录，请选择 BDP 文本 PDF 或规划备份。",
          ),
        );
        return;
      }
      setMessage(
        [
          imported &&
            t(
              `${imported} report${imported === 1 ? "" : "s"} imported.`,
              `已导入 ${imported} 份报告。`,
            ),
          imported &&
            result.plan.documents.some(
              (d) => d.source !== "manual" && !d.transferTranscript,
            ) &&
            t(
              "Review campuses on the semester board.",
              "请在学期板核对各学期校区。",
            ),
          updated &&
            t(
              `Updated ${updated} course${updated === 1 ? "" : "s"}.`,
              `已更新 ${updated} 门课程。`,
            ),
          unchanged &&
            t(
              `Skipped ${unchanged} duplicate report${unchanged === 1 ? "" : "s"}.`,
              `跳过 ${unchanged} 份重复报告。`,
            ),
          stale &&
            t(
              `Skipped ${stale} older report${stale === 1 ? "" : "s"} or incomplete ${stale === 1 ? "copy" : "copies"}. Kept existing results.`,
              `跳过 ${stale} 份旧报告或信息较少的副本，已保留原有结果。`,
            ),
          failed &&
            t(
              `${failed} file${failed === 1 ? " needs" : "s need"} attention.`,
              `${failed} 个文件需要处理。`,
            ),
          empty &&
            t(
              `${empty} file${empty === 1 ? "" : "s"} contained no academic records.`,
              `${empty} 个文件未找到学业记录。`,
            ),
        ]
          .filter(Boolean)
          .join(locale === "zh" ? "" : " "),
      );
    } catch {
      if (guard.current.current(token.generation))
        trackUmamiEvent("planning_import", {
          area: "planning_reports",
          operation: "pdf",
          status: "error",
          path: "/planning",
        });
      if (guard.current.current(token.generation))
        setMessage(
          t(
            "The import stopped. Check your current plan and try one BDP PDF at a time.",
            "导入中断。请先核对当前规划，再逐份导入 BDP PDF。",
          ),
        );
    } finally {
      if (guard.current.current(token.generation)) {
        setBusy(false);
        setProgress("");
      }
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  function removeFromActivePlan(expected: Plan, id: string | null) {
    // Re-import can reuse a document ID. A dialog refers to one exact
    // scenario revision, including grades and links at the time it opened.
    const changed = t(
      "Your plan changed. Review the sources again.",
      "规划已更新，请重新核对来源。",
    );
    if (busy || !ready || JSON.stringify(expected) !== fingerprint) {
      setMessage(changed);
      return;
    }
    cancelAssignments();
    try {
      update((current) => {
        if (JSON.stringify(current) !== fingerprint)
          throw Error("stale_report");
        if (id === null) return clearActivePlan(current);
        const next = removeReportSource(current, id);
        if (next === current) throw Error("report_preserved");
        return next;
      });
      if (id === null) forgetStudy(scope, null);
      setMessage(
        id === null
          ? t("Current plan cleared.", "已清空当前方案。")
          : t("Source removed.", "已移除来源。"),
      );
    } catch (error) {
      setMessage(
        error instanceof Error && error.message === "stale_report"
          ? changed
          : t(
              "This source could not be removed safely. Check linked courses first.",
              "暂时无法安全移除此来源，请先核对关联的课程。",
            ),
      );
    }
  }
  function oversizedBackup(size: number, archive?: Blob) {
    setRecovery({
      kind: "results",
      target: activePlan,
      issues: [
        {
          file: 1,
          kind: "limit",
          limits: [{ key: "json", actual: size, maximum: importLimits.json }],
        },
      ],
      plans: new Map(),
      imported: 0,
      archive,
    });
  }
  function exportBackup() {
    const type = "application/json";
    const serialized = serializePlan(workspace.plan);
    let blob = new Blob([serialized], { type });
    if (blob.size > importLimits.json) {
      blob = new Blob([JSON.stringify(JSON.parse(serialized))], { type });
      if (blob.size > importLimits.json) {
        oversizedBackup(blob.size, blob);
        return;
      }
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = archiveFilename("course-atlas-plan.json");
    link.click();
    URL.revokeObjectURL(url);
  }
  async function previewBackup(file?: File) {
    if (!file) return;
    cancelAssignments();
    const token = guard.current.start();
    setMessage("");
    setRecovery(null);
    try {
      if (file.size > importLimits.json) {
        oversizedBackup(file.size);
        return;
      }
      const incoming = await readPlanBackup(file, token.signal);
      if (guard.current.current(token.generation)) setBackup(incoming);
    } catch {
      if (guard.current.current(token.generation))
        setMessage(
          t(
            "Invalid planning backup. Choose an exported JSON file under 4 MB.",
            "规划备份无效，请选择本站导出的 JSON 文件，大小不超过 4 MB。",
          ),
        );
    } finally {
      if (backupInput.current) backupInput.current.value = "";
    }
  }
  const [selectedTarget, setTarget] = useState<Destination>();
  const [educationTarget, setEducationTarget] = useState<Destination>();
  const progressTarget = selectedTarget?.term ?? nextSemester();
  const progressCampus =
    pinnedCampus(plan, progressTarget) ??
    selectedTarget?.campus ??
    semesterCampus(plan, progressTarget);
  const target = { term: progressTarget, campus: progressCampus };
  const education = tab === "map" && referenceMode === "education";
  const destination = education && educationTarget ? educationTarget : target;
  const planned = inspected?.requirementId
    ? plannedPlacement(plan, inspected.code)
    : undefined;
  const inspectionTerm = planned?.term ?? destination.term;
  const inspectionCampus = planned
    ? courseCampus(plan, planned.course, planned.term)
    : destination.campus;
  const referenceTerm =
    inspectionTerm === "credit" || inspectionTerm === "unassigned"
      ? ""
      : semesterCatalogCode(inspectionTerm);
  function destinationLabel(term: string, campus: string) {
    return (
      semesterLabel(term, locale) +
      (term === "unassigned" || term === "credit" ? "" : " · " + campus)
    );
  }
  function obstacle(code: { subject: string; number: string }) {
    const dest = referenceDestination(plan, code, destination);
    const where = destinationLabel(dest.term, dest.campus);
    switch (dest.blocked) {
      case "campus":
        return t(
          `This semester is set to ${where}. Use that campus or update the semester from Plans.`,
          `规划已指定 ${where}。请按此校区选课，或先在学期规划更改校区。`,
        );
      case "planned":
        return t(
          `Already in your plan for ${where}. Move it from Plans to change semesters.`,
          `这门课已安排在 ${where}。可在学期规划中移动它。`,
        );
      case "recorded":
        return t(
          `Your records already include this course · ${where}.`,
          `已有此课程记录 · ${where}。`,
        );
    }
  }
  const targetControl = (
    <ReferenceTarget
      locale={locale}
      plan={plan}
      target={target}
      change={(v) => {
        cancelAssignments();
        setTarget(v);
      }}
    />
  );
  async function addCourse(
    code: { subject: string; number: string },
    requirementId?: string,
  ) {
    const signal = assignmentSignal();
    try {
      if (!requirementId) {
        const reason = obstacle(code);
        if (reason) {
          setMessage(reason);
          return;
        }
        update((current) =>
          insertReferenceCourse(current, code, destination, browserUuid),
        );
        setMessage(
          code.subject +
            " " +
            code.number +
            " · " +
            t("Added", "已加入") +
            " · " +
            destinationLabel(destination.term, destination.campus),
        );
        closeInspection();
        return;
      }
      const lookup = assignmentLookup(
        prepareAssignment(plan, code, target),
        requirementId,
        code,
        target.term,
      );
      const credits = await fixedCatalogCredits(catalog.reader, lookup, signal);
      if (signal.aborted) return;
      update((current) => {
        const prepared = prepareAssignment(current, code, target);
        const actual = assignmentLookup(
          prepared,
          requirementId,
          code,
          target.term,
        );
        if (
          actual.term !== lookup.term ||
          actual.campus !== lookup.campus ||
          actual.homeCampus !== lookup.homeCampus ||
          actual.career !== lookup.career ||
          JSON.stringify(actual.campuses) !== JSON.stringify(lookup.campuses)
        )
          throw Error("placement_changed");
        const next = assignRequirement(
          prepared,
          requirementId,
          code,
          target.term,
          credits,
          browserUuid,
          lookup.campus,
        );
        return next === prepared ? current : next;
      });
      closeInspection();
      setArrival(target.term);
      visitTab("board");
    } catch (err) {
      if (signal.aborted) return;
      setMessage(
        err instanceof Error && err.message === "placement_changed"
          ? t(
              "The term or campus changed. Check the new destination and try again.",
              "学期或校区已改变，请核对新位置后重试。",
            )
          : t(
              "Can't add this course. Check your records, the requirement and remaining space.",
              "无法加入。请核对已有课程、要求和计划容量。",
            ),
      );
    }
  }
  const rows = boardCourses(plan),
    counts = {
      completed: 0,
      "in-progress": 0,
      planned: 0,
      unknown: 0,
      withdrawn: 0,
      dropped: 0,
      failed: 0,
    };
  rows.forEach((r) => counts[r.course.status]++);
  return (
    <PlanningCatalogProvider
      campus={
        tab === "map" || tab === "official" ? inspectionCampus : catalog.campus
      }
      term={tab === "map" || tab === "official" ? referenceTerm : catalog.term}
    >
      <div
        className="rr-block min-h-[100vh] bg-background text-foreground"
        data-analytics-area="planning"
      >
        <AppHeader active="planning" />
        <PlanningBarProvider>
          <PlanningShell
            id="main-content"
            tabIndex={-1}
            className="max-w-[1600px]"
          >
            <PageHeader
              className="mb-2 gap-x-2 gap-y-1 sm:mb-3 max-sm:[&>div:first-child]:contents sm:[&>div:first-child]:flex sm:[&>div:first-child]:max-w-full sm:[&>div:first-child]:flex-wrap sm:[&>div:first-child]:items-center sm:[&>div:first-child]:gap-x-5 max-sm:[&>div>p]:order-3 max-sm:[&>div>p]:basis-full sm:[&>div>p]:mt-0"
              title={
                <span className="flex items-center gap-2 sm:gap-3 max-[350px]:[&>svg]:hidden">
                  <PlannerArtwork />
                  {t("Semester planning", "学期规划")}
                </span>
              }
              description={
                <span className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-meta text-muted-foreground [&_>span]:inline-flex [&_>span]:items-center [&_>span]:gap-1">
                  <FeatureSyncStatus feature="planning" locale={locale} />
                  <span>
                    <Iconify iconify="lucide:shield-check" size={15} />
                    {storageError
                      ? t("Local save unavailable", "本地保存不可用")
                      : saved === fingerprint
                        ? t("Saved on this device", "已自动保存到此设备")
                        : t("Private workspace", "私密工作区")}
                  </span>
                </span>
              }
              actions={
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger asChild>
                    <Button
                      variant="ghost"
                      className="max-sm:gap-1 max-sm:has-[>svg]:px-1"
                      title={t("Backup and import", "备份与导入")}
                      aria-label={t("Backup and import", "备份与导入")}
                    >
                      <Iconify iconify="lucide:folder-input" size={16} />
                      <span className="max-[510px]:hidden">
                        {t("Backup and import", "备份与导入")}
                      </span>
                      <span className="max-[410px]:hidden min-[511px]:hidden">
                        {t("Backup", "备份与导入")}
                      </span>
                      <Iconify iconify="lucide:chevron-down" size={14} />
                    </Button>
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Portal>
                    <PlanningSurface>
                      <DropdownMenu.Content
                        align="end"
                        sideOffset={5}
                        collisionPadding={12}
                        className="z-[8500] grid min-w-48 rounded-md border border-border bg-card p-1 text-control shadow-md [&_[data-disabled]]:opacity-50 [&_[data-highlighted]]:bg-muted [&_[role=menuitem]]:flex [&_[role=menuitem]]:min-h-11 [&_[role=menuitem]]:items-center [&_[role=menuitem]]:gap-2 [&_[role=menuitem]]:rounded-sm [&_[role=menuitem]]:px-3"
                      >
                        <DropdownMenu.Item
                          data-analytics-action="planning_backup_export"
                          disabled={!ready}
                          onSelect={exportBackup}
                        >
                          <Iconify iconify="lucide:download" size={16} />
                          {t("Export backup", "导出备份")}
                        </DropdownMenu.Item>
                        <DropdownMenu.Item
                          data-analytics-action="planning_backup_import"
                          disabled={!ready || busy}
                          onSelect={() => backupInput.current?.click()}
                        >
                          <FileUp size={16} />
                          {t("Import backup", "导入备份")}
                        </DropdownMenu.Item>
                        <DropdownMenu.Item
                          data-analytics-action="planning_pdf_import"
                          disabled={busy}
                          onSelect={() => {
                            profile.current = null;
                            fileInput.current?.click();
                          }}
                        >
                          <FileUp size={16} />
                          {busy
                            ? progress
                            : t("Import BDP PDFs", "导入 BDP PDF")}
                        </DropdownMenu.Item>
                      </DropdownMenu.Content>
                    </PlanningSurface>
                  </DropdownMenu.Portal>
                </DropdownMenu.Root>
              }
            />
            {process.env.NEXT_PUBLIC_WAHO_SANDBOX === "1" && (
              <p
                data-dev-reference
                className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 border-l-2 border-teal-600 pl-2 text-meta text-[#285b52]"
              >
                <strong className="font-semibold">
                  DEV ·{" "}
                  {process.env.NEXT_PUBLIC_WAHO_REFERENCE_SOURCE === "archive"
                    ? "release02"
                    : t("Sample data", "样例数据")}
                </strong>
                <span>
                  {process.env.NEXT_PUBLIC_WAHO_REFERENCE_SOURCE === "archive"
                    ? t(
                        "Dec 2026 reference library with selected catalog entries. Sections and progress are simulated.",
                        "使用 2026 年 12 月资料库和部分目录。班次与学习进度为模拟数据。",
                      )
                    : t(
                        "DEV programs, GE rules, course offerings and progress are simulated.",
                        "DEV 专业、通识规则、开课信息和学习进度均为模拟数据。",
                      )}
                </span>
              </p>
            )}
            <PlanningToolbar
              title={
                workspace.plan.scenarios?.find((s) => s.id === activePlan)
                  ?.title ?? t("My academic plan", "我的学业规划")
              }
              locale={locale}
            >
              <PlanLibrary
                recovery={workspace.recovery}
                workspace={workspace.plan}
                update={workspace.setPlan}
                active={activePlan}
                select={switchPlan}
                locale={locale}
                disabled={!ready || busy}
              />
              {canTransfer && (
                <TransferButton
                  locale={locale}
                  scope={{ kind: "schedule" }}
                  onOpen={setTransferScope}
                />
              )}
              <SemesterExport
                key={"export:" + (activePlan ?? "")}
                plan={plan}
                locale={locale}
                disabled={!ready || busy}
              />
              <PlanningExchange
                key={activePlan ?? ""}
                plan={plan}
                title={
                  workspace.plan.scenarios?.find((s) => s.id === activePlan)
                    ?.title ?? t("My semester plan", "我的学期规划")
                }
                account={account}
                locale={locale}
                update={update}
                disabled={!ready || busy}
              />
            </PlanningToolbar>
            <PlanRecoveryNotice
              recovery={workspace.recovery}
              select={switchPlan}
              locale={locale}
              disabled={!ready || busy || !!transferScope}
            />
            {transferScope && (
              <PlanTransferDialog
                locale={locale}
                initial={transferScope}
                active={activePlan}
                workspace={workspace.plan}
                commit={workspace.transfer}
                temporary={!!workspace.recovery.temporary}
                backup={exportBackup}
                onClose={() => setTransferScope(null)}
                onApplied={(id) => {
                  switchPlan(id);
                  visitTab("board");
                }}
              />
            )}
            <input
              ref={fileInput}
              type="file"
              accept=".pdf"
              multiple
              hidden
              aria-label={t("Import BDP reports", "导入 BDP 报告")}
              onChange={(e) =>
                void importFiles(Array.from(e.target.files ?? []))
              }
            />
            <input
              ref={backupInput}
              type="file"
              accept=".json,application/json"
              hidden
              aria-label={t("Import planning backup", "导入规划备份")}
              onChange={(e) => void previewBackup(e.target.files?.[0])}
            />
            {busy && (
              <div
                className="m-[12px_0] flex flex-wrap items-center gap-2 rounded-[8px] p-[12px_16px] text-control [background:var(--subtle-surface)]"
                role="status"
              >
                {t("Reading reports on your device…", "正在此设备上读取报告…")}{" "}
                {progress}
                <Button
                  variant="outline"
                  onClick={() => {
                    guard.current.invalidate();
                    setBusy(false);
                  }}
                >
                  {t("Cancel", "取消")}
                </Button>
              </div>
            )}
            {message && (
              <p
                className="m-[12px_0] flex flex-wrap items-center gap-2 rounded-[8px] p-[12px_16px] text-control [background:var(--subtle-surface)]"
                role="status"
              >
                {message}
              </p>
            )}
            {recovery && recovery.target === activePlan && !busy && (
              <ImportRecovery
                state={recovery}
                locale={locale}
                onDismiss={() => setRecovery(null)}
                onBatch={(files, selected) =>
                  void importFiles(files, true, selected)
                }
                canCreate={(workspace.plan.scenarios?.length ?? 0) < 20}
                create={(incoming) => {
                  const titles = new Set(
                    workspace.plan.scenarios?.map((s) => s.title),
                  );
                  let ordinal = 1;
                  const titleFor = (n: number) =>
                    t("BDP report " + n, "BDP 报告 " + n);
                  while (titles.has(titleFor(ordinal))) ordinal++;
                  const title = titleFor(ordinal);
                  const id = browserUuid();
                  workspace.setPlan((current) =>
                    createScenario(current, title, id, incoming),
                  );
                  return title;
                }}
              />
            )}
            {storageError && (
              <p
                role="alert"
                className="m-[12px_0] flex flex-wrap items-center gap-2 rounded-[8px] p-[12px_16px] text-control [background:var(--subtle-surface)]"
              >
                {t(
                  "Your browser could not save this plan. Export a backup to keep your changes.",
                  "浏览器暂时无法保存规划，请导出备份保留修改。",
                )}
              </p>
            )}
            <nav
              className="mb-3 flex border-b border-border sm:mb-4 [&>div]:flex [&>div]:w-full [&>div]:gap-1 max-[700px]:[&>div]:grid max-[700px]:[&>div]:grid-cols-[1fr_1fr_1.25fr_1.16fr] max-[700px]:[&>div]:gap-0"
              data-planning-views=""
              aria-label={t("Planning views", "规划视图")}
            >
              <div>
                {(
                  [
                    {
                      id: "board",
                      en: "Plans",
                      zh: "学期规划",
                      Icon: CalendarDays,
                    },
                    {
                      id: "map",
                      en: "Progress",
                      zh: "学业进度",
                      Icon: GitBranch,
                    },
                    {
                      id: "official",
                      en: "Four-year examples",
                      zh: "四年示例",
                      Icon: BookOpen,
                    },
                    {
                      id: "import",
                      en: "Reports",
                      zh: "导入与报告",
                      Icon: FileUp,
                    },
                  ] as const
                ).map((item) => (
                  <Button
                    variant="ghost"
                    className="h-auto min-h-11 min-w-0 rounded-none border-b-2 border-transparent text-muted-foreground aria-[current=page]:border-primary aria-[current=page]:font-semibold aria-[current=page]:text-primary max-[700px]:gap-0 max-[700px]:text-meta max-[700px]:leading-tight max-[700px]:whitespace-normal max-[700px]:has-[>svg]:px-0.5 max-[700px]:[&_svg]:hidden"
                    key={item.id}
                    disabled={!ready}
                    data-analytics-action="planning_view"
                    data-analytics-label={item.id}
                    aria-current={tab === item.id ? "page" : undefined}
                    onClick={() => {
                      if (item.id === "official")
                        setExampleProgram(
                          choice?.id ?? savedReference?.programId,
                        );
                      visitTab(item.id);
                    }}
                  >
                    <item.Icon size={17} />
                    {t(item.en, item.zh)}
                  </Button>
                ))}
              </div>
            </nav>
            {ready && tab === "board" && (
              <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-control">
                {shown && (
                  <div
                    className="mr-auto flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-meta font-medium text-muted-foreground"
                    data-telemetry-private
                  >
                    <AuditRole plan={plan} program={shown} locale={locale} />
                    <span className="min-w-0 wrap-anywhere">
                      {shown.reference && "BDP · "}
                      {auditName(shown, locale)}
                      {shown.reference && " · " + shown.reference.label}
                    </span>
                  </div>
                )}
                <Button
                  asChild
                  variant="ghost"
                  className="text-teal-800 tabular-nums hover:bg-teal-50 hover:text-teal-950"
                >
                  <a
                    href={activePlan ? "/gpa#plan=" + activePlan : "/gpa"}
                    className="rr-block"
                    data-telemetry-private
                    data-planning-gpa
                    title={t(
                      "GPA calculator · based on recorded grades",
                      "GPA 计算器 · 根据已有成绩估算",
                    )}
                  >
                    <Iconify iconify="lucide:calculator" size={16} />
                    {grades.total.gpa === null
                      ? t("GPA calculator", "GPA 计算器")
                      : t("Cumulative GPA", "累计 GPA") +
                        " " +
                        displayGpa(grades.total.gpa)}
                    <Iconify iconify="lucide:arrow-up-right" size={14} />
                  </a>
                </Button>
                <Button variant="ghost" onClick={() => openPrograms()}>
                  <Iconify iconify="lucide:git-branch" size={16} />
                  {t("Browse requirements", "查找专业要求")}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => openPrograms(true, shown)}
                >
                  <Iconify iconify="lucide:calendar-days" size={16} />
                  {t("Balance semesters", "多学期排课")}
                </Button>
                {resume && (
                  <Button
                    data-resume-study=""
                    variant="ghost"
                    className="h-auto min-h-11 max-w-full whitespace-normal text-primary"
                    onClick={() => resumeStudy(resume)}
                  >
                    <Iconify iconify="lucide:history" size={16} />
                    {t("Resume preview", "继续上次预览")} · {resume.code}
                  </Button>
                )}
              </div>
            )}
            {(!!rows.length || !!plan.programs.length) && tab === "board" && (
              <details
                className="mb-3 border-b border-border pb-2"
                aria-label={t("Plan overview", "规划概览")}
              >
                <summary className="group flex min-h-10 cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 rounded-md px-1 text-control font-semibold hover:bg-muted sm:gap-x-3 [&::-webkit-details-marker]:hidden">
                  <span
                    aria-hidden="true"
                    className="d-radial-progress text-primary ring-2 ring-border/50 ring-inset"
                    style={
                      {
                        "--d-value": Math.round(
                          (100 * counts.completed) / Math.max(1, rows.length),
                        ),
                        "--d-size": "2rem",
                        "--d-thickness": "3px",
                      } as CSSProperties
                    }
                  >
                    <BookOpen size={14} />
                  </span>
                  <span className="whitespace-nowrap">
                    {t("Plan overview", "规划概览")}
                  </span>
                  <span className="text-meta font-normal text-muted-foreground tabular-nums">
                    {t(
                      `${counts.completed} of ${rows.length} ${rows.length === 1 ? "course" : "courses"} completed`,
                      `${counts.completed}/${rows.length} 门课程已完成`,
                    )}
                  </span>
                  <span
                    aria-hidden="true"
                    className="mx-3 hidden h-1.5 flex-1 overflow-hidden rounded-full bg-border/60 sm:flex"
                  >
                    <span
                      className="bg-[#267063]"
                      style={{
                        width: `${(counts.completed * 100) / Math.max(1, rows.length)}%`,
                      }}
                    />
                    <span
                      className="bg-[#d38a30]"
                      style={{
                        width: `${(counts["in-progress"] * 100) / Math.max(1, rows.length)}%`,
                      }}
                    />
                    <span
                      className="bg-[#7767a7]"
                      style={{
                        width: `${(counts.planned * 100) / Math.max(1, rows.length)}%`,
                      }}
                    />
                  </span>
                  <Iconify
                    iconify="lucide:chevron-down"
                    size={16}
                    className="ms-auto shrink-0 group-open:rotate-180 motion-safe:transition-transform"
                  />
                </summary>
                <AuditOverview
                  plan={plan}
                  locale={locale}
                  setHidden={(code, hidden) =>
                    update((current) => ({
                      ...current,
                      hiddenPrograms: hidden
                        ? [...(current.hiddenPrograms ?? []), code]
                        : current.hiddenPrograms?.filter((c) => c !== code),
                    }))
                  }
                />
                <div className="flex h-1.5 overflow-hidden rounded-full bg-border/60 sm:hidden [&_[data-status=completed]]:bg-[#267063] [&_[data-status=in-progress]]:bg-[#d38a30] [&_[data-status=planned]]:bg-[#7767a7]">
                  {(
                    ["completed", "in-progress", "planned", "unknown"] as const
                  ).map((status) => (
                    <span
                      key={status}
                      data-status={status}
                      style={{
                        width: `${(counts[status] / Math.max(1, rows.length)) * 100}%`,
                      }}
                    />
                  ))}
                </div>
                <div className="filter-match-count mt-2.5 flex flex-wrap gap-5 text-meta text-muted-foreground [&_[data-status='completed']_i]:[background:#267063] [&_[data-status='in-progress']_i]:[background:#d38a30] [&_[data-status='planned']_i]:[background:#7767a7] [&_i]:h-1.5 [&_i]:w-1.5 [&_i]:rounded-full [&_span]:flex [&_span]:items-center [&_span]:gap-[5px]">
                  {(
                    [
                      ["completed", "Completed", "已完成"],
                      ["in-progress", "In progress", "正在修读"],
                      ["planned", "Planned", "已安排"],
                    ] as const
                  ).map(([key, en, zh]) => (
                    <span key={key} data-status={key}>
                      <i />
                      {counts[key]} {t(en, zh)}
                    </span>
                  ))}
                </div>
              </details>
            )}
            {tab === "board" && (
              <SemesterBoard
                key={activePlan ?? ""}
                source={workspace.plan.scenarios?.find(
                  (s) => s.id === activePlan,
                )}
                gpaTerms={grades.terms}
                arrival={arrival}
                onTransfer={canTransfer ? setTransferScope : undefined}
                onArrive={setArrival}
                assignmentSignal={assignmentSignal}
                initialProgram={progressId}
                onProgram={(id) => {
                  focusProgram(id);
                  if (id) setReferenceMode("mine");
                }}
                plan={plan}
                locale={locale}
                update={update}
                persist={persist}
                onCatalogTermChange={onCatalogTermChange}
                onReview={() => visitTab("import")}
                onTermActions={(term) => (
                  <PlanningExchange
                    key={(activePlan ?? "personal") + term}
                    plan={plan}
                    title={
                      workspace.plan.scenarios?.find((s) => s.id === activePlan)
                        ?.title ?? t("My semester plan", "我的学期规划")
                    }
                    account={account}
                    locale={locale}
                    update={update}
                    disabled={!ready || busy}
                    contextTerm={term}
                  />
                )}
              />
            )}
            {tab === "map" && (
              <ProgressNavigation
                locale={locale}
                view={mine ? "mine" : education ? "education" : "catalog"}
                change={(view) => {
                  if (view === "catalog") openPrograms(true, shown);
                  else visitProgress(view);
                }}
              >
                {mine && (
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <Button
                      variant="outline"
                      className="min-h-11"
                      onClick={() => {
                        // This action targets the record currently being checked.
                        // The separate Plan by major tab always opens the full directory.
                        const ref = shown?.reference;
                        if (ref)
                          resumeStudy({
                            id: ref.programId,
                            version: ref.versionId,
                          });
                        else openPrograms(true, shown);
                      }}
                    >
                      <Iconify iconify="lucide:calendar-days" size={16} />
                      {t("Plan remaining courses", "排剩下的课")}
                    </Button>
                    {targetControl}
                  </div>
                )}
              </ProgressNavigation>
            )}
            {education && (
              <EducationBrowser
                key={activePlan ?? "personal"}
                locale={locale}
                plan={plan}
                onCourse={(code, term, campus) => {
                  setEducationTarget({
                    term: periodLabel(term),
                    campus: parseCampus(campus),
                  });
                  inspect(code);
                }}
              />
            )}
            {tab === "map" && !mine && !education && (
              <ReferenceBrowser
                scope={scope}
                key={scope}
                selection={choice}
                choose={choose}
                locale={locale}
                plan={plan}
                backToReports={() => {
                  focusProgram(
                    plan.programs.find(
                      (p) =>
                        p.reference &&
                        p.reference.programId === choice?.id &&
                        (!choice?.version ||
                          p.reference?.versionId === choice.version),
                    )?.id,
                  );
                  setReferenceMode("mine");
                }}
                jumpToBuilder={jump}
                examples={(program) => {
                  setExampleProgram(program);
                  visitTab("official");
                }}
                attach={(p) => {
                  focusProgram(
                    p.programs.find(
                      (a) => !plan.programs.some((b) => b.id === a.id),
                    )?.id,
                  );
                  update(() => p);
                  setReferenceMode("mine");
                  setMessage(
                    t(
                      "Program requirements added. Your course history is unchanged.",
                      "已加入专业要求，原有课程记录不变。",
                    ),
                  );
                }}
                updateGoal={(next) => {
                  guard.current.invalidate();
                  setBusy(false);
                  setPlan(next);
                  setMessage(
                    t(
                      "Goal saved to this plan. Courses and links are unchanged.",
                      "目标已更新，现有课程与关联保持不变。",
                    ),
                  );
                }}
                save={(p, copy, title, settings) => {
                  let settingsSaved = true;
                  let destinationScope = scope;
                  if (copy) {
                    const id = browserUuid();
                    const next = createScenario(workspace.plan, title, id, p);
                    workspace.setPlan(next);
                    destinationScope = studyScope(account, id);
                    settingsSaved = rememberStudyCopy(
                      studyScope(account, id),
                      scenarioPlan(next, id),
                      settings,
                    );
                    selectPlan(id);
                  } else update(() => p);
                  focusProgram(
                    p.programs.find(
                      (a) =>
                        a.reference &&
                        a.reference.programId === choice?.id &&
                        (!choice?.version ||
                          a.reference.versionId === choice.version),
                    )?.id,
                    destinationScope,
                  );
                  const before = new Set(rows.map((r) => r.course.id));
                  const destination = boardCourses(p)
                    .filter(
                      (r) =>
                        !before.has(r.course.id) &&
                        r.course.status === "planned" &&
                        /^(Spring|Summer|Autumn)20\d{2}$/.test(r.term),
                    )
                    .sort((a, b) =>
                      semesterCatalogCode(a.term).localeCompare(
                        semesterCatalogCode(b.term),
                      ),
                    )[0];
                  setArrival(destination?.term ?? null);
                  setReferenceMode("mine");
                  visitTab("board");
                  setMessage(
                    !settingsSaved
                      ? t(
                          "Plan created. This browser could not save its scheduling preferences.",
                          "已创建方案。此浏览器未能保存排课偏好。",
                        )
                      : copy
                        ? t("Separate plan created.", "已创建独立方案。")
                        : t("Proposed courses added.", "课程已加入计划。"),
                  );
                }}
              />
            )}
            {tab === "map" && mine && (
              <RequirementMap
                key={scope}
                plan={plan}
                initialProgram={shown?.id}
                onProgram={focusProgram}
                locale={locale}
                addCourse={addCourse}
                targetLabel={destinationLabel(progressTarget, progressCampus)}
                inspectCourse={inspect}
                onReview={() => visitTab("import")}
              />
            )}
            {inspected && (
              <CourseInspector
                code={inspected.code}
                blockedReason={
                  inspected.requirementId ? undefined : obstacle(inspected.code)
                }
                requirementId={inspected.requirementId}
                plan={plan}
                locale={locale}
                back={closeInspection}
                destination={destinationLabel(inspectionTerm, inspectionCampus)}
                opener={inspectionOpener}
                add={(course) => addCourse(course, inspected.requirementId)}
                inspect={navigate}
              />
            )}
            {tab === "official" && (
              <SampleGallery
                locale={locale}
                addCourse={addCourse}
                programId={exampleProgram}
                destination={{
                  control: targetControl,
                  label: destinationLabel(progressTarget, progressCampus),
                  existing: new Map(
                    rows
                      .filter(
                        (r) =>
                          r.course.kind === "course" &&
                          !["withdrawn", "dropped", "failed"].includes(
                            r.course.status,
                          ),
                      )
                      .map((r) => [
                        r.course.subject + " " + r.course.number,
                        semesterLabel(r.term, locale),
                      ]),
                  ),
                }}
                onPlanProgram={(id) => {
                  setExampleProgram(id);
                  choose(choice?.id === id ? choice : { id, version: 0 });
                  setJump(true);
                  visitProgress("catalog");
                  visitTab("map");
                }}
                onProgram={(id, version) => {
                  setExampleProgram(id);
                  choose(
                    version
                      ? { id, version }
                      : choice?.id === id
                        ? choice
                        : { id, version: 0 },
                  );
                  setJump(false);
                  visitProgress("catalog");
                  visitTab("map");
                }}
              />
            )}
            {tab === "import" && (
              <ImportGuide
                key={activePlan ?? "personal"}
                plan={plan}
                account={account}
                disabled={!ready || busy}
                title={
                  workspace.plan.scenarios?.find((s) => s.id === activePlan)
                    ?.title ?? t("My academic plan", "我的学业规划")
                }
                locale={locale}
                backup={exportBackup}
                onRemove={removeFromActivePlan}
                choose={(value) => {
                  profile.current = value;
                  fileInput.current?.click();
                }}
              />
            )}
          </PlanningShell>
        </PlanningBarProvider>
        <PlanningDialog
          open={backup !== null}
          onOpenChange={(open) => {
            if (!open) setBackup(null);
          }}
          title={t("Restore planning backup", "恢复规划备份")}
          description={t(
            "Restoring replaces the entire planning workspace, including independent plans, calendars and section choices. Signed-in accounts sync it automatically.",
            "恢复后将替换整个规划工作区，包括独立方案、日历与班次选择。登录后会自动同步。",
          )}
          closeLabel={t("Close", "关闭")}
          guard={false}
          closeOnly
        >
          <p className="m-[0_0_16px] text-control leading-[1.6]">
            {backup?.documents.length ?? 0} {t("reports", "份报告")} ·{" "}
            {backup ? boardCourses(backup).length : 0}{" "}
            {t("planning entries", "项规划课程与占位项")}
          </p>
          <div className="flex flex-wrap items-center justify-end gap-2 max-[700px]:justify-start">
            <Button variant="outline" onClick={exportBackup}>
              <Iconify iconify="lucide:download" size={16} />
              {t("Back up current plan", "备份当前规划")}
            </Button>
            <Button
              onClick={() => {
                if (!backup) return;
                guard.current.invalidate();
                cancelAssignments();
                workspace.setPlan(backup);
                selectPlan(null);
                setBackup(null);
                visitTab("board");
                setMessage(t("Planning backup restored.", "规划备份已恢复。"));
              }}
            >
              {t("Restore this backup", "恢复此备份")}
            </Button>
          </div>
        </PlanningDialog>
        <AppFooter />
      </div>
    </PlanningCatalogProvider>
  );
}
