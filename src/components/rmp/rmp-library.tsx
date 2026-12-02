"use client";
import { renderCampusIcon, CampusLabel } from "@/components/ui/campus-label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Button } from "@/components/ui/button";
import { FilterBar } from "@/components/ui/workspace-panel";
import { AppShell } from "@/components/layout/app-shell";

import { SearchField } from "@/components/ui/search-field";
import { AdminShortcut } from "@/components/admin/admin-menu";
import { PageHeader } from "@/components/ui/page-header";
import { ChoiceSelect } from "@/components/ui/choice-select";
import Link from "next/link";
import { RmpSaveButton } from "./rmp-save-button";
import { useSyncExternalStore } from "react";
import { browserStorage } from "@/lib/preferences/browser-storage";
import { useRouter } from "next/navigation";
import { Iconify } from "@/components/ui/icons";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { EmptyResult } from "@/components/brand/empty-result";
import { usePreferences } from "@/hooks/use-preferences";
import { useRmpResource } from "@/hooks/use-rmp-resource";
import { campusOptions, text } from "@/lib/i18n";
import type { RmpLibraryResult } from "@/lib/rmp/library-types";
import {
  RmpIdentityBadge,
  rating,
  percentage,
  profileInitials,
  ratingTone,
} from "./library-shared";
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
  function pageLink(next: number) {
    const p = new URLSearchParams(params);
    p.set("offset", String(next));
    return `/rmp?${p}` as const;
  }
  return (
    <>
      <AppHeader active="rmp" />
      <AppShell className="saved-shell explorer-shell">
        <PageHeader
          title={text(locale, "RMP faculty library", "RMP 教师库")}
          description={text(
            locale,
            "Find a teacher and read reviews by course.",
            "查找教师，按课程查看学生评价。",
          )}
          actions={
            <AdminShortcut
              locale={locale}
              href="/admin/rmp"
              label={text(locale, "Manage bindings", "管理绑定")}
            />
          }
        />
        <FilterBar
          className="grid-cols-2 lg:grid-cols-[minmax(14rem,28rem)_auto_auto_auto] lg:justify-start"
          key={`${query}:${campus}:${identity}`}
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const p = new URLSearchParams();
            for (const [key, value] of form) p.set(key, String(value));
            router.push(`/rmp?${p}`);
          }}
        >
          <label className="max-lg:col-span-2 [&_>_div]:flex [&_>_div]:items-center [&_>_div]:gap-2 [&_>_div]:rounded-[6px] [&_>_div]:pl-2.5 [&_>_div]:[border:1px_solid_var(--line)] [&_input]:pl-0 [&_input]:[border:0]">
            <span>
              {text(
                locale,
                "Name, department or RMP course code",
                "姓名、院系或 RMP 课程代码",
              )}
            </span>
            <div>
              <Iconify iconify="lucide:search" size={16} />
              <SearchField
                name="q"
                defaultValue={query}
                maxLength={100}
                placeholder={text(
                  locale,
                  "Search teachers or courses",
                  "搜索教师或课程",
                )}
              />
            </div>
          </label>
          <label>
            <span>{text(locale, "Campus", "校区")}</span>
            <ChoiceSelect
              optionIcon={renderCampusIcon}
              name="campus"
              defaultValue={campus}
            >
              {[
                ["ALL", text(locale, "All campuses", "所有校区")],
                ...campusOptions.map((c) => [c.value.toUpperCase(), c[locale]]),
              ].map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </ChoiceSelect>
          </label>
          <label>
            <span>{text(locale, "Official identity", "官方身份")}</span>
            <ChoiceSelect name="identity" defaultValue={identity}>
              <option value="all">
                {text(locale, "All profiles", "全部档案")}
              </option>
              <option value="verified">
                {text(locale, "Verified", "已确认")}
              </option>
              <option value="unverified">
                {text(locale, "Unconfirmed", "待确认")}
              </option>
            </ChoiceSelect>
          </label>
          <Button type="submit">{text(locale, "Search", "搜索")}</Button>
        </FilterBar>
        <div className="my-5 flex flex-wrap items-center justify-between gap-3 text-control text-muted-foreground">
          <span>
            {data
              ? text(
                  locale,
                  `${data.total.toLocaleString()} ${data.total === 1 ? "profile" : "profiles"}`,
                  `${data.total.toLocaleString()} 份档案`,
                )
              : "RMP"}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <ToggleGroup
              type="single"
              value={view}
              onValueChange={(value) => {
                if (value === "grid" || value === "list") saveView(value);
              }}
              aria-label={text(locale, "Display", "显示方式")}
            >
              <ToggleGroupItem
                value="grid"
                aria-label={text(locale, "Grid view", "网格视图")}
              >
                <Iconify iconify="lucide:layout-grid" size={14} />
                <span>{text(locale, "Grid", "网格")}</span>
              </ToggleGroupItem>
              <ToggleGroupItem
                value="list"
                aria-label={text(locale, "List view", "列表视图")}
              >
                <Iconify iconify="lucide:list" size={14} />
                <span>{text(locale, "List", "列表")}</span>
              </ToggleGroupItem>
            </ToggleGroup>
            <Button
              variant="outline"
              type="button"
              onClick={retry}
              aria-label={text(
                locale,
                "Reload saved data",
                "重新读取已保存数据",
              )}
            >
              <Iconify iconify="lucide:refresh-cw" size={13} />
              {text(locale, "Reload", "重新读取")}
            </Button>
          </div>
        </div>
        {loading ? (
          <p role="status">
            {text(locale, "Loading profiles…", "正在读取档案…")}
          </p>
        ) : error ? (
          <p role="alert">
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
              ? "@container/roster grid grid-cols-1 overflow-hidden rounded-lg border border-border bg-card"
              : "grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] items-start gap-3"
          }
          data-rmp-library-view={view}
          data-view={view}
        >
          {view === "list" && Boolean(data?.profiles.length) && (
            <div
              aria-hidden="true"
              className="hidden grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_7.5rem] gap-3 border-b border-border bg-muted/55 px-4 py-2 text-meta font-medium text-muted-foreground @min-[720px]/roster:grid"
            >
              <span>{text(locale, "Instructor", "教师")}</span>
              <span>{text(locale, "RMP ratings", "RMP 评分")}</span>
              <span>{text(locale, "Reviews", "评价")}</span>
            </div>
          )}
          {data?.profiles.map((profile) => (
            <article
              className={
                view === "list"
                  ? "relative grid min-w-0 items-center gap-3 border-b border-border px-4 py-3 last:border-b-0 hover:bg-muted/35 @min-[720px]/roster:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_7.5rem]"
                  : "relative grid min-w-0 gap-3 rounded-lg border border-border bg-card p-4 hover:border-primary/35"
              }
              key={profile.id}
              data-rmp-profile={profile.id}
            >
              <div className="flex min-w-0 items-start gap-2.5">
                <span
                  className="grid h-7.5 w-7.5 [flex:0_0_auto] [place-items:center] rounded-full bg-accent text-meta font-semibold text-accent-foreground [border:1px_solid_var(--accent-border)] [&[data-palette='1']]:[border-color:#cadcd8] [&[data-palette='1']]:[color:#38695a] [&[data-palette='1']]:[background:#eef6f4] [&[data-palette='2']]:[border-color:#d9d8e9] [&[data-palette='2']]:[color:#686081] [&[data-palette='2']]:[background:#f2f1f8]"
                  data-palette={Number(profile.id) % 3}
                  aria-hidden="true"
                >
                  {profileInitials(profile.name)}
                </span>
                <div className="min-w-0 [flex:1] [&_h2]:m-0 [&_h2]:text-card-title [&_h2]:leading-[1.4] [&_h2]:font-semibold [&_h2]:wrap-anywhere [&_h2]:text-foreground">
                  <h2>
                    <Link
                      className="[&::after]:absolute [&::after]:[inset:0] [&::after]:rounded-[11px] [&::after]:[content:''] [&:focus-visible::after]:[outline:2px_solid_var(--ring)] [&:focus-visible::after]:outline-offset-[3px]"
                      href={`/rmp/${profile.id}`}
                    >
                      {profile.name}
                    </Link>
                  </h2>
                  <p
                    className="filter-match-count m-[2px_0_5px] [display:-webkit-box] overflow-hidden text-meta leading-[1.5] wrap-anywhere text-muted-foreground [-webkit-box-orient:vertical] [-webkit-line-clamp:2]"
                    title={profile.department || undefined}
                  >
                    {profile.department ||
                      text(locale, "Department unspecified", "未注明院系")}
                  </p>
                  <div className="flex flex-wrap items-center gap-[5px_7px]">
                    <RmpIdentityBadge profile={profile} locale={locale} />
                    <span className="filter-match-count rounded-[4px] p-[3px_5px] text-meta text-muted-foreground [border:1px_solid_var(--line)]">
                      <CampusLabel value={profile.campuses} locale={locale} />
                    </span>
                    {!profile.active ? (
                      <span className="filter-match-count ml-1.5 text-meta text-muted-foreground">
                        {text(locale, "Archived", "已归档")}
                      </span>
                    ) : null}
                  </div>
                </div>
                <span className="relative z-[1] shrink-0">
                  <RmpSaveButton profile={profile} compact />
                </span>
              </div>
              <dl
                className={
                  "grid grid-cols-3 gap-2 " +
                  (view === "list"
                    ? "m-0 border-0 p-0"
                    : "mt-3 border-t border-border pt-3") +
                  " [&_>_div]:flex [&_>_div]:flex-col [&_>_div]:items-start [&_>_div]:gap-[3px_5px] [&_[data-tone='caution']_dd]:text-accent-foreground [&_[data-tone='positive']_dd]:[color:#327454] [&_dd]:m-0 [&_dd]:text-card-title [&_dd]:font-semibold [&_dd]:text-foreground [&_dd]:tabular-nums [&_dt]:text-meta [&_dt]:leading-[1.5] [&_dt]:text-muted-foreground [&_small]:ml-0.5 [&_small]:text-meta [&_small]:font-normal [&_small]:text-muted-foreground"
                }
              >
                <div data-tone={ratingTone(profile.quality)}>
                  <dt title={text(locale, "RMP quality", "RMP 评分")}>
                    <span className="">
                      {text(locale, "RMP quality", "RMP 评分")}
                    </span>
                    <span className="hidden">
                      {text(locale, "Rating", "评分")}
                    </span>
                  </dt>
                  <dd>
                    {rating(profile.quality)}
                    <small>/5</small>
                  </dd>
                </div>
                <div data-tone={ratingTone(profile.difficulty, true)}>
                  <dt title={text(locale, "Difficulty", "难度")}>
                    <span className="">
                      {text(locale, "Difficulty", "难度")}
                    </span>
                    <span className="hidden">
                      {text(locale, "Diff.", "难度")}
                    </span>
                  </dt>
                  <dd>
                    {rating(profile.difficulty)}
                    <small>/5</small>
                  </dd>
                </div>
                <div>
                  <dt title={text(locale, "Would take again", "愿意再选")}>
                    <span className="">
                      {text(locale, "Would take again", "愿意再选")}
                    </span>
                    <span className="hidden">
                      {text(locale, "Again", "再选")}
                    </span>
                  </dt>
                  <dd>{percentage(profile.wouldTakeAgain)}</dd>
                </div>
              </dl>
              <div className="filter-match-count flex flex-wrap items-center justify-between gap-1.5 text-meta text-muted-foreground [&_>_span:first-child]:inline-flex [&_>_span:first-child]:items-center [&_>_span:first-child]:gap-[5px]">
                <span>
                  <Iconify iconify="lucide:message-square" size={12} />
                  {profile.storedReviewCount.toLocaleString()}{" "}
                  {text(
                    locale,
                    profile.storedReviewCount === 1 ? "review" : "reviews",
                    "条评价",
                  )}
                </span>
                <span>RMP #{profile.id}</span>
              </div>
            </article>
          ))}
        </div>
        {data && (offset > 0 || data.nextOffset !== null) ? (
          <nav
            className="course-credits preview-summary-label helper-text m-[24px_0_0] flex items-center justify-between gap-3 text-meta text-muted-foreground [&_a]:rounded-[6px] [&_a]:bg-card [&_a]:p-[8px_14px] [&_a]:text-foreground [&_a]:[border:1px_solid_var(--line)]"
            aria-label={text(locale, "Profile pages", "档案分页")}
          >
            {offset > 0 ? (
              <Link href={pageLink(Math.max(0, offset - 24))}>
                {text(locale, "Previous", "上一页")}
              </Link>
            ) : (
              <span />
            )}
            <span>
              {Math.floor(offset / 24) + 1} /{" "}
              {Math.max(1, Math.ceil(data.total / 24))}
            </span>
            {data.nextOffset !== null ? (
              <Link href={pageLink(data.nextOffset)}>
                {text(locale, "Next", "下一页")}
              </Link>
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
