"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useSyncExternalStore } from "react";
import { AdminShortcut } from "@/components/admin/admin-menu";
import { EmptyResult } from "@/components/brand/empty-result";
import { AppFooter } from "@/components/layout/app-footer";
import { AppHeader } from "@/components/layout/app-header";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { CampusLabel } from "@/components/ui/campus-label";
import { CampusSelect } from "@/components/ui/campus-select";
import { Iconify } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page-header";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FilterBar } from "@/components/ui/workspace-panel";
import { usePreferences } from "@/hooks/use-preferences";
import { useRmpResource } from "@/hooks/use-rmp-resource";
import { text } from "@/lib/i18n";
import { browserStorage } from "@/lib/preferences/browser-storage";
import { RMP_LIBRARY_PAGE_SIZE } from "@/lib/rmp/library-input";
import type { RmpLibraryResult } from "@/lib/rmp/library-types";
import { cn } from "@/lib/utils";
import { FacultyArtwork, FacultyMonogram } from "./faculty-art";
import {
  CompareButton,
  CompareTray,
  useFacultyComparison,
} from "./faculty-compare";
import { FacultyScores } from "./faculty-scores";
import { RmpIdentityBadge } from "./library-shared";
import { RmpSaveButton } from "./rmp-save-button";

const VIEW_KEY = "course-atlas:rmp-view:v1";
const viewEvent = "course-atlas:rmp-view-change";
let memoryView: "grid" | "list" | null = null;
const readView = (): "grid" | "list" => {
  if (memoryView) return memoryView;
  try {
    return browserStorage().getItem(VIEW_KEY) === "grid" ? "grid" : "list";
  } catch {
    return "list";
  }
};
const subscribeView = (listener: () => void) => {
  const storageChanged = () => {
    memoryView = null;
    listener();
  };
  window.addEventListener("storage", storageChanged);
  window.addEventListener(viewEvent, listener);
  return () => {
    window.removeEventListener("storage", storageChanged);
    window.removeEventListener(viewEvent, listener);
  };
};
const serverView = () => "list" as const;
function saveView(value: "grid" | "list") {
  memoryView = value;
  try {
    browserStorage().setItem(VIEW_KEY, value);
  } catch {
    /* Restricted storage keeps the page usable. */
  }
  window.dispatchEvent(new Event(viewEvent));
}
export function RmpLibrary({
  query = "",
  campus = "ALL",
  identity = "all",
  offset = 0,
}: {
  query?: string;
  campus?: string;
  identity?: string;
  offset?: number;
}) {
  const { locale } = usePreferences();
  const router = useRouter();
  const view = useSyncExternalStore(subscribeView, readView, serverView);
  const params = new URLSearchParams({
    q: query,
    campus,
    identity,
    offset: String(offset),
  });
  const { data, loading, error, retry } = useRmpResource<RmpLibraryResult>(
    `/api/rmp/professors?${params}`,
  );
  const comparison = useFacultyComparison(data?.profiles);
  function pageLink(next: number) {
    const p = new URLSearchParams(params);
    p.set("offset", String(next));
    return `/rmp?${p}` as const;
  }

  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  function clearSearch() {
    if (input.current) {
      input.current.value = "";
      input.current.focus();
    }
  }
  const filtered = Boolean(query) || campus !== "ALL" || identity !== "all";
  function search(nextIdentity: string) {
    if (!form.current) return;
    const values = new FormData(form.current);
    const next = new URLSearchParams({
      q: String(values.get("q") ?? "").trim(),
      campus: String(values.get("campus") ?? campus),
      identity: nextIdentity,
    });
    router.push(`/rmp?${next}`);
  }
  return (
    <>
      <AppHeader active="rmp" />
      <AppShell className="saved-shell explorer-shell">
        <div className="relative isolate overflow-hidden rounded-xl bg-[#114b49] p-4 text-[#fff7e1] sm:px-6 sm:py-5 lg:px-8 lg:py-6">
          <FacultyArtwork />
          <FilterBar
            ref={form}
            role="search"
            aria-label={text(locale, "RMP faculty library", "RMP 教师库")}
            className="relative block min-w-0 rounded-none border-0 bg-transparent p-0 sm:max-w-[66%] sm:p-0 lg:max-w-[min(65%,47rem)]"
            key={`${query}:${campus}:${identity}:${offset}`}
            onSubmit={(event) => {
              event.preventDefault();
              search(identity);
            }}
          >
            <PageHeader
              className="mb-2 max-w-[70%] justify-start gap-x-3 gap-y-0 sm:mb-4 sm:max-w-none [&_h1]:text-[#fff7e1]"
              title={text(locale, "RMP faculty library", "RMP 教师库")}
              actions={
                <CampusSelect
                  locale={locale}
                  includeAll
                  name="campus"
                  defaultValue={campus}
                  aria-label={text(locale, "Campus", "校区")}
                  className="gap-1.5 rounded-full border-0 bg-transparent px-2 text-[#dcf4e9] hover:bg-white/10 focus-visible:outline-[#ffcf73] max-sm:-ml-1.5 [&_span]:min-w-max! [&_svg]:text-[#dcf4e9]!"
                />
              }
            />
            <div className="flex min-w-0 items-center rounded-full bg-card p-1 pl-4 text-foreground focus-within:ring-2 focus-within:ring-[#ffcf73] focus-within:ring-offset-2 focus-within:ring-offset-[#114b49]">
              <label className="peer min-w-0 flex-1">
                <span className="sr-only">
                  {text(
                    locale,
                    "Name, department or RMP course code",
                    "姓名、院系或 RMP 课程代码",
                  )}
                </span>
                <SearchField
                  ref={input}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Escape" &&
                      !event.nativeEvent.isComposing &&
                      event.currentTarget.value
                    ) {
                      event.preventDefault();
                      clearSearch();
                    }
                  }}
                  name="q"
                  defaultValue={query}
                  maxLength={100}
                  className="cursor-text border-0! bg-transparent! px-0! pr-2! caret-[#114b49] outline-none! focus-visible:shadow-none! [&::-webkit-search-cancel-button]:hidden"
                  placeholder={text(
                    locale,
                    "Name, dept. or course",
                    "姓名、院系或课程代码",
                  )}
                />
              </label>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={text(locale, "Clear search", "清除搜索内容")}
                title={text(locale, "Clear search", "清除搜索内容")}
                onClick={clearSearch}
                className="mr-1 rounded-full text-muted-foreground peer-has-[:placeholder-shown]:hidden"
              >
                <Iconify iconify="lucide:x" />
              </Button>
              <Button
                type="submit"
                title={text(locale, "Search", "搜索")}
                className="h-10 rounded-full bg-[#ffda91] text-[#322339] hover:bg-[#ffc76c] focus-visible:outline-[#322339] max-sm:size-10 max-sm:p-0 sm:has-[>svg]:px-5"
              >
                <Iconify iconify="lucide:search" size={18} />
                <span className="max-sm:sr-only">
                  {text(locale, "Search", "搜索")}
                </span>
              </Button>
            </div>
          </FilterBar>
        </div>
        <div className="mt-3 mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-border pb-2 sm:mt-4 sm:mb-3 md:pb-0">
          <ToggleGroup
            type="single"
            layout="categories"
            spacing={1}
            value={identity}
            aria-label={text(locale, "Official identity", "官方身份")}
            onValueChange={(value) => {
              if (value) search(value);
            }}
            className="max-sm:w-full md:pb-0! max-sm:[&>button]:px-1.5"
          >
            {[
              ["all", text(locale, "All profiles", "全部档案")],
              ["verified", text(locale, "Verified", "已确认")],
              ["unverified", text(locale, "Unconfirmed", "待确认")],
            ].map(([value, label]) => (
              <ToggleGroupItem
                key={value}
                value={value}
                className="rounded-none border-b-[3px] border-transparent bg-transparent font-medium text-muted-foreground hover:bg-transparent hover:text-primary data-[state=on]:border-primary data-[state=on]:bg-transparent data-[state=on]:font-semibold data-[state=on]:text-primary md:min-h-10"
              >
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className="flex max-w-full flex-wrap items-center gap-2 max-[370px]:gap-1 max-sm:w-full">
            <span
              role="status"
              className="mr-auto text-meta text-muted-foreground tabular-nums sm:mr-2"
            >
              {data
                ? text(
                    locale,
                    `${data.total.toLocaleString()} ${data.total === 1 ? "profile" : "profiles"}`,
                    `${data.total.toLocaleString()} 份档案`,
                  )
                : null}
            </span>
            <ToggleGroup
              type="single"
              spacing={1}
              value={view}
              onValueChange={(value) => {
                if (value === "grid" || value === "list") saveView(value);
              }}
              aria-label={text(locale, "Display", "显示方式")}
              size="sm"
            >
              <ToggleGroupItem
                value="grid"
                aria-label={text(locale, "Grid view", "网格视图")}
                title={text(locale, "Grid view", "网格视图")}
                className="px-2"
              >
                <Iconify iconify="lucide:layout-grid" size={16} />
                <span className="max-lg:hidden">
                  {text(locale, "Grid", "网格")}
                </span>
              </ToggleGroupItem>
              <ToggleGroupItem
                value="list"
                aria-label={text(locale, "List view", "列表视图")}
                title={text(locale, "List view", "列表视图")}
                className="px-2"
              >
                <Iconify iconify="lucide:list" size={16} />
                <span className="max-lg:hidden">
                  {text(locale, "List", "列表")}
                </span>
              </ToggleGroupItem>
            </ToggleGroup>
            <Button
              variant="ghost"
              size="icon-sm"
              type="button"
              onClick={retry}
              disabled={loading}
              title={text(locale, "Reload", "重新读取")}
              aria-label={text(
                locale,
                "Reload saved data",
                "重新读取已保存数据",
              )}
            >
              <Iconify iconify="lucide:refresh-cw" size={16} />
            </Button>
            <AdminShortcut
              locale={locale}
              href="/admin/rmp"
              label={text(locale, "Bindings", "管理绑定")}
            />
          </div>
        </div>
        {filtered && (
          <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-muted-foreground">
            {query && (
              <span className="wrap-anywhere">
                {text(locale, "Search results for", "搜索结果")} “{query}”
              </span>
            )}
            {campus !== "ALL" && <CampusLabel value={campus} locale={locale} />}
            <Button variant="link" size="sm" className="h-8 px-0" asChild>
              <Link href="/rmp">
                <Iconify iconify="lucide:x" size={14} />
                {text(locale, "Clear filters", "清除筛选")}
              </Link>
            </Button>
          </div>
        )}
        <CompareTray comparison={comparison} locale={locale} />
        {loading ? (
          <div role="status" className="grid gap-3">
            <span className="sr-only">
              {text(locale, "Loading profiles…", "正在读取档案…")}
            </span>
            {[1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-24 rounded-lg" />
            ))}
          </div>
        ) : error ? (
          <p role="alert" className="py-6 text-center">
            {text(locale, "Could not load RMP data.", "RMP 数据暂不可用。")}{" "}
            <Button variant="link" size="sm" onClick={retry}>
              {text(locale, "Retry", "重试")}
            </Button>
          </p>
        ) : data && !data.profiles.length ? (
          <EmptyResult layout="stack">
            {text(locale, "No matching profiles", "没有找到相关档案")}
          </EmptyResult>
        ) : null}
        <div
          className={
            view === "list"
              ? "@container/roster grid min-w-0 grid-cols-1"
              : "grid grid-cols-[repeat(auto-fill,minmax(min(100%,21rem),1fr))] gap-x-6"
          }
          data-rmp-library-view={view}
          data-view={view}
        >
          {view === "list" && Boolean(data?.profiles.length) && (
            <div
              aria-hidden="true"
              className="hidden grid-cols-[minmax(0,1fr)_minmax(19rem,35%)_7.5rem_8rem] gap-4 px-3 py-2 text-meta font-medium text-muted-foreground @min-[960px]/roster:grid"
            >
              <span>{text(locale, "Instructor", "教师")}</span>
              <div className="grid grid-cols-3 gap-2">
                <span>{text(locale, "RMP quality", "RMP 评分")}</span>
                <span>{text(locale, "Difficulty", "难度")}</span>
                <span>{text(locale, "Would take again", "愿意再选")}</span>
              </div>
              <span>{text(locale, "Saved reviews", "已保存评价")}</span>
            </div>
          )}
          {data?.profiles.map((profile) => (
            <article
              className={cn(
                "group/profile relative grid min-w-0 items-center gap-x-4 gap-y-3 py-4",
                view === "list"
                  ? "grid-cols-[minmax(0,1fr)_auto] border-b border-border px-1 hover:bg-[#e7f5ed]/60 @min-[660px]/roster:px-3 @min-[660px]/roster:@max-[960px]/roster:grid-cols-2 @min-[960px]/roster:grid-cols-[minmax(0,1fr)_minmax(19rem,35%)_7.5rem_8rem]"
                  : "grid-cols-[minmax(0,1fr)_auto] content-between border-b border-border px-1 hover:bg-[#e7f5ed]/60 sm:px-2",
              )}
              key={profile.id}
              data-rmp-profile={profile.id}
            >
              <div className="col-span-full flex min-w-0 items-start gap-3 @min-[660px]/roster:col-span-1">
                <FacultyMonogram id={profile.id} name={profile.name} />
                <div className="min-w-0 flex-1">
                  <h2 className="m-0 flex flex-wrap items-baseline gap-x-1.5 text-course-title font-semibold wrap-anywhere">
                    <Link
                      className="group-hover/profile:text-[#105f57] after:absolute after:inset-0 after:rounded-md focus-visible:after:outline-2 focus-visible:after:outline-ring"
                      href={`/rmp/${profile.id}`}
                    >
                      {profile.name}
                    </Link>
                    {profile.username && (
                      <span className="text-meta font-normal text-muted-foreground">
                        ({profile.username})
                      </span>
                    )}
                  </h2>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta wrap-anywhere text-muted-foreground">
                    <span>
                      {profile.department ||
                        text(locale, "Department unspecified", "未注明院系")}
                    </span>
                    <CampusLabel value={profile.campuses} locale={locale} />
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <RmpIdentityBadge profile={profile} locale={locale} />
                    {!profile.active && (
                      <span className="text-meta text-warning">
                        {text(locale, "Archived", "已归档")}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="col-span-full min-w-0 @min-[660px]/roster:col-span-1">
                <FacultyScores locale={locale} profile={profile} />
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-meta text-muted-foreground tabular-nums @min-[960px]/roster:grid">
                <span className="inline-flex items-center gap-1.5 text-foreground">
                  <Iconify iconify="lucide:message-square" size={14} />
                  {profile.storedReviewCount.toLocaleString()}{" "}
                  {text(
                    locale,
                    profile.storedReviewCount === 1 ? "review" : "reviews",
                    "条评价",
                  )}
                </span>
                <span className="wrap-anywhere">RMP #{profile.id}</span>
              </div>
              <div className="relative z-[1] flex items-center gap-1 justify-self-end [&>button:last-child]:border-0 [&>button:last-child]:bg-transparent [&>button:last-child]:hover:bg-accent">
                <CompareButton
                  profile={profile}
                  comparison={comparison}
                  locale={locale}
                />
                <RmpSaveButton profile={profile} compact />
              </div>
            </article>
          ))}
        </div>
        {data && (offset > 0 || data.nextOffset !== null) ? (
          <nav
            className="mt-6 flex items-center justify-between gap-3 text-meta text-muted-foreground tabular-nums"
            aria-label={text(locale, "Profile pages", "档案分页")}
          >
            {offset > 0 ? (
              <Button variant="outline" asChild>
                <Link
                  href={pageLink(Math.max(0, offset - RMP_LIBRARY_PAGE_SIZE))}
                >
                  {text(locale, "Previous", "上一页")}
                </Link>
              </Button>
            ) : (
              <span />
            )}
            <span>
              {Math.floor(offset / RMP_LIBRARY_PAGE_SIZE) + 1} /{" "}
              {Math.max(1, Math.ceil(data.total / RMP_LIBRARY_PAGE_SIZE))}
            </span>
            {data.nextOffset !== null ? (
              <Button variant="outline" asChild>
                <Link href={pageLink(data.nextOffset)}>
                  {text(locale, "Next", "下一页")}
                </Link>
              </Button>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </AppShell>
      <AppFooter />
    </>
  );
}
