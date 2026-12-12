"use client";
import { PlannerArtwork } from "./planner-paper";
import {
  PlanningDialog,
  PlanningSurface,
  PlanningShell,
} from "./planning-surface";
import { useActionNotice } from "@/hooks/use-action-notice";
import { FeatureSyncStatus } from "@/components/sync/feature-sync-status";
import { trackUmamiEvent } from "@/components/analytics/umami-analytics";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Button } from "@/components/ui/button";
import {
  type CSSProperties,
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
import { emptyPlan, serializePlan, type Plan } from "@/lib/planning/model";
import { extractPlan } from "@/lib/planning/pdf";
import { fixedCatalogCredits } from "@/lib/planning/course-catalog";
import { assignRequirement } from "@/lib/planning/groups";
import { pruneAllocations, removeSnapshot } from "@/lib/planning/snapshots";
import { importPlanningFiles } from "@/lib/planning/batch-import";
import { readPlanBackup } from "@/lib/planning/backup";
import { ImportGuard } from "@/lib/planning/import-guard";
import {
  importProfile,
  type ImportProfile,
} from "@/lib/planning/import-profile";
import {
  addPlanningCourse,
  boardCourses,
  nextSemester,
  semesterLabel,
  assignmentCampus,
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
import { CloudBackup } from "./cloud-backup";
import { PlanLibrary } from "./plan-library";
import { PlanningToolbar } from "./planning-toolbar";
import { PlanningExchange } from "./planning-exchange";
import { scenarioPlan, editScenario } from "@/lib/planning/scenarios";
import { ImportGuide } from "./import-guide";
const SemesterBoard = dynamic(() =>
  import("./semester-board").then((m) => m.SemesterBoard),
);
const RequirementMap = dynamic(() =>
  import("./requirement-map").then((m) => m.RequirementMap),
);
const SampleGallery = dynamic(() =>
  import("./sample-gallery").then((m) => m.SampleGallery),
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
  const { ready, storageError, persist } = workspace;
  const [selectedPlan, selectPlan] = useState<string | null>(null);
  const activePlan = workspace.plan.scenarios?.some(
    (s) => s.id === selectedPlan,
  )
    ? selectedPlan
    : null;
  const plan = scenarioPlan(workspace.plan, activePlan);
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
  const catalog = usePlanningCatalog();
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useActionNotice();
  const [progress, setProgress] = useState("");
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
  useLayoutEffect(() => cancelAssignments, [activePlan]);
  const selectedFromLink = useRef(false);
  useEffect(() => {
    if (!ready || selectedFromLink.current) return;
    selectedFromLink.current = true;
    const id = new URLSearchParams(location.search).get("plan");
    if (id && workspace.plan.scenarios?.some((s) => s.id === id))
      queueMicrotask(() => selectPlan(id));
  }, [ready, workspace.plan.scenarios]);
  const {
    selected: inspected,
    inspect,
    navigate,
    close: closeInspection,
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
  async function importFiles(files: File[]) {
    if (!files.length) return;
    cancelAssignments();
    const token = guard.current.start(),
      choice = profile.current ? importProfile(profile.current) : null;
    profile.current = null;
    setBusy(true);
    setMessage("");
    try {
      const result = await importPlanningFiles(files, {
        existing: plan,
        replace: false,
        signal: token.signal,
        extract: async (file) =>
          (
            await extractPlan(
              file as File,
              choice?.source ?? "auto",
              token.signal,
              choice?.origin ?? "export",
              choice?.auditMode ?? "unknown",
            )
          ).plan,
        progress: (done, total) => {
          if (guard.current.current(token.generation))
            setProgress(`${done}/${total}`);
        },
      });
      if (!guard.current.current(token.generation)) return;
      setPlan(result.plan);
      trackUmamiEvent("planning_import", {
        area: "planning_reports",
        operation: "pdf",
        status: result.imported
          ? result.failed
            ? "partial"
            : "success"
          : "empty",
        count: result.imported,
        path: "/planning",
      });
      if (result.imported) setTab("board");
      setMessage(
        result.imported
          ? t(
              `${result.imported} reports imported. Your plan is ready.`,
              `已导入 ${result.imported} 份报告，课程规划已生成。`,
            ) +
              (result.failed
                ? t(
                    ` ${result.failed} files could not be read.`,
                    ` ${result.failed} 个文件无法读取。`,
                  )
                : "")
          : t(
              "No academic records found. Choose a BDP text PDF or a plan backup.",
              "未找到学业记录，请选择 BDP 文本 PDF 或规划备份。",
            ),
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
            "Import failed. Use up to 12 files, 60 MB total; each PDF must be under 20 MB.",
            "导入失败。每次最多 12 个文件、合计 60 MB，单份 PDF 不超过 20 MB。",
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
  function exportBackup() {
    const url = URL.createObjectURL(
      new Blob([serializePlan(workspace.plan)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "course-atlas-plan.json";
    link.click();
    URL.revokeObjectURL(url);
  }
  async function previewBackup(file?: File) {
    if (!file) return;
    cancelAssignments();
    const token = guard.current.start();
    setMessage("");
    try {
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
  const progressTarget = nextSemester();
  const progressCampus = semesterCampus(plan, progressTarget);
  async function addCourse(
    code: { subject: string; number: string },
    requirementId?: string,
  ) {
    const signal = assignmentSignal();
    const campus = requirementId
      ? assignmentCampus(plan, code, progressTarget)
      : undefined;
    try {
      const credits = campus
        ? await fixedCatalogCredits(
            catalog.reader,
            {
              ...code,
              campus,
              term: catalog.term,
            },
            signal,
          )
        : null;
      if (signal.aborted) return;
      update((current) =>
        requirementId
          ? assignRequirement(
              current,
              requirementId,
              code,
              progressTarget,
              credits,
              browserUuid,
              campus,
            )
          : addPlanningCourse(current, code, progressTarget, browserUuid),
      );
      closeInspection();
      setTab("board");
    } catch {
      setMessage(
        t(
          "This course is already completed or in progress.",
          "这门课程已经完成或正在修读。",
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
      campus={tab === "map" ? progressCampus : catalog.campus}
      term={catalog.term}
    >
      <div
        className="rr-block min-h-[100vh] bg-background text-foreground"
        data-analytics-area="planning"
      >
        <AppHeader active="planning" />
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
                        {busy ? progress : t("Import BDP PDFs", "导入 BDP PDF")}
                      </DropdownMenu.Item>
                    </DropdownMenu.Content>
                  </PlanningSurface>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            }
          />
          <PlanningToolbar
            title={
              workspace.plan.scenarios?.find((s) => s.id === activePlan)
                ?.title ?? t("My academic plan", "我的学业规划")
            }
            locale={locale}
          >
            <PlanLibrary
              workspace={workspace.plan}
              update={workspace.setPlan}
              active={activePlan}
              select={(id) => {
                guard.current.invalidate();
                selectPlan(id);
                closeInspection();
              }}
              locale={locale}
              disabled={!ready || busy}
            />
            <PlanningExchange
              key={activePlan ?? "personal"}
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
          <input
            ref={fileInput}
            type="file"
            accept=".pdf"
            multiple
            hidden
            aria-label={t("Import BDP reports", "导入 BDP 报告")}
            onChange={(e) => void importFiles(Array.from(e.target.files ?? []))}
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
                  onClick={() => setTab(item.id)}
                >
                  <item.Icon size={17} />
                  {t(item.en, item.zh)}
                </Button>
              ))}
            </div>
          </nav>
          {!!rows.length && tab === "board" && (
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
                        (100 * counts.completed) / rows.length,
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
                      width: `${(counts.completed * 100) / rows.length}%`,
                    }}
                  />
                  <span
                    className="bg-[#d38a30]"
                    style={{
                      width: `${(counts["in-progress"] * 100) / rows.length}%`,
                    }}
                  />
                  <span
                    className="bg-[#7767a7]"
                    style={{
                      width: `${(counts.planned * 100) / rows.length}%`,
                    }}
                  />
                </span>
                <Iconify
                  iconify="lucide:chevron-down"
                  size={16}
                  className="ms-auto shrink-0 group-open:rotate-180 motion-safe:transition-transform"
                />
              </summary>
              <div className="my-4 grid gap-[9px]">
                {Array.from(
                  plan.programs
                    .filter((p) => p.code)
                    .reduce((programs, program) => {
                      const previous = programs.get(program.code!);
                      programs.set(program.code!, {
                        ...program,
                        appliedVersion:
                          program.appliedVersion ??
                          previous?.appliedVersion ??
                          null,
                        catalogTerm:
                          program.catalogTerm ?? previous?.catalogTerm ?? null,
                        declaration:
                          program.declaration === "unknown"
                            ? (previous?.declaration ?? "unknown")
                            : program.declaration,
                      });
                      return programs;
                    }, new Map<string, Plan["programs"][number]>())
                    .values(),
                )
                  .filter((p) => !plan.hiddenPrograms?.includes(p.code!))
                  .map((p) => (
                    <div
                      key={p.code}
                      className="flex min-w-0 items-center gap-[9px] max-[700px]:grid max-[700px]:grid-cols-[16px_minmax(0,_1fr)_28px] max-[700px]:items-start max-[700px]:gap-[5px_8px] [&_>_span:first-of-type]:min-w-0 max-[700px]:[&_>_span:first-of-type]:col-[2] [&_>_svg]:[flex:none] [&_>_svg]:text-muted-foreground max-[700px]:[&_>_svg]:mt-[3px] [&_button]:ml-auto [&_button]:shrink-0 [&_button]:text-muted-foreground max-[700px]:[&_button]:col-[3] max-[700px]:[&_button]:row-[1] max-[700px]:[&_button]:p-1 [&_small]:ml-2.5 [&_small]:text-meta [&_small]:text-muted-foreground max-[700px]:[&_small]:m-[4px_0_0] max-[700px]:[&_small]:block [&_strong]:text-control [&_strong]:font-semibold [&_strong]:wrap-anywhere"
                    >
                      <BookOpen size={16} />
                      <span>
                        <strong>{p.title ?? p.code}</strong>
                        {p.appliedVersion && (
                          <small>
                            {t("Applied version", "适用版本")}{" "}
                            {p.appliedVersion}
                          </small>
                        )}
                      </span>
                      {p.declaration === "undeclared" && (
                        <span className="shrink-0 rounded-[4px] p-[4px_6px] text-meta text-muted-foreground [background:var(--subtle-surface)] max-[700px]:col-[2] max-[700px]:row-[2] max-[700px]:[justify-self:start]">
                          {t("Not declared", "目标专业 · 未正式注册")}
                        </span>
                      )}
                      <Button
                        variant="outline"
                        aria-label={`${t("Hide program", "隐藏专业")} ${p.title ?? p.code}`}
                        onClick={() =>
                          update((current) => ({
                            ...current,
                            hiddenPrograms: [
                              ...(current.hiddenPrograms ?? []),
                              p.code!,
                            ],
                          }))
                        }
                      >
                        <Iconify iconify="lucide:eye-off" size={14} />
                      </Button>
                    </div>
                  ))}
                {!!plan.hiddenPrograms?.length && (
                  <ChoiceSelect
                    aria-label={t("Show hidden programs", "显示已隐藏专业")}
                    value=""
                    onValueChange={(code) =>
                      update((current) => ({
                        ...current,
                        hiddenPrograms: current.hiddenPrograms?.filter(
                          (c) => c !== code,
                        ),
                      }))
                    }
                  >
                    <option value="">
                      {t("Show hidden program…", "恢复显示专业…")}
                    </option>
                    {plan.hiddenPrograms.map((code) => (
                      <option key={code} value={code}>
                        {plan.programs.find((p) => p.code === code)?.title ??
                          code}
                      </option>
                    ))}
                  </ChoiceSelect>
                )}
              </div>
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
              assignmentSignal={assignmentSignal}
              plan={plan}
              locale={locale}
              update={update}
              persist={persist}
              onCatalogTermChange={onCatalogTermChange}
              onReview={() => setTab("import")}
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
            <RequirementMap
              plan={plan}
              locale={locale}
              addCourse={addCourse}
              targetLabel={semesterLabel(progressTarget, locale)}
              inspectCourse={inspect}
              onReview={() => setTab("import")}
            />
          )}
          <PlanningDialog
            closeOnly
            wide
            open={!!inspected}
            onOpenChange={(open) => {
              if (!open) closeInspection();
            }}
            title={t("Course details", "课程详情")}
            description={
              inspected
                ? `${inspected.code.subject} ${inspected.code.number} · ${semesterLabel(progressTarget, locale)}`
                : ""
            }
            closeLabel={t("Close", "关闭")}
            guard={false}
          >
            {inspected && (
              <CourseInspector
                code={inspected.code}
                requirementId={inspected.requirementId}
                plan={plan}
                locale={locale}
                back={closeInspection}
                add={(course) => addCourse(course, inspected.requirementId)}
                inspect={navigate}
              />
            )}
          </PlanningDialog>
          {tab === "official" && (
            <SampleGallery locale={locale} addCourse={addCourse} />
          )}
          {tab === "import" && (
            <div className="m-auto max-w-280">
              <ImportGuide
                plan={plan}
                locale={locale}
                choose={(value) => {
                  profile.current = value;
                  fileInput.current?.click();
                }}
              />
              <div className="m-[24px_0] flex items-start gap-3 p-[18px_0] [border-block:1px_solid_var(--line)] [&_h2]:m-[0_0_7px] [&_h2]:text-section-title [&_p]:m-0 [&_p]:text-meta [&_p]:leading-[1.7] [&_p]:text-muted-foreground [&_svg]:[flex:none] [&_svg]:text-muted-foreground">
                <Iconify iconify="lucide:shield-check" size={22} />
                <div>
                  <h2>
                    {t("Import, then start planning", "导入后，直接开始规划")}
                  </h2>
                  <p>
                    {t(
                      "Reports are read locally. Names, student identifiers, email addresses and raw PDFs are removed from the saved plan. Signed-in accounts sync structured plans automatically. Reusable program requirements are archived without student records.",
                      "报告在本地读取，保存时移除姓名、学号、邮箱和原始 PDF。登录后自动同步结构化规划，并自动归档去除个人修读记录的通用专业要求。",
                    )}
                  </p>
                </div>
              </div>
              <CloudBackup account={account} locale={locale} />
              <div className="m-[20px_0] grid gap-2 [&_article]:flex [&_article]:items-center [&_article]:gap-3 [&_article]:p-3 [&_article]:[border-bottom:1px_solid_var(--line)] [&_article_>_svg]:[color:#267063] [&_article_div]:min-w-0 [&_article_div]:[flex:1] [&_span]:text-meta [&_span]:text-muted-foreground [&_strong]:block [&_strong]:text-control">
                {plan.documents.map((document, i) => (
                  <article key={document.id}>
                    <Iconify iconify="lucide:check" size={18} />
                    <div>
                      <strong>
                        {document.source} ·{" "}
                        {document.auditMode === "unknown"
                          ? t("Plan", "计划")
                          : document.auditMode}
                      </strong>
                      <span>
                        {t("Report", "报告")} {i + 1} ·{" "}
                        {plan.semesters
                          .filter((s) => s.documentId === document.id)
                          .reduce((n, s) => n + s.courses.length, 0)}{" "}
                        {t("academic entries", "项学业记录")}
                      </span>
                    </div>
                    <Button
                      variant="outline"
                      onClick={() =>
                        update((p) => removeSnapshot(p, document.id))
                      }
                    >
                      {t("Remove", "移除")}
                    </Button>
                  </article>
                ))}
              </div>
              {!!plan.documents.length && (
                <Button variant="outline" onClick={() => setConfirmClear(true)}>
                  {account
                    ? t("Clear account plan", "清除账号规划")
                    : t("Clear local plan", "清除本地规划")}
                </Button>
              )}
            </div>
          )}
        </PlanningShell>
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
                setTab("board");
                setMessage(t("Planning backup restored.", "规划备份已恢复。"));
              }}
            >
              {t("Restore this backup", "恢复此备份")}
            </Button>
          </div>
        </PlanningDialog>
        <PlanningDialog
          open={confirmClear}
          onOpenChange={setConfirmClear}
          title={
            account
              ? t("Clear account plan?", "清除账号规划？")
              : t("Clear local plan?", "清除本地规划？")
          }
          description={t(
            account
              ? "This deletion syncs to your other devices. Export a backup first if needed."
              : "Export a backup first if you want to keep this plan.",
            account
              ? "删除将同步到其他设备，如需保留请先导出备份。"
              : "如需保留，请先导出备份。",
          )}
          closeLabel={t("Cancel", "取消")}
          guard={false}
        >
          <Button
            variant="destructive"
            onClick={() => {
              guard.current.invalidate();
              setBusy(false);
              setPlan(emptyPlan());
              setConfirmClear(false);
            }}
          >
            {t("Clear plan", "清除规划")}
          </Button>
        </PlanningDialog>
        <AppFooter />
      </div>
    </PlanningCatalogProvider>
  );
}
