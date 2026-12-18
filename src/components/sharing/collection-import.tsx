"use client";
import { CampusLabel } from "@/components/ui/campus-label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SearchField } from "@/components/ui/search-field";
import { useDraftGuard } from "@/components/forms/draft-guard";
import { authClient } from "@/lib/auth/client";
import { authenticatedAccount, savedScope } from "@/lib/saved/scope";
import { SelectionCheckbox } from "@/components/saved/selection-checkbox";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { editCollections, mergeImportedFolders } from "@/lib/saved/collections";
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
import { createLocalTextIndex } from "@/lib/search/local-text";
import { courseAcademicCareerLabel } from "@/lib/catalog/presentation";
export function CollectionImport({
  snapshot,
  locale,
  beforeImport,
  onImported,
  onOpen,
  disabled = false,
  mode = "copy",
  renderItem,
}: {
  snapshot: SavedSnapshot;
  locale: Locale;
  beforeImport?: () => Promise<boolean>;
  onImported?: (keys: string[]) => void | Promise<void>;
  onOpen?: (item: SavedSnapshot["items"][number]) => void;
  disabled?: boolean;
  mode?: "copy" | "sync";
  renderItem?: (item: SavedSnapshot["items"][number]) => ReactNode;
}) {
  const field = useRef<HTMLInputElement>(null);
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
  const saving = useRef(false);
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function save() {
    if (saving.current || disabled || !selected.size) return;
    saving.current = true;
    setBusy(true);
    setResult(null);
    try {
      const scope = savedScope(),
        actor = authenticatedAccount();
      const active = () =>
        alive.current &&
        scope === savedScope() &&
        actor === authenticatedAccount();
      // Authorize immediately before each explicit save. Never hold an
      // IndexedDB transaction open while waiting for a network response.
      if (
        beforeImport &&
        (!(await beforeImport().catch(() => false)) || !active())
      ) {
        if (alive.current)
          setResult(
            text(
              locale,
              "Could not confirm access. Nothing was saved.",
              "无法核对分享权限，未转存任何内容。",
            ),
          );
        return;
      }
      const chosen = snapshot.items.filter((x) => selected.has(itemKey(x)));
      const outcome = await withSavedMutation(() => {
        if (!active()) throw Error("account_changed");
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
          editCollections((live) => mergeImportedFolders(live, incoming));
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
      try {
        await onImported?.(outcome.addedKeys);
      } catch {
        // Local persistence has already committed. Do not ask the user to
        // repeat the save just because its optional completion report failed.
        if (active())
          setResult(
            (value) =>
              value +
              text(locale, " · Share count not updated", " · 分享统计未更新"),
          );
      }
    } catch {
      setResult(
        text(
          locale,
          "Import failed. Check available space and saved-item limits.",
          "导入失败，请检查存储空间与收藏上限。",
        ),
      );
    } finally {
      saving.current = false;
      if (alive.current) setBusy(false);
    }
  }
  const folderKeys =
    folder === "all"
      ? null
      : new Set(
          snapshot.collections?.find((collection) => collection.id === folder)
            ?.members,
        );
  const itemIndex = useMemo(
    () =>
      createLocalTextIndex(snapshot.items, (item) => [
        itemTitle(item),
        itemContext(item),
        itemKindName(item.kind, locale),
      ]),
    [snapshot.items, locale],
  );
  const scoped = itemIndex
    .filter(query)
    .filter((item) => !folderKeys || folderKeys.has(itemKey(item)));
  const filtered =
    kind === "all" ? scoped : scoped.filter((item) => item.kind === kind);
  const outsideView =
    selected.size -
    filtered.filter((item) => selected.has(itemKey(item))).length;
  const changeSelection = (next: Set<string>) => {
    setSelected(next);
    setImported(false);
  };
  const groups = groupSharedItems(filtered.slice(0, limit), snapshot.items);
  return (
    <section
      className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(195px,22%)_minmax(0,1fr)] lg:gap-9"
      data-compact={!renderItem || undefined}
      data-telemetry-private
    >
      {!renderItem ? (
        <h2 className="text-card-title font-semibold wrap-anywhere lg:col-span-2">
          {snapshot.title}
        </h2>
      ) : null}
      <aside
        className="min-w-0 border-b border-border pb-3 lg:sticky lg:top-[calc(var(--app-header-height)+1rem)] lg:max-h-[calc(100dvh-var(--app-header-height)-2rem)] lg:overflow-y-auto lg:border-r lg:border-b-0 lg:pr-5"
        aria-label={text(locale, "Shared folders", "分享的分类")}
      >
        {!!snapshot.collections?.length && (
          <>
            <h2 className="mb-2 flex items-center gap-2 text-control font-semibold">
              <FolderOpen size={15} />
              {text(locale, "Folders", "分类目录")}
            </h2>
            <div className="flex max-w-full gap-2 overflow-x-auto py-1 lg:grid lg:gap-0 lg:overflow-visible">
              <button
                className="flex min-h-11 max-w-full shrink-0 cursor-pointer items-center gap-2.5 border-b-2 border-transparent px-2 py-2 text-left text-control hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary aria-pressed:border-primary aria-pressed:bg-accent/50 aria-pressed:font-medium aria-pressed:text-primary max-lg:max-w-64 lg:w-full lg:border-b-0 lg:border-l-2"
                aria-pressed={folder === "all"}
                onClick={() => {
                  setFolder("all");
                  setLimit(40);
                }}
              >
                <FolderOpen className="shrink-0" size={17} />
                <span className="min-w-0 flex-1 wrap-anywhere">
                  {text(locale, "All contents", "全部内容")}
                </span>
                <small className="ml-auto text-meta text-muted-foreground tabular-nums">
                  {snapshot.items.length}
                </small>
              </button>
              {(snapshot.collections ?? []).map((collection) => (
                <button
                  key={collection.id}
                  className="flex min-h-11 max-w-full shrink-0 cursor-pointer items-center gap-2.5 border-b-2 border-transparent px-2 py-2 text-left text-control hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary aria-pressed:border-primary aria-pressed:bg-accent/50 aria-pressed:font-medium aria-pressed:text-primary max-lg:max-w-64 lg:w-full lg:border-b-0 lg:border-l-2"
                  aria-pressed={folder === collection.id}
                  onClick={() => {
                    setFolder(collection.id);
                    setLimit(40);
                  }}
                >
                  <CollectionIcon
                    className="shrink-0"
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
                  <small className="ml-auto text-meta text-muted-foreground tabular-nums">
                    {collection.members.length}
                  </small>
                </button>
              ))}
            </div>
          </>
        )}
        {!!snapshot.collections?.length ? (
          <label className="mt-2 flex cursor-pointer gap-2 text-meta leading-relaxed lg:mt-3 lg:border-t lg:border-border lg:pt-4">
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
        <div className="flex items-start gap-2 text-meta font-medium not-first:mt-3 [&_small]:font-normal [&_small]:text-muted-foreground">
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
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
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
          <div className="flex min-h-10 w-full items-center gap-2 rounded-md border border-border bg-card px-3 text-muted-foreground focus-within:border-primary focus-within:outline-2 focus-within:outline-ring/40 sm:max-w-72">
            <Iconify iconify="lucide:search" size={15} />
            <SearchField
              ref={field}
              className="min-w-0 flex-1 bg-transparent text-control text-foreground outline-none max-sm:text-body [&::-webkit-search-cancel-button]:hidden"
              name="shared-search"
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setLimit(40);
              }}
              placeholder={text(locale, "Find an item…", "查找分享项…")}
              aria-label={text(
                locale,
                "Search shared contents",
                "搜索分享内容",
              )}
            />
            {query && (
              <Button
                size="icon-sm"
                variant="ghost"
                onClick={() => {
                  setQuery("");
                  setLimit(40);
                  field.current?.focus();
                }}
                aria-label={text(locale, "Clear search", "清空搜索")}
              >
                <Iconify iconify="lucide:x" size={14} />
              </Button>
            )}
          </div>
        </div>
        <ToggleGroup
          type="single"
          value={kind}
          onValueChange={(next) => {
            if (next) {
              setKind(next);
              setLimit(40);
            }
          }}
          layout="categories"
          aria-label={text(locale, "Content types", "内容类型")}
          size="sm"
          variant="outline"
          spacing={1}
          className="my-3"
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
                <ToggleGroupItem
                  className="rounded-none border-0 border-b-2 border-transparent shadow-none data-[state=on]:border-primary data-[state=on]:bg-transparent data-[state=on]:font-semibold data-[state=on]:text-primary"
                  value={value}
                  key={value}
                >
                  <Icon size={14} />
                  {value === "all"
                    ? text(locale, "All", "全部")
                    : itemKindName(
                        value as SavedSnapshot["items"][number]["kind"],
                        locale,
                      )}
                  <small className="text-meta tabular-nums">
                    {
                      scoped.filter(
                        (item) => value === "all" || item.kind === value,
                      ).length
                    }
                  </small>
                </ToggleGroupItem>
              );
            },
          )}
        </ToggleGroup>
        <div className="sticky top-[var(--app-header-height)] z-10 mb-5 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-y border-border bg-background py-2">
          <SelectionCheckbox
            className="m-0 min-w-fit gap-1.75 text-meta whitespace-nowrap"
            inputClassName="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            keys={filtered.map(itemKey)}
            selected={selected}
            onChange={changeSelection}
            label={text(locale, "Select this view", "全选当前列表")}
            disabled={disabled || busy}
          />
          <span
            className="text-meta text-muted-foreground max-sm:order-last max-sm:basis-full"
            aria-live="polite"
          >
            {selected.size} {text(locale, "selected", "项已选")}
            {outsideView > 0 &&
              text(
                locale,
                ` · ${outsideView} outside this view`,
                ` · 其中 ${outsideView} 项在当前列表外`,
              )}
          </span>
          <Button
            className="ml-auto text-meta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-[800px]:px-2 max-[370px]:[&_svg]:hidden"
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
            className="mb-3 border-l-2 border-primary pl-3 text-control"
            role="status"
          >
            {result}
          </p>
        ) : null}
        <div className="grid grid-cols-[minmax(0,_1fr)] gap-4">
          {groups.map((group) => (
            <section
              key={group.id}
              className="min-w-0 overflow-hidden rounded-lg border border-border bg-card"
            >
              <header className="flex items-start justify-between gap-[12px_20px] bg-muted/50 p-3 max-[800px]:flex-wrap max-[800px]:gap-1.5">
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
                      {group.campus || group.campusCode ? (
                        <CampusLabel
                          value={group.campus || group.campusCode || ""}
                          locale={locale}
                        />
                      ) : (
                        text(locale, "Campus unspecified", "未标明校区")
                      )}
                    </span>
                  </div>
                ) : null}
              </header>
              <ul className="border-t border-border">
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
                      className="min-w-0 border-l-2 border-transparent not-first:border-t not-first:border-t-border data-selected:border-l-primary/70 data-selected:bg-accent/20"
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
                          className="inline-flex items-center gap-1 text-meta whitespace-nowrap text-muted-foreground"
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
                        <span className="inline-flex items-center gap-1 p-[8px_16px] text-meta text-[#286347]">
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
            className="mt-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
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
