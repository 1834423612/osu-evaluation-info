"use client";
import { SavedItemContext } from "@/components/saved/saved-item-context";
import { Input } from "@/components/ui/input";
import { SearchField } from "@/components/ui/search-field";
import { useDraftGuard } from "@/components/forms/draft-guard";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { useSavedWorkspace } from "./saved-workspace";
import { SelectionCheckbox } from "./selection-checkbox";
import { TransferSender } from "@/components/transfer/transfer-sender";
import { SharedManagement } from "@/components/sharing/shared-management";
import { ShareCollection } from "@/components/sharing/share-collection";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { CollectionOrganizer } from "./collection-organizer";
import {
  readCollections,
  assignCollection,
  editCollections,
} from "@/lib/saved/collections";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { savedScope } from "@/lib/saved/scope";
import { Iconify } from "@/components/ui/icons";
import type { Route } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { withSavedMutation } from "@/lib/saved/mutations";
import { CollectionImport } from "@/components/sharing/collection-import";
import { countLabel, text, type Locale } from "@/lib/i18n";
import {
  createLocalSnapshot,
  createLocalBackup,
  restoreLocalBackup,
  readLocalItems,
  removeLocalItems,
  restoreLocalRemoval,
  type LocalRemoval,
} from "@/lib/saved/local";
import {
  itemKey,
  itemKindName,
  itemTitle,
  itemHref,
  parseSnapshot,
  type ExchangeItem,
  type SavedSnapshot,
} from "@/lib/saved/exchange";
import { parseLocalBackup, type LocalBackup } from "@/lib/saved/backup-schema";
type SavedManagerProps = {
  locale: Locale;
  count: number;
  navigation: ReactNode;
  children: ReactNode;
};
export function SavedManager(props: SavedManagerProps) {
  const scope = useSyncExternalStore(
    (callback) => {
      window.addEventListener("course-atlas:preferences", callback);
      return () =>
        window.removeEventListener("course-atlas:preferences", callback);
    },
    savedScope,
    () => null,
  );
  return <SavedManagerBody key={scope ?? "guest"} {...props} />;
}
function itemSubject(item: ExchangeItem, locale: Locale): string {
  return item.kind === "course"
    ? item.payload.subject
    : item.kind === "section"
      ? item.payload.courseLabel.split(" ")[0]
      : item.kind === "syllabus"
        ? item.payload.entry.subject
        : text(locale, "Instructors", "教师");
}
function SavedManagerBody({
  locale,
  count,
  navigation,
  children,
}: SavedManagerProps) {
  const file = useRef<HTMLInputElement>(null);
  const {
    collections,
    setCollections,
    active,
    setActive,
    selected,
    setSelected,
    selecting,
    setSelecting,
    compact,
    setCompact,
    items,
    setItems,
    kind,
    setKind,
    index,
    query: browseQuery,
    setQuery: setBrowseQuery,
    matches: browseMatches,
  } = useSavedWorkspace();
  const [exchange, setExchange] = useState<"import" | "export" | null>(null);
  const [exportError, setExportError] = useState("");
  const [backup, setBackup] = useState<LocalBackup | null>(null);
  const [target, setTarget] = useState(""),
    [sort, setSort] = useState("kind"),
    [managementKind, setManagementKind] = useState("all");
  useDraftGuard(selecting && selected.size > 0);
  const collection = collections.find((x) => x.id === active);
  const scopeKeys = collection ? new Set(collection.members) : undefined;
  const [open, setOpen] = useState(false),
    [notice, setNotice] = useState(""),
    [preview, setPreview] = useState<SavedSnapshot | null>(null),
    [undo, setUndo] = useState<LocalRemoval | null>(null),
    [limit, setLimit] = useState(40),
    [title, setTitle] = useState(""),
    [mutating, setMutating] = useState(false);
  const [dialogQuery, setDialogQuery] = useState("");
  const query = open ? dialogQuery : browseQuery;
  const setQuery = open ? setDialogQuery : setBrowseQuery;
  const matches = !open
    ? browseMatches
    : dialogQuery.trim()
      ? new Set(index.search(dialogQuery).map(itemKey))
      : null;

  useEffect(() => {
    if (!open) return;
    function refresh() {
      try {
        setItems(readLocalItems());
        setCollections(readCollections());
      } catch {
        setNotice(
          text(
            locale,
            "Saved data is unavailable. Original data is kept.",
            "收藏暂不可读，原数据仍保留。",
          ),
        );
      }
    }
    window.addEventListener("course-atlas:preferences", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("course-atlas:preferences", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [open, locale, setItems, setCollections]);
  function chooseCollection(id: string) {
    setActive(id);
    setKind("all");
    setTarget("");
    setSelected(new Set());
    setBrowseQuery("");
    setLimit(40);
    setTitle(readCollections().find((x) => x.id === id)?.name ?? "");
  }
  async function organize(move = false, detach = false) {
    setMutating(true);
    try {
      await withSavedMutation(() => {
        if (detach)
          editCollections((current) =>
            current.map((x) =>
              x.id === active
                ? {
                    ...x,
                    members: x.members.filter((key) => !actionKeys.has(key)),
                  }
                : x,
            ),
          );
        else
          assignCollection(
            actionKeys,
            target,
            move && active !== "all" ? active : undefined,
          );
      });
      setSelected(new Set());
      setNotice(text(locale, "Collection updated.", "分组已更新。"));
      setOpen(false);
      setSelecting(false);
    } catch {
      setNotice(
        text(
          locale,
          "Collection changed or reached its limit. Try again.",
          "分组已变化或达到上限，请重试。",
        ),
      );
    } finally {
      setMutating(false);
    }
  }
  function manage() {
    try {
      setItems(
        createLocalSnapshot(text(locale, "Saved collection", "收藏清单")).items,
      );
      setCollections(readCollections());
      if (kind === "all") {
        const current = readLocalItems().filter(
          (item) =>
            (!scopeKeys || scopeKeys.has(itemKey(item))) &&
            (!matches || matches.has(itemKey(item))),
        );
        setKind(
          current.some((x) => x.kind === "course")
            ? "course"
            : current.some((x) => x.kind === "section")
              ? "section"
              : current.some((x) => x.kind === "instructor")
                ? "instructor"
                : "syllabus",
        );
      }
      setSelecting(true);
      setOpen(false);
      setNotice("");
    } catch {
      setNotice(
        text(
          locale,
          "Saved data needs repair. Your original data has been kept.",
          "收藏数据暂不可读，原数据已保留。",
        ),
      );
    }
  }
  const liveKeys = new Set(items.map(itemKey));
  const counts = new Map([
    ["all", items.length],
    ...collections.map(
      (x) =>
        [x.id, x.members.filter((key) => liveKeys.has(key)).length] as [
          string,
          number,
        ],
    ),
  ]);
  const filtered = items
    .filter((item) => {
      const key = itemKey(item);
      return (
        (!scopeKeys || scopeKeys.has(key)) &&
        ((open ? managementKind : kind) === "all" ||
          (open ? managementKind : kind) === item.kind) &&
        (!matches || matches.has(key))
      );
    })
    .sort((a, b) =>
      sort === "saved"
        ? 0
        : sort === "kind"
          ? a.kind.localeCompare(b.kind) ||
            itemTitle(a).localeCompare(itemTitle(b))
          : (sort === "desc" ? -1 : 1) *
            itemTitle(a).localeCompare(
              itemTitle(b),
              locale === "zh" ? "zh-CN" : "en",
              { numeric: true },
            ),
    );
  const inExport = (item: ExchangeItem) => {
    const key = itemKey(item);
    return (
      (!scopeKeys || scopeKeys.has(key)) &&
      (!selected.size || selected.has(key))
    );
  };
  const exportCount = exchange === "export" ? items.filter(inExport).length : 0;
  function exportItems() {
    setExportError("");
    try {
      const snapshot = createLocalSnapshot(
        title.trim() || text(locale, "Saved collection", "收藏清单"),
      );
      snapshot.items = snapshot.items.filter(inExport);
      if (!snapshot.items.length) {
        setExportError(
          text(locale, "No items to export.", "没有可导出的收藏。"),
        );
        return;
      }
      const url = URL.createObjectURL(
          new Blob([JSON.stringify(snapshot, null, 2)], {
            type: "application/json",
          }),
        ),
        a = document.createElement("a");
      a.href = url;
      a.download =
        "waho-saved-" + new Date().toISOString().slice(0, 10) + ".json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError(
        text(
          locale,
          "Export failed. Original data is unchanged.",
          "导出失败，原数据仍保留。",
        ),
      );
    }
  }
  function exportBackup() {
    setExportError("");
    try {
      const url = URL.createObjectURL(
          new Blob([JSON.stringify(createLocalBackup())], {
            type: "application/json",
          }),
        ),
        a = document.createElement("a");
      a.href = url;
      a.download =
        "waho-private-backup-" +
        new Date().toISOString().slice(0, 10) +
        ".json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError(
        text(
          locale,
          "Backup failed. Check storage and the 10 MiB file limit.",
          "备份失败，请检查存储及 10 MiB 文件上限。",
        ),
      );
    }
  }
  async function remove() {
    setMutating(true);
    try {
      const removed = await withSavedMutation(() =>
        removeLocalItems(actionKeys),
      );
      setUndo(removed.keys.length ? removed : null);
      setItems(createLocalSnapshot(title || "Saved collection").items);
      setSelected(new Set());
      setNotice(
        text(
          locale,
          removed.keys.length + " removed",
          removed.keys.length + " 项已移除",
        ),
      );
    } catch {
      setNotice(text(locale, "Could not remove items.", "移除失败。"));
    } finally {
      setMutating(false);
    }
  }
  const displayItems = open
    ? filtered.filter((item) => selected.has(itemKey(item)))
    : filtered;
  const actionKeys = new Set(displayItems.map(itemKey));
  const search = (
    <label className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-card px-3 text-muted-foreground focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
      <Iconify iconify="lucide:search" className="shrink-0" size={16} />
      <SearchField
        className="min-w-0 flex-1 bg-transparent text-control text-foreground outline-none"
        aria-label={text(locale, "Find saved items or tags", "查找收藏或标签")}
        placeholder={text(locale, "Find saved items or tags", "查找收藏或标签")}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setLimit(40);
        }}
      />
    </label>
  );
  const filterControls = (
    <div
      className="my-3 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 [&_button]:cursor-pointer [&_button]:border-0 [&_button]:bg-transparent [&_button]:px-1 [&_button]:font-semibold [&_button]:text-primary [&_button:hover]:bg-muted [&>label]:inline-flex [&>label]:min-w-0 [&>label]:items-center [&>label]:gap-1 [&>label]:text-meta [&>label]:text-muted-foreground [&>label:first-child]:basis-48"
      data-draft-ignore
    >
      {search}
      <label>
        {text(locale, "Type", "类型")}
        <Select
          value={open ? managementKind : kind}
          onValueChange={(value) => {
            (open ? setManagementKind : setKind)(value);
            setLimit(40);
          }}
        >
          <SelectTrigger aria-label={text(locale, "Saved type", "收藏类型")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">
              {text(locale, "All types", "全部类型")}
            </SelectItem>
            {(["course", "section", "instructor", "syllabus"] as const).map(
              (value) => (
                <SelectItem key={value} value={value}>
                  {itemKindName(value, locale)}
                </SelectItem>
              ),
            )}
          </SelectContent>
        </Select>
      </label>
      <label>
        {text(locale, "Sort", "排序")}
        <Select value={sort} onValueChange={setSort}>
          <SelectTrigger
            aria-label={text(locale, "Sort favorites", "收藏排序")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[
              ["saved", "Saved order", "收藏顺序"],
              ["asc", "Title A–Z", "标题升序"],
              ["desc", "Title Z–A", "标题降序"],
              ["kind", "Type", "类型"],
            ].map(([value, en, zh]) => (
              <SelectItem key={value} value={value}>
                {text(locale, en, zh)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
    </div>
  );
  // Keep the requested order and pagination, including when a subject recurs.
  // A subject checkbox always covers all matches, even on later pages.
  const subjectKeys = new Map<string, string[]>();
  const runs: { subject: string; id: string; entries: ExchangeItem[] }[] = [];
  displayItems.forEach((item, index) => {
    const subject = itemSubject(item, locale);
    const id = JSON.stringify([item.kind, subject]);
    if (!subjectKeys.has(id)) subjectKeys.set(id, []);
    subjectKeys.get(id)!.push(itemKey(item));
    if (index >= limit) return;
    if (runs.at(-1)?.id !== id) runs.push({ id, subject, entries: [] });
    runs.at(-1)!.entries.push(item);
  });
  const itemRows = (
    <>
      <ul className="my-3 grid min-w-0 list-none gap-3 p-0">
        {runs.map(({ id, subject, entries }) => {
          const keys = subjectKeys.get(id)!;
          return (
            <li
              key={itemKey(entries[0])}
              data-saved-subject
              className="min-w-0 rounded-lg border border-border bg-card"
            >
              <div className="flex min-h-10 items-center justify-between gap-2 rounded-t-lg border-b border-border bg-muted/60 px-3 text-control font-semibold">
                <SelectionCheckbox
                  keys={keys}
                  selected={selected}
                  onChange={setSelected}
                  label={subject + " · " + keys.length}
                />
                <span className="text-meta font-normal text-muted-foreground">
                  {itemKindName(entries[0].kind, locale)}
                </span>
              </div>
              {entries.map((item) => {
                const key = itemKey(item),
                  href = itemHref(item);
                return (
                  <div
                    key={key}
                    className="flex min-w-0 items-center gap-3 border-border px-3 py-2 not-last:border-b last:rounded-b-lg hover:bg-muted has-[:checked]:bg-accent max-sm:gap-1 [&_a]:min-w-0 [&_a]:[color:inherit] [&_a]:no-underline [&_button]:shrink-0 [&_small]:mt-[5px] [&_small]:block [&_small]:text-meta [&_small]:text-muted-foreground [&_strong]:block [&_strong]:text-control [&_strong]:wrap-anywhere"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 [&>span]:min-w-0">
                      <input
                        type="checkbox"
                        className="h-4.5 w-4.5 shrink-0 [accent-color:var(--primary,_#ba0c2f)]"
                        checked={selected.has(key)}
                        onChange={() =>
                          setSelected((current) => {
                            const next = new Set(current);
                            if (next.has(key)) next.delete(key);
                            else next.add(key);
                            return next;
                          })
                        }
                      />
                      <span>
                        <strong>{itemTitle(item)}</strong>
                        <small>
                          {itemKindName(item.kind, locale)} ·{" "}
                          <SavedItemContext item={item} locale={locale} />
                        </small>
                        <span className="mt-1 flex flex-wrap gap-1 empty:hidden [&_span]:max-w-full [&_span]:min-w-0 [&_span]:overflow-hidden [&_span]:py-0.5 [&_span]:text-meta [&_span]:text-ellipsis [&_span]:whitespace-nowrap [&_span]:text-muted-foreground [&_span]:before:mr-1 [&_span]:before:content-['#']">
                          {collections
                            .filter((x) => x.members.includes(key))
                            .map((x) => (
                              <span key={x.id} title={x.name}>
                                {x.name}
                              </span>
                            ))}
                        </span>
                      </span>
                    </label>
                    {href ? (
                      <Link
                        href={href as Route}
                        className="grid size-11 shrink-0 place-items-center rounded-md hover:bg-muted"
                        aria-label={text(locale, "Open item", "打开项目")}
                      >
                        <Iconify iconify="lucide:external-link" size={15} />
                      </Link>
                    ) : null}
                  </div>
                );
              })}
            </li>
          );
        })}
      </ul>
      {limit < displayItems.length ? (
        <Button variant="outline" onClick={() => setLimit((x) => x + 40)}>
          {text(locale, "Show more", "显示更多")}
        </Button>
      ) : null}
    </>
  );
  return (
    <section
      className="grid min-w-0 items-start gap-3 min-[960px]:grid-cols-[clamp(13rem,19vw,17rem)_minmax(0,1fr)] min-[960px]:gap-5"
      data-telemetry-private
      data-saved-manager
    >
      <aside
        className="min-w-0 [scrollbar-width:thin] min-[960px]:sticky min-[960px]:top-36 min-[960px]:max-h-[calc(100dvh-10rem)] min-[960px]:overflow-y-auto min-[960px]:overscroll-contain min-[960px]:rounded-lg min-[960px]:border min-[960px]:border-border min-[960px]:bg-card min-[960px]:p-3"
        aria-label={text(locale, "Saved folders", "收藏夹")}
      >
        <CollectionOrganizer
          locale={locale}
          collections={collections}
          active={active}
          onActive={chooseCollection}
          counts={counts}
          selected={selected}
        />
      </aside>
      <div
        className={
          selecting
            ? "min-w-0 [@media(min-height:32rem)]:[&_:is(button,a,input,[tabindex])]:scroll-mt-28"
            : "min-w-0"
        }
      >
        <div className="mb-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="mr-auto flex min-w-0 items-baseline gap-2 text-section-title font-semibold">
            <span className="min-w-0 truncate" title={collection?.name}>
              {collection?.name ?? text(locale, "All favorites", "全部收藏")}
            </span>
            <span
              className="shrink-0 text-meta font-normal text-muted-foreground tabular-nums"
              role="status"
            >
              {text(
                locale,
                `${count} saved ${count === 1 ? "item" : "items"}`,
                `${count} 个收藏`,
              )}
            </span>
          </h2>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-1 rounded-md border border-border bg-card px-1 max-sm:w-full">
            <div className="flex min-w-0 flex-wrap items-center gap-1 [&>button]:border-0 [&>button]:bg-transparent [&>button]:px-2 [&>button]:text-meta [&>button]:shadow-none max-sm:[&>button]:px-1 [&>button:hover]:bg-muted max-[420px]:[&>button>svg]:hidden">
              <ShareCollection
                locale={locale}
                selected={selected}
                title={collection?.name}
                activeCollectionId={collection?.id}
              />
              <SharedManagement locale={locale} />
            </div>
            <div className="flex shrink-0 items-center gap-1 [&>button]:min-h-9 [&>button]:px-2 [&>button]:text-meta max-sm:[&>button]:px-1 [&>button[aria-pressed]]:text-primary">
              <Button variant="ghost" aria-pressed={selecting} onClick={manage}>
                <Iconify iconify="lucide:sliders-horizontal" size={14} />
                {text(locale, "Manage", "管理")}
              </Button>
              <Button
                variant="ghost"
                title={text(locale, "Export", "导出")}
                onClick={() => {
                  if (!title.trim() && collection) setTitle(collection.name);
                  setExportError("");
                  setExchange("export");
                }}
              >
                <Iconify iconify="lucide:download" size={14} />
                <span className="max-sm:sr-only">
                  {text(locale, "Export", "导出")}
                </span>
              </Button>
              <Button
                variant="ghost"
                title={text(locale, "Import", "导入")}
                onClick={() => setExchange("import")}
              >
                <Iconify iconify="lucide:upload" size={14} />
                <span className="max-sm:sr-only">
                  {text(locale, "Import", "导入")}
                </span>
              </Button>
            </div>
            <input
              ref={file}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={async (e) => {
                const value = e.target.files?.[0];
                e.target.value = "";
                if (!value) return;
                try {
                  if (value.size > 10485760) throw Error();
                  const raw = await value.text();
                  if (JSON.parse(raw)?.format === "waho-private-backup") {
                    setBackup(parseLocalBackup(raw));
                    setPreview(null);
                  } else {
                    setPreview(parseSnapshot(raw));
                    setBackup(null);
                  }
                  setNotice("");
                } catch {
                  setNotice(
                    text(
                      locale,
                      "Invalid file. Collections allow 1 MiB; private backups allow 10 MiB.",
                      "文件无效；收藏清单上限为 1 MiB，私人备份上限为 10 MiB。",
                    ),
                  );
                }
              }}
            />
          </div>
        </div>
        <div className="mb-3 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 [&>[role=tablist]]:min-w-0 [&>[role=tablist]]:flex-1 [&>[role=tablist]]:basis-[26rem]">
          {navigation}
          {!(selecting && compact) && items.length > 0 && (
            <div data-draft-ignore className="flex min-w-0 flex-1 basis-52">
              {search}
            </div>
          )}
        </div>
        {notice ? (
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <span
              className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
              role="status"
            >
              {notice}
            </span>
            {undo ? (
              <Button
                variant="outline"
                disabled={mutating}
                onClick={async () => {
                  setMutating(true);
                  try {
                    await withSavedMutation(() => restoreLocalRemoval(undo));
                    setUndo(null);
                    setNotice(text(locale, "Restored", "已恢复"));
                    setItems(readLocalItems());
                  } catch {
                    setNotice(
                      text(
                        locale,
                        "Restore failed. Export a backup before freeing space.",
                        "恢复失败，请先导出备份再清理空间。",
                      ),
                    );
                  } finally {
                    setMutating(false);
                  }
                }}
              >
                <Iconify iconify="lucide:rotate-ccw" size={14} />
                {text(locale, "Undo", "撤销")}
              </Button>
            ) : null}
          </div>
        ) : null}
        {selecting ? (
          <div className="top-[var(--app-header-height)] z-20 mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border border-primary/20 bg-accent px-3 py-1.5 text-meta [&_>_label]:[flex:0_0_auto] [&_>_label]:whitespace-nowrap [&_>_span]:mr-auto [&_>_span]:font-semibold [&_>_span]:text-primary max-sm:[&>button]:px-1 max-sm:[&>button]:text-meta [@media(min-height:32rem)]:sticky">
            <span>
              {selected.size} {text(locale, "selected", "项已选")}
            </span>
            <SelectionCheckbox
              keys={filtered.map(itemKey)}
              selected={selected}
              onChange={setSelected}
              label={
                text(locale, "Select this view", "全选当前分区") +
                " (" +
                filtered.length +
                ")"
              }
            />
            <Button
              variant="ghost"
              aria-pressed={compact}
              onClick={() => {
                setCompact((value) => !value);
              }}
            >
              {text(
                locale,
                compact ? "Card view" : "Compact list",
                compact ? "卡片视图" : "简略列表",
              )}
            </Button>
            <Button
              variant="default"
              disabled={!selected.size}
              onClick={() => {
                setOpen(true);
                setManagementKind("all");
                setDialogQuery("");
              }}
            >
              {text(locale, "Organize selection", "整理选择")}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setSelecting(false);
                setSelected(new Set());
              }}
            >
              {text(locale, "Done", "完成")}
            </Button>
          </div>
        ) : null}
        <WorkspaceDialog
          open={exchange !== null}
          onOpenChange={(value) => {
            if (!value) setExchange(null);
          }}
          title={text(
            locale,
            exchange === "export" ? "Export favorites" : "Import favorites",
            exchange === "export" ? "导出收藏" : "导入收藏",
          )}
          description={text(
            locale,
            exchange === "export"
              ? "Download a file or send directly to another device."
              : "Choose a file or receive a collection online.",
            exchange === "export"
              ? "下载文件保存，或直接在线转存。"
              : "从本地文件恢复，或在线接收收藏。",
          )}
          closeLabel={text(locale, "Close", "关闭")}
        >
          <div className="grid gap-3 [&_h3]:flex [&_h3]:items-center [&_h3]:gap-2 [&_h3]:text-card-title [&_h3]:font-semibold [&_h3>svg]:text-primary [&_p]:text-meta [&_p]:text-muted-foreground [&>section]:grid [&>section]:min-w-0 [&>section]:gap-2 [&>section]:rounded-lg [&>section]:border [&>section]:border-border [&>section]:bg-muted/30 [&>section]:p-3 [&>section>a]:min-h-11 [&>section>button]:min-h-11">
            {exchange === "export" ? (
              <>
                <label className="course-credits preview-summary-label helper-text grid gap-2 text-meta text-muted-foreground">
                  {text(locale, "Collection title", "清单标题")}
                  <Input
                    className="rounded-md border border-border bg-background px-3 font-medium shadow-none"
                    value={title}
                    maxLength={80}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={text(locale, "Saved collection", "收藏清单")}
                  />
                </label>
                <section>
                  <h3>
                    <Iconify iconify="lucide:file-down" size={18} />
                    {text(locale, "Save a file", "保存到本地")}
                  </h3>
                  {browseMatches && !selected.size && (
                    <p>
                      {text(
                        locale,
                        "This exports the entire folder. Use Manage to select specific items.",
                        "本次将导出整个收藏夹。可用「管理」选择部分条目。",
                      )}
                    </p>
                  )}
                  <p>
                    <strong className="text-foreground tabular-nums">
                      {countLabel(
                        locale,
                        exportCount,
                        "item",
                        "items",
                        "项收藏",
                      )}
                    </strong>
                    {" · "}
                    {text(
                      locale,
                      "Folder names and tags excluded",
                      "不含收藏夹名称和标签",
                    )}
                  </p>
                  <Button onClick={exportItems}>
                    <Iconify iconify="lucide:download" size={14} />
                    {text(locale, "Download collection", "下载收藏清单")}
                  </Button>
                  <p className="mt-1 border-t border-border pt-3">
                    <strong className="text-foreground tabular-nums">
                      {countLabel(
                        locale,
                        items.length,
                        "item",
                        "items",
                        "项收藏",
                      )}{" "}
                      ·{" "}
                      {countLabel(
                        locale,
                        collections.length,
                        "folder",
                        "folders",
                        "个收藏夹",
                      )}
                    </strong>
                    {" · "}
                    {text(
                      locale,
                      "All favorites, folders and tags",
                      "包含全部收藏、分组和标签",
                    )}
                  </p>
                  <Button variant="outline" onClick={exportBackup}>
                    <Iconify iconify="lucide:lock-keyhole" size={14} />
                    {text(locale, "Full private backup", "完整私人备份")}
                  </Button>
                  {exportError && (
                    <div
                      role="alert"
                      className="flex items-center gap-2 rounded-md bg-accent px-3 py-2 text-control text-destructive"
                    >
                      <Iconify iconify="lucide:circle-alert" size={16} />
                      {exportError}
                    </div>
                  )}
                </section>
                <section>
                  <h3>
                    <Iconify iconify="lucide:send" size={18} />
                    {text(locale, "Send online", "在线转存")}
                  </h3>
                  <p>
                    {text(
                      locale,
                      "Receive on another device without downloading a file.",
                      "无需下载文件，在另一台设备接收收藏。",
                    )}
                  </p>
                  <TransferSender
                    title={title}
                    locale={locale}
                    selected={selected}
                    scopeKeys={scopeKeys}
                  />
                </section>
              </>
            ) : (
              <>
                <section>
                  <h3>
                    <Iconify iconify="lucide:file-up" size={18} />
                    {text(locale, "From a file", "从本地文件导入")}
                  </h3>
                  <p>
                    {text(
                      locale,
                      "JSON collection files up to 1 MiB or private backups up to 10 MiB.",
                      "支持 JSON 收藏清单（最大 1 MiB）或私人备份（最大 10 MiB）。",
                    )}
                  </p>
                  <Button
                    variant="outline"
                    onClick={() => {
                      file.current?.click();
                      setExchange(null);
                    }}
                  >
                    <Iconify iconify="lucide:upload" size={14} />
                    {text(locale, "Choose a file", "选择文件")}
                  </Button>
                </section>
                <section>
                  <h3>
                    <Iconify iconify="lucide:inbox" size={18} />
                    {text(locale, "Receive online", "在线接收")}
                  </h3>
                  <p>
                    {text(
                      locale,
                      "Open a transfer or share code to preview before saving.",
                      "输入转存码或分享码，预览后再保存。",
                    )}
                  </p>
                  <Button asChild variant="outline">
                    <Link href="/transfer">
                      <Iconify iconify="lucide:download" />
                      {text(locale, "Receive a transfer", "接收转存")}
                    </Link>
                  </Button>
                  <Button asChild variant="ghost">
                    <Link href="/share">
                      <Iconify iconify="lucide:hash" />
                      {text(locale, "Open share code", "打开分享码")}
                    </Link>
                  </Button>
                </section>
              </>
            )}
          </div>
        </WorkspaceDialog>
        {selecting && compact ? (
          <section
            aria-label={text(locale, "Compact favorites", "简略收藏列表")}
            className="mt-3 min-w-0"
          >
            {filterControls}
            {itemRows}
          </section>
        ) : null}
        {open ? (
          <WorkspaceDialog
            open={open}
            onOpenChange={setOpen}
            wide
            title={
              text(locale, "Organize selection", "整理选择") +
              " · " +
              selected.size
            }
            description={text(
              locale,
              "Add selected items to a collection, create a collection, or refine this selection.",
              "将所选项目加入收藏夹、新建收藏夹，或进一步筛选。",
            )}
            closeLabel={text(locale, "Close", "关闭")}
          >
            <CollectionOrganizer
              creationOnly
              locale={locale}
              collections={collections}
              active={active}
              onActive={(id) => {
                chooseCollection(id);
                setOpen(false);
                setSelecting(false);
              }}
              counts={counts}
              selected={actionKeys}
            />
            {filterControls}
            <div className="my-3 flex flex-wrap items-center gap-2 border-y border-border py-2 [&>label]:flex-1 [&>label]:whitespace-nowrap">
              <SelectionCheckbox
                keys={displayItems.map(itemKey)}
                selected={selected}
                onChange={setSelected}
                label={
                  text(locale, "Select this view", "全选当前分区") +
                  " (" +
                  displayItems.length +
                  ")"
                }
              />
              <Button variant="ghost" onClick={() => setSelected(new Set())}>
                {text(locale, "Clear selection", "取消选择")}
              </Button>
            </div>
            {collections.length && selected.size ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/50 p-3">
                <Select value={target} onValueChange={setTarget}>
                  <SelectTrigger
                    className="min-h-11 max-w-full min-w-0 flex-1 basis-48 cursor-pointer border-border bg-card font-medium"
                    aria-label={text(
                      locale,
                      "Destination collection",
                      "目标分组",
                    )}
                  >
                    <SelectValue
                      placeholder={text(
                        locale,
                        "Choose collection",
                        "选择分组",
                      )}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {collections.map((x) => (
                      <SelectItem key={x.id} value={x.id}>
                        {x.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="default"
                  disabled={!target || !actionKeys.size || mutating}
                  onClick={() => void organize()}
                >
                  {text(locale, "Add to collection", "加入分组")} (
                  {actionKeys.size})
                </Button>
                {active !== "all" ? (
                  <>
                    <Button
                      variant="ghost"
                      disabled={
                        !target ||
                        target === active ||
                        !actionKeys.size ||
                        mutating
                      }
                      onClick={() => void organize(true)}
                    >
                      {text(locale, "Move", "移动")}
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={!actionKeys.size || mutating}
                      onClick={() => void organize(false, true)}
                    >
                      {text(locale, "Remove from collection", "移出分组")}
                    </Button>
                  </>
                ) : null}
              </div>
            ) : null}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              {selected.size ? (
                <Button
                  variant="ghost"
                  className="order-last text-destructive"
                  disabled={!actionKeys.size || mutating}
                  onClick={remove}
                >
                  <Iconify iconify="lucide:trash2" size={14} />
                  {text(locale, "Remove", "移除")} ({actionKeys.size})
                </Button>
              ) : null}
              <p
                className="course-credits preview-summary-label helper-text text-meta text-muted-foreground"
                role="status"
              >
                {text(locale, "Showing ", "显示 ") +
                  displayItems.length +
                  " / " +
                  selected.size +
                  text(locale, " selected", " 项已选")}
              </p>
            </div>
            {!displayItems.length ? (
              <p className="text-control leading-[1.65] text-muted-foreground">
                {text(locale, "No saved items match.", "没有符合条件的收藏。")}
              </p>
            ) : null}
            {itemRows}
          </WorkspaceDialog>
        ) : null}
        {backup ? (
          <section className="mb-4 grid w-full min-w-0 gap-3 rounded-lg border border-border bg-card p-4 [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold">
            <h2>
              <Iconify iconify="lucide:lock-keyhole" size={18} />
              {text(locale, "Restore private backup", "恢复私人备份")}
            </h2>
            <p className="text-control leading-[1.65] text-muted-foreground">
              {text(
                locale,
                "Merge into this workspace. Existing items and collection names are kept; members and tags are combined.",
                "合并到当前收藏。保留已有项目和分组名称，合并成员与标签。",
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                disabled={mutating}
                onClick={async () => {
                  setMutating(true);
                  try {
                    const result = await withSavedMutation(() =>
                      restoreLocalBackup(backup),
                    );
                    setNotice(
                      result.added +
                        text(locale, " added · ", " 项已恢复 · ") +
                        result.collections +
                        text(locale, " collections", " 个分组"),
                    );
                    setBackup(null);
                  } catch {
                    setNotice(
                      text(
                        locale,
                        "Restore failed. Check storage and collection limits. Original data is kept.",
                        "恢复失败，请检查存储和分组上限，原数据仍保留。",
                      ),
                    );
                  } finally {
                    setMutating(false);
                  }
                }}
              >
                {text(locale, "Merge backup", "合并备份")}
              </Button>
              <Button
                variant="ghost"
                disabled={mutating}
                onClick={() => setBackup(null)}
              >
                {text(locale, "Cancel", "取消")}
              </Button>
            </div>
          </section>
        ) : null}
        {preview ? (
          <div className="mt-3 grid min-w-0 gap-3 rounded-lg border border-border bg-card p-3">
            <Button
              className="justify-self-end"
              variant="ghost"
              onClick={() => setPreview(null)}
            >
              {text(locale, "Close import", "关闭导入")}
            </Button>
            <CollectionImport
              key={preview.createdAt}
              snapshot={preview}
              locale={locale}
            />
          </div>
        ) : null}
        {matches && !count ? (
          <p className="py-8 text-control text-muted-foreground">
            {text(locale, "No saved items match.", "没有符合条件的收藏。")}
            <Button
              variant="ghost"
              className="text-primary"
              onClick={() => setQuery("")}
            >
              {text(locale, "Clear search", "清空搜索")}
            </Button>
          </p>
        ) : (
          children
        )}
      </div>
    </section>
  );
}
