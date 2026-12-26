"use client";
import { useToolbarMenu } from "./planning-toolbar";
import { Checkbox } from "@/components/ui/checkbox";
import { PublicationNotice } from "@/components/user-data/publication-notice";
import {
  publicationFetch,
  publicationScope,
} from "../../lib/user-data/publication-fetch.ts";
import { PlanAction } from "./plan-action";
import { flushSync } from "react-dom";
import {
  ShareLinkField,
  ShareNameField,
  copyShareField,
} from "@/components/sharing/share-link-field";
import { PlanningDialog, PlanningSurface } from "./planning-surface";
import { CampusLabel } from "@/components/ui/campus-label";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Iconify } from "@/components/ui/icons";
import { DropdownMenu } from "radix-ui";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { readCollections } from "@/lib/saved/collections";
import { readLocalItems } from "@/lib/saved/local";
import { exportPlanningFavorites } from "@/lib/saved/planning-export";
import { withSavedMutation } from "@/lib/saved/mutations";
import { savedScope } from "@/lib/saved/scope";
import {
  itemKey,
  exchangeItemSchema,
  type ExchangeItem,
} from "@/lib/saved/exchange";
import type { SavedCollection } from "@/lib/saved/collection-schema";
import { sharingDate } from "@/lib/saved/share-links";
import {
  favoritePlanCourses,
  importFavoriteCourses,
  savedRegionalCampus,
} from "@/lib/planning/favorites";
import {
  boardCourses,
  nextSemester,
  semesterLabel,
  semesterCampus,
} from "@/lib/planning/workspace";
import { termOrder } from "@/lib/planning/schedule";
import { planningCourseLookup } from "@/lib/planning/course-catalog";
import {
  planShareSnapshot,
  shareableSemesters,
} from "@/lib/planning/share-snapshot";
import type { Plan } from "@/lib/planning/model";
import { browserUuid } from "@/lib/uuid";
import { text, type Locale } from "@/lib/i18n";
import { usePlanningCatalog } from "./course-catalog";
type Share = {
  id: string;
  title: string;
  capability: string;
  expiresAt: string | null;
};
function subscribeFavorites(notify: () => void) {
  window.addEventListener("course-atlas:preferences", notify);
  return () => window.removeEventListener("course-atlas:preferences", notify);
}
export function PlanningExchange({
  plan,
  title,
  account,
  locale,
  update,
  disabled,
  contextTerm,
}: {
  plan: Plan;
  title: string;
  account: string | null;
  locale: Locale;
  update: (edit: (p: Plan) => Plan) => void;
  disabled: boolean;
  contextTerm?: string;
}) {
  const menu = useToolbarMenu();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { reader } = usePlanningCatalog();
  const favoritesAccount = useSyncExternalStore(
    subscribeFavorites,
    savedScope,
    () => null,
  );
  const favoritesReady = !account || favoritesAccount === account;
  const [mode, setMode] = useState<"import" | "export" | "share" | null>(null);
  const [items, setItems] = useState<ExchangeItem[]>([]);
  const [folders, setFolders] = useState<SavedCollection[]>([]);
  const [folder, setFolder] = useState("all");
  const [retainRegional, setRetainRegional] = useState(false);
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  const [term, setTerm] = useState(nextSemester);
  const [newName, setNewName] = useState(title.slice(0, 60));
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const pendingShare = useRef<{ key: string; requestId: string } | null>(null);
  const [exported, setExported] = useState(false);
  const [shareTitle, setShareTitle] = useState(title.slice(0, 60));
  const [shareTerms, setShareTerms] = useState<string[] | null>(null);
  const [expiry, setExpiry] = useState("604800");
  const [shares, setShares] = useState<Share[]>([]);
  const field = useRef<HTMLInputElement>(null);
  const [created, setCreated] = useState<Share | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const rows = boardCourses(plan).filter(
    (r) => r.course.kind === "course" && r.course.subject && r.course.number,
  );
  const terms = [
    ...new Set([
      ...plan.schedule.terms,
      ...rows.map((r) => r.term),
      ...(contextTerm ? [contextTerm] : []),
    ]),
  ]
    .filter((s) => /^(Autumn|Spring|Summer)20\d{2}$/.test(s))
    .sort(termOrder);
  const importTerms = [...new Set([...terms, nextSemester()])].sort(termOrder);
  const visibleItems =
    folder === "all"
      ? items
      : items.filter((item) =>
          folders.find((f) => f.id === folder)?.members.includes(itemKey(item)),
        );
  const importCourses = favoritePlanCourses(visibleItems);
  const selected = chosen ?? new Set(importCourses.map((c) => c.key));
  const visible = mode === "share" ? shareableSemesters(plan) : null;
  function campusLabel(term: string) {
    const campuses = new Set<string>([semesterCampus(plan, term)]);
    if (mode === "share") {
      for (const course of visible?.get(term)?.courses ?? [])
        if (course.campus) campuses.add(course.campus);
    } else if (mode === "export") {
      for (const row of rows) {
        if (row.term !== term) continue;
        const lookup = planningCourseLookup(plan, row);
        if (lookup) campuses.add(lookup.campus);
      }
    }
    return [...campuses].join(" / ");
  }
  const shareOptions = contextTerm
    ? [contextTerm]
    : [...new Set([...terms, ...(visible?.keys() ?? [])])].sort(termOrder);
  const available = shareOptions.filter((term) => visible?.has(term));
  const selectedTerms = available.filter(
    (term) => contextTerm || !shareTerms || shareTerms.includes(term),
  );
  const exportCount = rows.filter(
    (r) => term === "all" || r.term === term,
  ).length;
  const url = (share: Share) =>
    location.origin + "/planning/share/" + share.id + "#k=" + share.capability;
  async function loadShares(signal?: AbortSignal) {
    const response = await fetch("/api/planning/shares", {
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
        : AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Error();
    const body = await response.json();
    if (!signal?.aborted) setShares(body.shares);
  }
  function open(next: typeof mode) {
    setExported(false);
    setShares([]);
    setItems([]);
    setFolders([]);
    setNewName(title.slice(0, 60));
    setShareTitle(title.slice(0, 60));
    setShareTerms(null);
    setExpiry("604800");
    setNotice("");
    setCreated(null);
    setMode(next);
    setRetainRegional(false);
    setChosen(null);
    setFolder(next === "export" ? "new" : "all");
    setTerm(contextTerm ?? (next === "import" ? nextSemester() : "all"));
    try {
      setItems(readLocalItems());
      setFolders(readCollections());
    } catch {
      setNotice(
        t(
          "Saved items could not be read. Please retry.",
          "无法读取收藏，请重试。",
        ),
      );
    }
    if (next === "share" && account) {
      controller.current?.abort();
      const request = new AbortController();
      controller.current = request;
      void loadShares(request.signal).catch(() => {
        if (!request.signal.aborted)
          setNotice(
            t(
              "Sharing is unavailable. Please retry.",
              "暂时无法读取分享，请重试。",
            ),
          );
      });
    }
  }
  function importCoursesNow() {
    try {
      // Read again at the click, so removed favorites are not silently reintroduced.
      const live = readLocalItems().filter((item) =>
        selected.has(itemKey(item)),
      );
      let outcome = { added: 0, skipped: 0 };
      update((current) => {
        const result = importFavoriteCourses(
          current,
          live,
          term,
          browserUuid,
          retainRegional,
        );
        outcome = result;
        return result.plan;
      });
      setNotice(
        t(
          outcome.added +
            " courses imported · " +
            outcome.skipped +
            " already planned",
          "已导入 " +
            outcome.added +
            " 门课程 · " +
            outcome.skipped +
            " 门已在规划中",
        ),
      );
    } catch {
      setNotice(
        t(
          "Import failed. Your existing plan is retained.",
          "导入失败，现有规划已保留。",
        ),
      );
    }
  }
  async function exportCourses() {
    if (writing.current) return;
    writing.current = true;
    setExported(false);
    setBusy(true);
    setNotice("");
    const scope = savedScope(),
      abort = new AbortController();
    controller.current?.abort();
    controller.current = abort;
    try {
      const target = rows.filter((r) => term === "all" || r.term === term);
      const missing: string[] = [],
        incoming: ExchangeItem[] = [];
      await Promise.all(
        target.map(async (row) => {
          try {
            const lookup = planningCourseLookup(plan, row);
            if (!lookup) throw Error("offering_mismatch");
            const detail = await reader.read(lookup, abort.signal);
            if (
              (lookup.term && detail.course.termCode !== lookup.term) ||
              detail.course.campusCode.toUpperCase() !== lookup.campus
            )
              throw Error("offering_mismatch");
            incoming.push(
              exchangeItemSchema.parse({
                kind: "course",
                payload: detail.course,
              }),
            );
          } catch {
            missing.push(row.course.subject + " " + row.course.number);
          }
        }),
      );
      if (abort.signal.aborted) return;
      if (!incoming.length) throw Error();
      const unique = [
        ...new Map(incoming.map((item) => [itemKey(item), item])).values(),
      ];
      await withSavedMutation(() => {
        if (abort.signal.aborted) return;
        if (scope !== savedScope()) throw Error("account_changed");
        exportPlanningFavorites(
          unique,
          folder === "new"
            ? { id: browserUuid(), name: newName }
            : { id: folder },
        );
      });
      if (abort.signal.aborted) return;
      setExported(true);
      setFolders(readCollections());
      setNotice(
        t(
          unique.length + " courses saved to the folder.",
          "已将 " + unique.length + " 门课程转存至收藏夹。",
        ) +
          (missing.length
            ? t(
                " Unavailable in the catalog: ",
                " 以下课程目录暂不可用，尚未转存：",
              ) + missing.join(", ")
            : ""),
      );
    } catch {
      if (!abort.signal.aborted)
        setNotice(
          t(
            "Export failed. Check the course catalog, folder limit and available storage.",
            "转存失败，请检查课程目录、收藏夹数量上限和存储空间。",
          ),
        );
    } finally {
      if (!abort.signal.aborted) {
        writing.current = false;
        setBusy(false);
      }
    }
  }
  async function publish() {
    if (writing.current || !account || !selectedTerms.length) return;
    writing.current = true;
    controller.current?.abort();
    setBusy(true);
    setNotice("");
    try {
      const input = {
        snapshot: planShareSnapshot(plan, shareTitle, selectedTerms),
        expiresIn: Number(expiry),
      };
      const key = JSON.stringify([account, input]);
      if (pendingShare.current?.key !== key)
        pendingShare.current = { key, requestId: browserUuid() };
      const response = await publicationFetch("/api/planning/shares", {
        method: "POST",
        signal: AbortSignal.timeout(15000),
        headers: {
          "Content-Type": "application/json",
          "X-Waho-Publication-Scope": publicationScope(account),
        },
        body: JSON.stringify({
          ...input,
          requestId: pendingShare.current.requestId,
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        if (body.error === "request_conflict") {
          pendingShare.current = null;
          setNotice(
            t(
              "The previous request is no longer valid. Check your links before creating a new one.",
              "上次请求已失效，请检查已有链接后再创建新链接。",
            ),
          );
          return;
        }
        setNotice(
          body.error === "account_changed"
            ? t(
                "The account changed. Reopen the plan under your intended account.",
                "当前账号已变更，请切换到原账号后重新打开方案。",
              )
            : response.status === 401 || response.status === 403
              ? t(
                  "Sign in and verify your OSU identity in Account to publish.",
                  "请登录，并在账号中完成 OSU 身份验证后分享。",
                )
              : body.error === "share_capacity"
                ? t(
                    "Share limit reached. Revoke an old link first.",
                    "分享数量已达上限，请先撤销旧链接。",
                  )
                : t("Sharing failed. Please retry.", "分享失败，请重试。"),
        );
        return;
      }
      const share = (await response.json()) as Share;
      flushSync(() => setCreated(share));
      await copyShareField(field.current, locale, "issued");
      await loadShares().catch(() => {});
      pendingShare.current = null;
    } catch {
      setNotice(
        t("Sharing is unavailable. Please retry.", "分享暂不可用，请重试。"),
      );
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  async function revoke(id: string) {
    if (writing.current) return;
    writing.current = true;
    controller.current?.abort();
    setBusy(true);
    try {
      const response = await publicationFetch("/api/planning/shares", {
        method: "DELETE",
        signal: AbortSignal.timeout(15000),
        headers: {
          "Content-Type": "application/json",
          "X-Waho-Publication-Scope": publicationScope(account),
        },
        body: JSON.stringify({ id }),
      });
      if (!response.ok) throw Error();
      setShares((current) => current.filter((s) => s.id !== id));
      if (created?.id === id) setCreated(null);
      setNotice(t("Link revoked", "链接已撤销"));
    } catch {
      setNotice(t("Could not revoke. Please retry.", "撤销失败，请重试。"));
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <div
        className={
          contextTerm
            ? "grid grid-cols-3 gap-1 border-t border-border pt-1 [&>button]:h-8 [&>button]:min-w-0 [&>button]:gap-1 [&>button]:px-1 [&>button]:text-meta"
            : "mb-4.5 flex flex-wrap items-center gap-2 max-[600px]:[&_>_button]:flex-1"
        }
        data-planning-tools
        data-global={!contextTerm || undefined}
        data-scoped={!!contextTerm || undefined}
        data-telemetry-private
      >
        <Button
          variant="ghost"
          disabled={disabled || !favoritesReady}
          aria-label={
            t("Import favorites", "从收藏导入") +
            (contextTerm ? " · " + semesterLabel(contextTerm, locale) : "")
          }
          onClick={() => open("import")}
        >
          <Iconify iconify="lucide:folder-input" size={15} />
          <span data-scoped-action-label>
            {contextTerm
              ? t("Import", "导入")
              : t("Import favorites", "从收藏导入")}
          </span>
        </Button>
        <Button
          variant="ghost"
          disabled={
            disabled ||
            !favoritesReady ||
            !rows.some((r) => !contextTerm || r.term === contextTerm)
          }
          aria-label={
            t("Save to a folder", "转存至收藏夹") +
            (contextTerm ? " · " + semesterLabel(contextTerm, locale) : "")
          }
          onClick={() => open("export")}
        >
          <Iconify iconify="lucide:folder-output" size={15} />
          <span data-scoped-action-label>
            {contextTerm
              ? t("Save", "转存")
              : t("Save to a folder", "转存至收藏夹")}
          </span>
        </Button>
        <Button
          variant={contextTerm ? "ghost" : "secondary"}
          disabled={disabled}
          aria-label={
            t("Share semester plan", "分享学期规划") +
            (contextTerm ? " · " + semesterLabel(contextTerm, locale) : "")
          }
          onClick={() => open("share")}
        >
          <Iconify iconify="lucide:share2" size={15} />
          <span data-scoped-action-label>
            {contextTerm
              ? t("Share", "分享")
              : t("Share semester plan", "分享学期规划")}
          </span>
        </Button>
      </div>
      {!contextTerm ? (
        <div
          className="hidden min-w-0 max-[600px]:block"
          data-mobile-planning-tools
        >
          <DropdownMenu.Root modal {...menu.root}>
            <DropdownMenu.Trigger asChild {...menu.trigger}>
              <button
                className="inline-flex min-h-8 cursor-pointer items-center gap-[5px] bg-transparent p-[5px_6px] text-meta text-foreground [border:0] [&_>_svg]:shrink-0"
                disabled={disabled}
                aria-label={t("Planning tools", "规划工具")}
              >
                <Iconify iconify="lucide:sliders-horizontal" size={14} />
                <span>{t("Tools", "工具")}</span>
                <Iconify iconify="lucide:chevron-down" size={12} />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <PlanningSurface>
                <DropdownMenu.Content
                  className="z-[8500] max-h-[min(280px,_var(--radix-dropdown-menu-content-available-height))] w-[min(260px,_calc(100vw_-_24px))] overflow-y-auto rounded-[9px] bg-card p-[5px] text-meta text-foreground [box-shadow:0_8px_24px_color-mix(in_srgb,_var(--ink)_16%,_transparent)] [border:1px_solid_var(--line)]"
                  align="end"
                  sideOffset={8}
                  collisionPadding={12}
                  data-telemetry-private
                >
                  <DropdownMenu.Item
                    className="flex min-h-8 cursor-pointer items-center gap-[7px] rounded-[5px] p-[6px_8px] leading-[1.4] [outline:none] [&_>_span:last-child]:overflow-hidden [&_>_span:last-child]:text-ellipsis [&_>_span:last-child]:whitespace-nowrap [&[data-disabled]]:pointer-events-none [&[data-disabled]]:opacity-[0.45] [&[data-highlighted]]:[background:var(--subtle-surface)] [&[data-state='checked']]:font-semibold [&[data-state='checked']]:text-primary"
                    disabled={!favoritesReady}
                    onSelect={() => setTimeout(() => open("import"), 0)}
                  >
                    <Iconify iconify="lucide:folder-input" size={14} />
                    {t("Import favorites", "收藏导入")}
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    className="flex min-h-8 cursor-pointer items-center gap-[7px] rounded-[5px] p-[6px_8px] leading-[1.4] [outline:none] [&_>_span:last-child]:overflow-hidden [&_>_span:last-child]:text-ellipsis [&_>_span:last-child]:whitespace-nowrap [&[data-disabled]]:pointer-events-none [&[data-disabled]]:opacity-[0.45] [&[data-highlighted]]:[background:var(--subtle-surface)] [&[data-state='checked']]:font-semibold [&[data-state='checked']]:text-primary"
                    disabled={!favoritesReady || !rows.length}
                    onSelect={() => setTimeout(() => open("export"), 0)}
                  >
                    <Iconify iconify="lucide:folder-output" size={14} />
                    {t("Save favorites", "转存收藏")}
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    className="flex min-h-8 cursor-pointer items-center gap-[7px] rounded-[5px] p-[6px_8px] leading-[1.4] [outline:none] [&_>_span:last-child]:overflow-hidden [&_>_span:last-child]:text-ellipsis [&_>_span:last-child]:whitespace-nowrap [&[data-disabled]]:pointer-events-none [&[data-disabled]]:opacity-[0.45] [&[data-highlighted]]:[background:var(--subtle-surface)] [&[data-state='checked']]:font-semibold [&[data-state='checked']]:text-primary"
                    onSelect={() => setTimeout(() => open("share"), 0)}
                  >
                    <Iconify iconify="lucide:share2" size={14} />
                    {t("Share semester plan", "分享学期规划")}
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </PlanningSurface>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      ) : null}
      <PlanningDialog
        key={mode ?? "closed"}
        open={!!mode}
        onOpenChange={(open) => {
          if (!open && (!busy || mode === "export")) {
            writing.current = false;
            setBusy(false);
            controller.current?.abort();
            setMode(null);
          }
        }}
        title={
          mode === "import"
            ? t("Import favorite courses", "导入收藏课程")
            : mode === "export"
              ? t("Save planned courses", "转存规划课程")
              : t("Share semester plan", "分享学期规划")
        }
        description={
          mode === "import"
            ? t(
                "Choose a folder or individual courses, then a destination semester.",
                "选择收藏夹或其中的课程，再选择目标学期。",
              )
            : mode === "export"
              ? t(
                  "Save official course listings into a new or existing folder.",
                  "将规划中的官方课程转存到新建或已有收藏夹。",
                )
              : t(
                  "Share all semesters or a selection. Recipients can save their own copy.",
                  "分享全部或指定学期，对方可以一键转存为自己的独立方案。",
                )
        }
        closeLabel={t("Close", "关闭")}
        guard={mode !== "import" && !created && !exported}
        detectFormChanges={false}
        dirty={
          mode === "share"
            ? shareTitle !== title.slice(0, 60) ||
              expiry !== "604800" ||
              shareTerms !== null
            : mode === "export"
              ? newName !== title.slice(0, 60)
              : false
        }
      >
        <fieldset
          disabled={busy}
          aria-busy={busy}
          className="grid min-w-0 gap-3 [&_:where(input,_button,_a):focus-visible]:[outline:2px_solid_var(--primary)] [&_:where(input,_button,_a):focus-visible]:outline-offset-[3px] [&_:where(input:not([type='checkbox']),_select)]:min-h-10 [&_:where(input:not([type='checkbox']),_select)]:w-full [&_:where(input:not([type='checkbox']),_select)]:min-w-0 [&_[data-choice-select]]:border-border [&_[data-choice-select]]:bg-card [&_[data-choice-select]]:px-2.5 [&_input:not([type=checkbox])]:py-2 [&_input:not([type=checkbox])]:text-foreground [&_label]:text-control [&_p]:m-0 [&_p]:text-control [&_p]:leading-[1.6] [&_p]:text-muted-foreground [&>label]:grid [&>label]:gap-[7px]"
          data-telemetry-private
        >
          {contextTerm ? (
            <p className="rounded-lg bg-muted px-3 py-2 text-meta!">
              <strong>
                {semesterLabel(contextTerm, locale)} ·{" "}
                {campusLabel(contextTerm)}
              </strong>
              {" · "}
              {t(
                "This action applies only to this semester.",
                "本次操作仅适用于这个学期。",
              )}
            </p>
          ) : null}
          {mode === "import" ? (
            <>
              <label>
                {t("Source folder", "来源收藏夹")}
                <ChoiceSelect
                  value={folder}
                  onValueChange={(value) => {
                    setFolder(value);
                    setChosen(null);
                  }}
                >
                  <option value="all">{t("All favorites", "全部收藏")}</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </ChoiceSelect>
              </label>
              <label>
                {t("Destination semester", "目标学期")}
                <ChoiceSelect
                  value={term}
                  onValueChange={setTerm}
                  disabled={!!contextTerm}
                >
                  {(contextTerm ? [contextTerm] : importTerms).map((s) => (
                    <option key={s} value={s}>
                      {semesterLabel(s, locale)}
                    </option>
                  ))}
                </ChoiceSelect>
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="me-auto text-meta text-muted-foreground tabular-nums"
                  role="status"
                >
                  {selected.size} / {importCourses.length}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setChosen(new Set(importCourses.map((c) => c.key)))
                  }
                >
                  {t("Select entire folder", "选择整个收藏夹")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setChosen(new Set())}
                >
                  {t("Clear selection", "取消全选")}
                </Button>
              </div>
              {importCourses.some(
                (c) =>
                  selected.has(c.key) && savedRegionalCampus(plan, c, term),
              ) && (
                <label className="flex cursor-pointer items-start gap-2 rounded-xl bg-accent/60 p-3 text-meta">
                  <Checkbox
                    className="mt-0.5 size-5"
                    checked={retainRegional}
                    onCheckedChange={setRetainRegional}
                  />
                  <span>
                    {t(
                      "Keep regional campuses for courses saved for this term. Check credits against the current catalog.",
                      "保留同学期收藏课程的分校。学分请按该校区当期目录核对。",
                    )}
                  </span>
                </label>
              )}
              <ul className="m-0 max-h-[min(340px,_40dvh)] overflow-y-auto overscroll-contain rounded-[10px] p-0 [border:1px_solid_var(--line)] [list-style:none] empty:hidden [&_[data-slot=checkbox]]:mt-[3px] [&_label]:flex [&_label]:cursor-pointer [&_label]:items-start [&_label]:gap-2.5 [&_label]:p-2.5 [&_li_+_li]:[border-top:1px_solid_var(--line)] [&_small]:text-meta [&_small]:text-muted-foreground [&_span]:grid [&_span]:min-w-0 [&_span]:gap-1 [&_span]:wrap-anywhere">
                {importCourses.map((c) => (
                  <li
                    key={c.key}
                    className="hover:bg-muted has-[[aria-checked=true]]:bg-success-soft/70"
                  >
                    <label>
                      <Checkbox
                        className="size-5"
                        checked={selected.has(c.key)}
                        onCheckedChange={() => {
                          const next = new Set(selected);
                          if (!next.delete(c.key)) next.add(c.key);
                          setChosen(next);
                        }}
                      />
                      <span>
                        <strong>
                          {c.subject} {c.number}
                        </strong>
                        <span>{c.title}</span>
                        <small>
                          {c.term} ·{" "}
                          <CampusLabel value={c.campus} locale={locale} />
                        </small>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {!importCourses.length ? (
                <p>
                  {t(
                    "No course favorites in this folder. Save courses or sections first.",
                    "这个收藏夹中没有课程，请先收藏课程或班次。",
                  )}
                </p>
              ) : null}
              <Button
                disabled={!selected.size || disabled}
                onClick={importCoursesNow}
              >
                <Iconify iconify="lucide:check" size={15} />
                {t("Import selected courses", "导入所选课程")} · {selected.size}
              </Button>
            </>
          ) : mode === "export" ? (
            <>
              <label>
                {t("Courses from", "转存范围")}
                <ChoiceSelect
                  value={term}
                  onValueChange={(value) => {
                    setTerm(value);
                    setExported(false);
                    setNotice("");
                  }}
                  disabled={!!contextTerm}
                >
                  {!contextTerm ? (
                    <option value="all">
                      {t("All courses in this plan", "当前方案的全部课程")}
                    </option>
                  ) : null}
                  {(contextTerm ? [contextTerm] : terms).map((s) => (
                    <option key={s} value={s}>
                      {semesterLabel(s, locale)} · {campusLabel(s)}
                    </option>
                  ))}
                </ChoiceSelect>
              </label>
              <label>
                {t("Destination folder", "目标收藏夹")}
                <ChoiceSelect
                  value={folder}
                  onValueChange={(value) => {
                    setFolder(value);
                    setExported(false);
                    setNotice("");
                  }}
                >
                  <option value="new">
                    {t("Create a new folder", "新建收藏夹")}
                  </option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </ChoiceSelect>
              </label>
              {folder === "new" ? (
                <ShareNameField
                  label={t("Folder name", "收藏夹名称")}
                  placeholder={t("Name this folder", "填写收藏夹名称")}
                  maxLength={60}
                  value={newName}
                  onChange={(value) => {
                    setNewName(value);
                    setExported(false);
                    setNotice("");
                  }}
                />
              ) : null}
              <p>
                {exportCount}{" "}
                {t(
                  "courses. Existing favorites and folder contents are retained.",
                  "门课程。已有收藏与收藏夹内容会保留。",
                )}
              </p>
              <Button
                disabled={
                  busy || !exportCount || (folder === "new" && !newName.trim())
                }
                onClick={() => void exportCourses()}
              >
                <Iconify iconify="lucide:folder-output" size={15} />
                {busy
                  ? t("Saving…", "正在转存…")
                  : t("Save courses to folder", "转存课程至收藏夹")}
              </Button>
            </>
          ) : mode === "share" ? (
            <>
              <p className="flex gap-2 rounded-lg bg-[#fff5db] p-2.5 text-meta! text-foreground!">
                <Iconify
                  iconify="lucide:shield-check"
                  size={18}
                  className="mt-0.5 shrink-0"
                />
                {t(
                  "Anyone with this link can see the selected semesters, campuses, courses, elective slots and chosen sections until it expires or you revoke it. Grades, enrollment status and unselected alternatives stay private.",
                  "持有链接的人可在到期或撤销前查看所选学期、校区、课程、待定名额和已选班次。成绩、修读状态与未选备选课不会分享。",
                )}
              </p>
              <ShareNameField
                label={t("Share title", "分享标题")}
                placeholder={t("Name this plan", "填写分享标题")}
                maxLength={60}
                value={shareTitle}
                onChange={(value) => {
                  setShareTitle(value);
                  setCreated(null);
                }}
              />
              {!contextTerm ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    aria-live="polite"
                    className="me-auto text-meta text-muted-foreground tabular-nums"
                  >
                    {selectedTerms.length} / {available.length}{" "}
                    {t("selected", "已选")}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setShareTerms(available);
                      setCreated(null);
                    }}
                  >
                    {t("All semesters", "全部学期")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setShareTerms([]);
                      setCreated(null);
                    }}
                  >
                    {t("Clear selection", "取消全选")}
                  </Button>
                </div>
              ) : null}
              <ul className="m-0 max-h-[min(340px,_40dvh)] overflow-y-auto overscroll-contain rounded-[10px] p-0 [border:1px_solid_var(--line)] [list-style:none] [&_[data-slot=checkbox]]:mt-[3px] [&_label]:flex [&_label]:cursor-pointer [&_label]:items-start [&_label]:gap-2.5 [&_label]:p-3 [&_li_+_li]:[border-top:1px_solid_var(--line)] [&_small]:text-meta [&_small]:text-muted-foreground [&_span]:grid [&_span]:min-w-0 [&_span]:gap-1 [&_span]:wrap-anywhere">
                {shareOptions.map((s) => (
                  <li
                    key={s}
                    className="has-[[aria-checked=true]]:bg-[#edf7f2]"
                  >
                    <label>
                      <Checkbox
                        className="size-5"
                        checked={selectedTerms.includes(s)}
                        disabled={!!contextTerm || !visible?.has(s)}
                        onCheckedChange={() => {
                          setShareTerms(
                            selectedTerms.includes(s)
                              ? selectedTerms.filter((x) => x !== s)
                              : [...selectedTerms, s],
                          );
                          setCreated(null);
                        }}
                      />
                      <span>
                        <strong>{semesterLabel(s, locale)}</strong>
                        <small>
                          {visible?.get(s)?.courses.length ?? 0}{" "}
                          {t(
                            visible?.get(s)?.courses.length === 1
                              ? "course"
                              : "courses",
                            "门课程",
                          )}
                          {!!visible?.get(s)?.placeholders?.length && (
                            <>
                              {" "}
                              · {t("Elective slots", "待定名额")}{" "}
                              {visible.get(s)?.placeholders?.length}
                            </>
                          )}{" "}
                          · {campusLabel(s)}
                        </small>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {!available.length ? (
                <p role="status">
                  {t(
                    "No courses or elective slots to share. Add a course or select an alternative first.",
                    "还没有可分享的课程或待定名额。请先添加课程或选定备选课。",
                  )}
                </p>
              ) : null}
              <label>
                {t("Link expires", "链接有效期")}
                <ChoiceSelect
                  value={expiry}
                  onValueChange={(value) => {
                    setExpiry(value);
                    setCreated(null);
                  }}
                >
                  <option value="86400">{t("1 day", "1 天")}</option>
                  <option value="604800">{t("7 days", "7 天")}</option>
                  <option value="2592000">{t("30 days", "30 天")}</option>
                  <option value="0">{t("Until revoked", "直到撤销")}</option>
                </ChoiceSelect>
              </label>
              <PublicationNotice locale={locale} />
              {!account ? (
                <p>
                  <a href="/account">
                    {t("Sign in to publish this plan", "登录后发布这个规划")}
                  </a>
                </p>
              ) : null}
              <Button
                disabled={
                  !account ||
                  busy ||
                  !selectedTerms.length ||
                  !shareTitle.trim()
                }
                onClick={() => void publish()}
              >
                <Iconify iconify="lucide:share2" size={15} />
                {busy
                  ? t("Publishing…", "正在发布…")
                  : t("Create share link", "生成分享链接")}
              </Button>
              {created ? (
                <div className="grid min-w-0 gap-2 rounded-xl border border-success/25 bg-success-soft p-3 wrap-anywhere [&_a]:text-primary [&_a]:underline">
                  <ShareLinkField
                    ref={field}
                    value={url(created)}
                    label={t("Share link", "分享链接")}
                  />
                  <a href={url(created)} target="_blank" rel="noreferrer">
                    {t("Open shared plan", "打开分享页")}
                  </a>
                  <Button
                    variant="ghost"
                    onClick={() =>
                      void copyShareField(field.current, locale, {
                        resource: "plan",
                        id: created.id,
                      })
                    }
                  >
                    <Iconify iconify="lucide:copy" size={14} />
                    {t("Copy link", "复制链接")}
                  </Button>
                </div>
              ) : null}
              {shares.length ? (
                <div className="grid gap-3 pt-3.5 [border-top:1px_solid_var(--line)]">
                  <strong>{t("Active links", "有效分享链接")}</strong>
                  {shares.map((s) => (
                    <div
                      key={s.id}
                      className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2 [&_small]:text-muted-foreground [&_span]:grid [&_span]:min-w-0 [&_span]:flex-1 [&_span]:gap-1 [&_span]:text-control [&_span]:wrap-anywhere"
                    >
                      <span>
                        {s.title}
                        <small>{sharingDate(s.expiresAt, locale)}</small>
                      </span>
                      <Button
                        variant="outline"
                        size="icon-sm"
                        aria-label={t("Copy link", "复制链接") + " " + s.title}
                        onClick={(e) =>
                          void copyShareField(
                            {
                              trigger: e.currentTarget,
                              reveal: () => {
                                flushSync(() => setCreated(s));
                                return field.current;
                              },
                            },
                            locale,
                            { resource: "plan", id: s.id },
                          )
                        }
                      >
                        <Iconify iconify="lucide:copy" size={14} />
                      </Button>
                      <PlanAction
                        locale={locale}
                        title={t("Revoke this link?", "撤销分享链接？")}
                        description={t(
                          "People with the link will lose access. Copies they already saved will remain.",
                          "持有链接的人将无法再打开此规划，已转存的副本会保留。",
                        )}
                        item={
                          s.title + " · " + sharingDate(s.expiresAt, locale)
                        }
                        label={t("Revoke link", "撤销链接")}
                        trigger={(open) => (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            disabled={busy}
                            aria-label={
                              t("Revoke link", "撤销链接") + " " + s.title
                            }
                            onClick={open}
                            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Iconify iconify="lucide:trash2" size={15} />
                          </Button>
                        )}
                        confirm={() => void revoke(s.id)}
                      />
                    </div>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}
          {notice ? (
            <p
              className="rounded-[8px] p-3 wrap-anywhere [background:var(--subtle-surface)] [&_a]:text-primary [&_a]:[text-underline-offset:3px]"
              role="status"
            >
              {notice}
            </p>
          ) : null}
        </fieldset>
      </PlanningDialog>
    </>
  );
}
