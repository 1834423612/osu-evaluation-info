"use client";
import { SearchField } from "@/components/ui/search-field";
import { useDraftGuard } from "@/components/forms/draft-guard";
import { authClient } from "@/lib/auth/client";
import { savedScope } from "@/lib/saved/scope";
import { SelectionCheckbox } from "@/components/saved/selection-checkbox";
import { useState, type ReactNode } from "react";
import { editCollections } from "@/lib/saved/collections";
import { CollectionIcon } from "@/components/saved/collection-icon";
import { browserUuid } from "@/lib/uuid";
import type { Route } from "next";
import Link from "next/link";
import {
  Iconify,
  FolderOpen,
  BookOpen,
  Users,
  CalendarDays,
  FileText,
} from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { text, type Locale } from "@/lib/i18n";
import {
  itemKey,
  itemKindName,
  itemTitle,
  itemContext,
  itemHref,
  type SavedSnapshot,
} from "@/lib/saved/exchange";
import { importLocalItems, readLocalItems } from "@/lib/saved/local";
import { withSavedMutation } from "@/lib/saved/mutations";
import { groupSharedItems } from "@/lib/saved/share-groups";
import { courseAcademicCareerLabel } from "@/lib/catalog/presentation";
export function CollectionImport({
  snapshot,
  locale,
  onImported,
  onOpen,
  disabled = false,
  mode = "copy",
  renderItem,
}: {
  snapshot: SavedSnapshot;
  locale: Locale;
  onImported?: (keys: string[]) => void;
  onOpen?: (item: SavedSnapshot["items"][number]) => void;
  disabled?: boolean;
  mode?: "copy" | "sync";
  renderItem?: (item: SavedSnapshot["items"][number]) => ReactNode;
}) {
  const { data: session } = authClient.useSession();
  const accountReady = !!session?.user && !!savedScope();
  const [kind, setKind] = useState("all"),
    [folder, setFolder] = useState("all"),
    [query, setQuery] = useState(""),
    [copyFolders, setCopyFolders] = useState(true);
  const [imported, setImported] = useState(false);
  const [folderIds] = useState(
    () =>
      new Map(
        (snapshot.collections ?? []).map((collection) => [
          collection.id,
          browserUuid(),
        ]),
      ),
  );
  const [selected, setSelected] = useState(
      () => new Set(snapshot.items.map(itemKey)),
    ),
    [result, setResult] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [limit, setLimit] = useState(40);
  useDraftGuard(
    !imported &&
      (selected.size !== snapshot.items.length ||
        snapshot.items.some((item) => !selected.has(itemKey(item))) ||
        (!!snapshot.collections?.length && !copyFolders)),
  );
  let existing = new Set<string>();
  try {
    existing = new Set(readLocalItems().map(itemKey));
  } catch {}
  async function save() {
    setBusy(true);
    try {
      const scope = savedScope();
      const chosen = snapshot.items.filter((x) => selected.has(itemKey(x)));
      const outcome = await withSavedMutation(() => {
        if (scope !== savedScope()) throw Error("account_changed");
        const result = importLocalItems(chosen, mode);
        if (copyFolders && snapshot.collections?.length) {
          const keys = new Set(readLocalItems().map(itemKey));
          const incoming = snapshot.collections
            .map((collection) => ({
              ...collection,
              id: folderIds.get(collection.id)!,
              members: collection.members.filter(
                (key) => selected.has(key) && keys.has(key),
              ),
            }))
            .filter((collection) => collection.members.length);
          editCollections((live) => [
            ...live.filter(
              (collection) =>
                !incoming.some((next) => next.id === collection.id),
            ),
            ...incoming,
          ]);
        }
        return result;
      });
      setResult(
        text(
          locale,
          outcome.added + " added · " + outcome.skipped + " already saved",
          outcome.added + " 项已转存 · " + outcome.skipped + " 项已收藏",
        ),
      );
      setImported(true);
      onImported?.(outcome.addedKeys);
    } catch {
      setResult(
        text(
          locale,
          "Import failed. Check available space and saved-item limits.",
          "导入失败，请检查存储空间与收藏上限。",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  const filtered = snapshot.items.filter(
    (item) =>
      (kind === "all" || item.kind === kind) &&
      (folder === "all" ||
        snapshot.collections
          ?.find((collection) => collection.id === folder)
          ?.members.includes(itemKey(item))) &&
      `${itemTitle(item)} ${itemContext(item)}`
        .toLocaleLowerCase()
        .includes(query.trim().toLocaleLowerCase()),
  );
  const changeSelection = (next: Set<string>) => {
    setSelected(next);
    setImported(false);
  };
  const groups = groupSharedItems(filtered.slice(0, limit), snapshot.items);
  return (
    <section
      className="grid grid-cols-[215px_minmax(0,_1fr)] items-start gap-7 max-[800px]:grid-cols-[minmax(0,_1fr)] max-[800px]:gap-4.5 [&[data-compact]]:grid-cols-[minmax(0,_1fr)] [&[data-compact]]:gap-3.5"
      data-compact={!renderItem || undefined}
      data-telemetry-private
    >
      {!renderItem ? (
        <h2 className="m-0 text-card-title">{snapshot.title}</h2>
      ) : null}
      <aside
        className="sticky top-25 min-w-0 rounded-[12px] bg-card p-[15px_12px] [border:1px_solid_var(--line)] max-[800px]:static max-[800px]:p-3"
        aria-label={text(locale, "Shared folders", "分享的分类")}
      >
        <h2 className="mx-2 mt-0 mb-3.5 flex items-center gap-1.75 text-section-title font-medium text-muted-foreground max-[800px]:mb-2.25">
          <FolderOpen size={15} />
          {text(locale, "Folders", "分类目录")}
        </h2>
        <button
          className="mb-1 flex w-full cursor-pointer items-center gap-[9px] rounded-[8px] bg-transparent p-[11px_9px] text-left text-meta text-foreground [border:1px_solid_transparent] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-[800px]:mr-0 max-[800px]:flex max-[800px]:w-full max-[800px]:max-w-full max-[800px]:border-border max-[800px]:p-[11px] max-[800px]:[vertical-align:top] max-[800px]:[background:var(--subtle-surface)] [&:hover]:[background:var(--subtle-surface)] [&[aria-pressed='true']]:[border-color:color-mix(in_srgb,_var(--primary)_20%,_var(--line))] [&[aria-pressed='true']]:text-primary [&[aria-pressed='true']]:[background:color-mix(in_srgb,_var(--primary)_5%,_var(--surface))]"
          aria-pressed={folder === "all"}
          onClick={() => {
            setFolder("all");
            setLimit(40);
          }}
        >
          <FolderOpen
            className="shrink-0 text-muted-foreground max-[800px]:size-4.75 max-[800px]:text-[#a17e3b]"
            size={17}
          />
          <span className="min-w-0 flex-1 wrap-anywhere">
            {text(locale, "All contents", "全部内容")}
          </span>
          <small className="ml-auto text-meta text-muted-foreground tabular-nums max-[800px]:rounded-[5px] max-[800px]:border max-[800px]:border-border max-[800px]:bg-card max-[800px]:px-1.75 max-[800px]:py-0.75">
            {snapshot.items.length}
          </small>
        </button>
        {(snapshot.collections ?? []).map((collection) => (
          <button
            key={collection.id}
            className="mb-1 flex w-full cursor-pointer items-center gap-[9px] rounded-[8px] bg-transparent p-[11px_9px] text-left text-meta text-foreground [border:1px_solid_transparent] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-[800px]:mr-0 max-[800px]:flex max-[800px]:w-full max-[800px]:max-w-full max-[800px]:border-border max-[800px]:p-[11px] max-[800px]:[vertical-align:top] max-[800px]:[background:var(--subtle-surface)] [&:hover]:[background:var(--subtle-surface)] [&[aria-pressed='true']]:[border-color:color-mix(in_srgb,_var(--primary)_20%,_var(--line))] [&[aria-pressed='true']]:text-primary [&[aria-pressed='true']]:[background:color-mix(in_srgb,_var(--primary)_5%,_var(--surface))]"
            aria-pressed={folder === collection.id}
            onClick={() => {
              setFolder(collection.id);
              setLimit(40);
            }}
          >
            <CollectionIcon
              className="shrink-0 text-muted-foreground max-[800px]:size-4.75 max-[800px]:text-[#a17e3b]"
              icon={collection.icon}
              size={17}
            />
            <span className="min-w-0 flex-1 wrap-anywhere">
              <strong className="block text-meta font-medium">
                {collection.name}
              </strong>
              {collection.tags.length ? (
                <em className="mt-0.75 block text-meta text-muted-foreground not-italic">
                  {collection.tags.join(" · ")}
                </em>
              ) : null}
            </span>
            <small className="ml-auto text-meta text-muted-foreground tabular-nums max-[800px]:rounded-[5px] max-[800px]:border max-[800px]:border-border max-[800px]:bg-card max-[800px]:px-1.75 max-[800px]:py-0.75">
              {collection.members.length}
            </small>
          </button>
        ))}
        {!!snapshot.collections?.length ? (
          <label className="mt-3 flex cursor-pointer gap-2 p-[16px_8px_0] text-meta leading-[1.7] [border-top:1px_solid_var(--line)] max-[800px]:mt-2 max-[800px]:p-[12px_0_0]">
            <input
              className="mt-px size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              type="checkbox"
              checked={copyFolders}
              disabled={disabled || busy}
              onChange={(event) => {
                setCopyFolders(event.target.checked);
                setImported(false);
              }}
            />
            <span>
              {text(locale, "Keep folder organization", "保留分类结构")}
              <small className="mt-0.75 block text-meta text-muted-foreground">
                {text(
                  locale,
                  "Copy folder names, icons and tags with your selection.",
                  "转存所选内容时保留分类名称、图标与标签。",
                )}
              </small>
            </span>
          </label>
        ) : null}
        <div className="flex items-start gap-2 p-[18px_8px_3px] text-meta leading-[1.7] text-muted-foreground max-[800px]:p-[10px_0_0]">
          {accountReady ? (
            <Iconify
              className="mt-0.5 shrink-0"
              iconify="lucide:cloud"
              size={15}
            />
          ) : (
            <Iconify
              className="mt-0.5 shrink-0"
              iconify="lucide:hard-drive"
              size={15}
            />
          )}
          <span>
            {accountReady
              ? text(locale, "Save to your account", "转存至当前账号")
              : text(locale, "Save in this browser", "转存至此浏览器")}
            <small className="mt-0.5 block text-meta">
              {accountReady
                ? text(
                    locale,
                    "Cross-device updates require account sync to be enabled.",
                    "开启账号同步后可在其他设备获取。",
                  )
                : text(
                    locale,
                    "Sign in to sync across devices.",
                    "登录后可跨设备同步。",
                  )}
            </small>
          </span>
        </div>
      </aside>
      <div className="min-w-0">
        <div className="m-[0_0_16px] flex flex-wrap items-center justify-between gap-4 max-[800px]:gap-3">
          <div>
            <h2 className="mt-0 mb-1.25 text-section-title font-semibold wrap-anywhere">
              {folder === "all"
                ? text(locale, "Shared contents", "分享内容")
                : snapshot.collections?.find(
                    (collection) => collection.id === folder,
                  )?.name}
            </h2>
            <p className="m-0 text-meta text-muted-foreground">
              {filtered.length} {text(locale, "items in this view", "项内容")} ·{" "}
              {text(locale, "Preview before copying", "可先预览，再转存")}
            </p>
          </div>
          <label className="flex max-w-70 min-w-47.5 items-center gap-2 rounded-[8px] bg-card p-[9px_11px] text-muted-foreground [border:1px_solid_var(--line)] max-[800px]:w-full max-[800px]:max-w-none [&:focus-within]:[outline:2px_solid_color-mix(in_srgb,_var(--primary)_50%,_transparent)] [&:focus-within]:outline-offset-[2px]">
            <Iconify iconify="lucide:search" size={15} />
            <SearchField
              className="w-full min-w-0 border-0 bg-transparent text-meta text-foreground outline-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              name="shared-search"
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setLimit(40);
              }}
              placeholder={text(
                locale,
                "Find a course or teacher…",
                "查找课程或教师…",
              )}
              aria-label={text(
                locale,
                "Search shared contents",
                "搜索分享内容",
              )}
            />
          </label>
        </div>
        <div
          className="flex flex-wrap gap-1.5 p-[0_0_14px] [border-bottom:1px_solid_var(--line)] max-[800px]:flex-nowrap max-[800px]:gap-0.5 max-[800px]:overflow-x-auto"
          aria-label={text(locale, "Content types", "内容类型")}
        >
          {["all", "course", "section", "instructor", "syllabus"].map(
            (value) => {
              const Icon =
                value === "course"
                  ? BookOpen
                  : value === "section"
                    ? CalendarDays
                    : value === "instructor"
                      ? Users
                      : value === "syllabus"
                        ? FileText
                        : FolderOpen;
              return (
                <button
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border border-transparent bg-transparent px-2.5 py-1.75 text-meta text-muted-foreground hover:bg-card hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:border-border aria-pressed:bg-card aria-pressed:text-primary aria-pressed:shadow-[0_1px_3px_#00000006] max-[800px]:shrink-0 max-[800px]:px-2"
                  key={value}
                  aria-pressed={kind === value}
                  onClick={() => {
                    setKind(value);
                    setLimit(40);
                  }}
                >
                  <Icon size={14} />
                  {value === "all"
                    ? text(locale, "All", "全部")
                    : itemKindName(
                        value as SavedSnapshot["items"][number]["kind"],
                        locale,
                      )}
                  <small className="rounded bg-[var(--subtle-surface)] px-1.25 py-0.25 text-meta text-muted-foreground">
                    {
                      snapshot.items.filter(
                        (item) => value === "all" || item.kind === value,
                      ).length
                    }
                  </small>
                </button>
              );
            },
          )}
        </div>
        <div className="flex min-w-0 items-center gap-3 p-[12px_0] max-[800px]:flex-wrap max-[800px]:gap-2">
          <SelectionCheckbox
            className="m-0 gap-1.75 text-meta"
            inputClassName="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            keys={filtered.map(itemKey)}
            selected={selected}
            onChange={changeSelection}
            label={text(locale, "Select this view", "全选当前列表")}
            disabled={disabled || busy}
          />
          <span className="text-meta text-muted-foreground" aria-live="polite">
            {selected.size} {text(locale, "selected", "项已选")}
          </span>
          <Button
            className="ml-auto text-meta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-[800px]:px-2.5"
            disabled={disabled || !selected.size || busy}
            onClick={() => void save()}
          >
            <Iconify iconify="lucide:check" size={14} />
            {busy
              ? text(locale, "Saving…", "正在转存…")
              : text(locale, "Save selected", "转存所选")}{" "}
            · {selected.size}
          </Button>
        </div>
        {result ? (
          <p
            className="m-[0_0_14px] rounded-[9px] p-[12px_14px] text-meta text-foreground [background:color-mix(in_srgb,_#398675_5%,_var(--surface))] [border:1px_solid_color-mix(in_srgb,_#398675_30%,_var(--line))]"
            role="status"
          >
            {result}
          </p>
        ) : null}
        <div className="grid grid-cols-[minmax(0,_1fr)] gap-7 max-[800px]:gap-6">
          {groups.map((group) => (
            <section key={group.id} className="min-w-0">
              <header className="m-[0_0_12px] flex items-start justify-between gap-[12px_20px] max-[800px]:flex-wrap max-[800px]:gap-1.5">
                <div className="min-w-0">
                  <h3 className="m-0 flex items-center gap-2 text-card-title leading-[1.5] font-semibold wrap-anywhere">
                    {group.kind === "course" ? (
                      <BookOpen
                        className="shrink-0 text-muted-foreground"
                        size={17}
                      />
                    ) : (
                      <Users
                        className="shrink-0 text-muted-foreground"
                        size={17}
                      />
                    )}
                    {group.kind === "course"
                      ? group.label
                      : text(locale, "Teachers", "教师")}
                  </h3>
                  {group.kind === "course" && group.title ? (
                    <p className="mt-1 mb-0 text-meta leading-[1.5] wrap-anywhere text-muted-foreground">
                      {group.title}
                    </p>
                  ) : null}
                </div>
                {group.kind === "course" ? (
                  <div className="course-credits preview-summary-label helper-text flex flex-wrap justify-end gap-[6px_12px] pt-[3px] text-meta text-muted-foreground max-[800px]:w-full max-[800px]:justify-start">
                    <span className="inline-flex items-center gap-1.25">
                      <CalendarDays className="shrink-0" size={13} />
                      {group.term ||
                        group.termCode ||
                        text(locale, "Term unspecified", "未标明学期")}
                    </span>
                    <span className="inline-flex items-center gap-1.25">
                      {group.campus ||
                        group.campusCode ||
                        text(locale, "Campus unspecified", "未标明校区")}
                    </span>
                  </div>
                ) : null}
              </header>
              <ul className="m-0 overflow-clip rounded-[12px] bg-card p-0 [border:1px_solid_var(--line)] [list-style:none]">
                {group.items.map((item) => {
                  const key = itemKey(item),
                    href = itemHref(item);
                  const title =
                    item.kind === "course"
                      ? text(locale, "Course overview", "课程概览")
                      : item.kind === "instructor"
                        ? item.payload.name
                        : `${item.kind === "section" ? item.payload.section.component : text(locale, "Section", "班次")} ${item.payload.section.section} · #${item.payload.section.classNumber}`;
                  const career =
                    item.kind === "course"
                      ? courseAcademicCareerLabel(item.payload, locale)
                      : "";
                  const content =
                    renderItem?.(item) ??
                    (item.kind === "instructor" ? (
                      item.payload.courses.length ? (
                        <div>
                          <strong className="block text-meta font-medium">
                            {text(locale, "Related courses", "相关课程")}
                          </strong>
                          <ul className="mt-1.5 mb-0 list-none p-0">
                            {item.payload.courses.map((course) => (
                              <li
                                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-1.5 text-foreground not-first:border-t not-first:border-border"
                                key={course.id}
                              >
                                <span className="min-w-0 wrap-anywhere">
                                  {course.label}
                                  <small className="ml-2 text-meta text-muted-foreground max-[800px]:ml-0 max-[800px]:block">
                                    {course.title}
                                  </small>
                                </span>
                                <span className="text-meta text-muted-foreground">
                                  {[
                                    course.term || course.termCode,
                                    course.campusCode,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : item.payload.rmp ? (
                        <p className="m-0">
                          {text(
                            locale,
                            "Rate My Professors profile",
                            "Rate My Professors 资料",
                          )}
                        </p>
                      ) : null
                    ) : item.kind === "syllabus" ? (
                      <p className="m-0">
                        {[
                          item.payload.section.component,
                          item.payload.section.session,
                          item.payload.entry.subtitle,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    ) : item.kind === "section" ? (
                      <p className="m-0">{item.payload.section.session}</p>
                    ) : null);
                  return (
                    <li
                      key={key}
                      className="min-w-0 not-first:border-t not-first:border-border [&[data-selected]]:[background:color-mix(in_srgb,_var(--primary)_2%,_var(--surface))]"
                      data-kind={item.kind}
                      data-selected={selected.has(key) || undefined}
                    >
                      <div className="grid grid-cols-[minmax(0,_1fr)_auto_auto] items-center gap-2.5 p-[14px_16px_10px] max-[800px]:gap-2 max-[800px]:p-[13px]">
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                          <input
                            className="h-4.5 w-4.5 shrink-0 [accent-color:var(--primary,_#ba0c2f)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                            type="checkbox"
                            disabled={disabled || busy}
                            checked={selected.has(key)}
                            aria-label={
                              text(locale, "Select ", "选择 ") + itemTitle(item)
                            }
                            onChange={() => {
                              const next = new Set(selected);
                              if (next.has(key)) next.delete(key);
                              else next.add(key);
                              changeSelection(next);
                            }}
                          />
                          <span className="min-w-0">
                            <strong className="block text-control leading-[1.5] font-semibold wrap-anywhere max-[800px]:text-meta">
                              {title}
                            </strong>
                            {item.kind === "course" ? (
                              <small className="mt-1 block text-meta leading-[1.6] text-muted-foreground">
                                {item.payload.creditsMin}
                                {item.payload.creditsMax !==
                                item.payload.creditsMin
                                  ? `–${item.payload.creditsMax}`
                                  : ""}{" "}
                                {text(locale, "credits", "学分")}
                                {career ? ` · ${career}` : ""}
                              </small>
                            ) : null}
                          </span>
                        </label>
                        <span
                          className="inline-flex items-center gap-[5px] rounded-[5px] p-[5px_8px] text-meta whitespace-nowrap text-foreground [background:color-mix(in_srgb,_var(--primary)_6%,_var(--surface))] max-[800px]:p-[4px_6px] max-[800px]:text-meta [&[data-kind='instructor']]:[background:color-mix(in_srgb,_#9678bd_12%,_var(--surface))] [&[data-kind='section']]:[background:color-mix(in_srgb,_#4285b4_12%,_var(--surface))] [&[data-kind='syllabus']]:[background:color-mix(in_srgb,_#c29a48_13%,_var(--surface))]"
                          data-kind={item.kind}
                        >
                          {item.kind === "course" ? (
                            <BookOpen
                              className="max-[800px]:hidden"
                              size={12}
                            />
                          ) : item.kind === "section" ? (
                            <CalendarDays
                              className="max-[800px]:hidden"
                              size={12}
                            />
                          ) : item.kind === "instructor" ? (
                            <Users className="max-[800px]:hidden" size={12} />
                          ) : (
                            <FileText
                              className="max-[800px]:hidden"
                              size={12}
                            />
                          )}
                          {itemKindName(item.kind, locale)}
                        </span>
                        {onOpen && href ? (
                          <Button
                            className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={
                              text(locale, "Preview ", "预览 ") +
                              itemTitle(item)
                            }
                            onClick={() => onOpen(item)}
                          >
                            <Iconify iconify="lucide:external-link" size={15} />
                          </Button>
                        ) : href ? (
                          <Link
                            className="grid h-8 w-8 [place-items:center] rounded-[6px] text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&:hover]:text-primary [&:hover]:[background:var(--subtle-surface)]"
                            href={href as Route}
                            aria-label={
                              text(locale, "Open ", "打开 ") + itemTitle(item)
                            }
                          >
                            <Iconify iconify="lucide:external-link" size={15} />
                          </Link>
                        ) : null}
                      </div>
                      {content ? (
                        // Caller-supplied renderItem content keeps paragraph slot spacing.
                        <div className="course-credits preview-summary-label helper-text p-[0_16px_14px_46px] text-meta leading-[1.7] text-muted-foreground max-[800px]:p-[0_13px_14px_43px] [&_p]:m-[0_0_8px] [&_p:last-child]:mb-0">
                          {content}
                        </div>
                      ) : null}
                      {existing.has(key) ? (
                        <span className="inline-flex items-center gap-1 p-[8px_16px] text-meta [color:#398675]">
                          <Iconify iconify="lucide:check" size={11} />
                          {text(
                            locale,
                            "Already in your favorites",
                            "已在你的收藏中",
                          )}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
        {!filtered.length ? (
          <div className="grid [justify-items:center] p-[46px_16px] text-center text-muted-foreground">
            <Iconify iconify="lucide:search" size={24} />
            <h3>{text(locale, "No matching items", "没有匹配的内容")}</h3>
            <p>
              {text(
                locale,
                "Try another category or search term.",
                "可切换分类或修改搜索内容。",
              )}
            </p>
          </div>
        ) : null}
        {limit < filtered.length ? (
          <Button
            className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            variant="outline"
            onClick={() => setLimit((value) => value + 40)}
          >
            {text(locale, "Show more", "显示更多")}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
