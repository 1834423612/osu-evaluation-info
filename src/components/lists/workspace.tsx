"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { AppShell } from "@/components/layout/app-shell";
import { LibraryPrint } from "./notebooks";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { SearchField } from "@/components/ui/search-field";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { StateNotice } from "@/components/ui/workspace-panel";
import { usePreferences } from "@/hooks/use-preferences";
import { authClient } from "@/lib/auth/client";
import { text, type Locale } from "@/lib/i18n";
import type { ListSummary } from "@/lib/lists/model";
import { ListEditor } from "./editor";
import { ListLink, listHref, Problem } from "./shared";
import { useListRead } from "./client";
import { ListView } from "./detail";

function Library({
  create,
  verified,
  locale,
}: {
  create: boolean;
  verified: boolean;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const router = useRouter();
  const [gallery, setGallery] = useState(true);
  const [scope, setScope] = useState("public");
  const [query, setQuery] = useState("");
  const [keyword, setKeyword] = useState("");
  const [offset, setOffset] = useState(0);
  const needsAccount = !verified && (create || scope !== "public");
  const { data, error, refresh } = useListRead<{
    lists: ListSummary[];
    more: boolean;
  }>(
    new URLSearchParams({
      scope,
      q: keyword,
      offset: String(offset),
    }).toString(),
    create || needsAccount,
  );
  if (create && !verified)
    return (
      <div className="mx-auto grid min-h-[50vh] max-w-4xl items-center gap-8 py-10 sm:grid-cols-2">
        <div className="relative h-48 overflow-hidden bg-[#282233] sm:h-80 [&>div]:right-[6%] [&>div]:w-[88%]">
          <LibraryPrint />
        </div>
        <div>
          <PageHeader
            title={t("New list", "新建课单")}
            description={t(
              "Sign in with a verified account to pick courses and save your first draft.",
              "登录已验证的账号，即可选择课程并保存第一份草稿。",
            )}
          />
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => router.push("/account")}>
              <Iconify iconify="lucide:user-round" />
              {t("My account", "我的账号")}
            </Button>
            <Button variant="link" onClick={() => router.replace("/lists")}>
              {t("All lists", "全部课单")}
            </Button>
          </div>
        </div>
      </div>
    );
  if (create && verified)
    return (
      <div className="mx-auto max-w-[1168px]">
        <ListEditor
          locale={locale}
          cancel={() => router.replace("/lists")}
          saved={(id) => router.replace(listHref(id))}
        />
      </div>
    );
  return (
    <>
      <div className="relative isolate -mx-4 overflow-hidden bg-[#282233] px-4 text-[#fffbef] sm:-mx-6 sm:px-6 xl:-mx-8 xl:px-8 2xl:-mx-10 2xl:px-10">
        <div className="mx-auto max-w-[1168px]">
          <div className="relative flex min-h-44 flex-col justify-center py-6 sm:min-h-56 sm:py-9 lg:min-h-60">
            <div className="absolute inset-0">
              <svg
                viewBox="0 0 620 240"
                fill="none"
                aria-hidden
                className="absolute right-0 bottom-0 h-full max-w-[56%] text-[#746886] max-sm:hidden"
              >
                <g stroke="currentColor" strokeWidth="1" opacity=".58">
                  <path d="M12 185Q121 198 172 103T348 140T598 59M45 208Q202 172 263 72T583 197" />
                  <path
                    strokeDasharray="3 6"
                    d="M29 208 186 53l316 143 85-156M102 35l66 164 326-110 94 90"
                  />
                  <path d="M82 127h18m-9-9v18m441-19h14m-7-7v14" />
                </g>
                <g fill="#cfbfd6" opacity=".7">
                  <circle cx="91" cy="127" r="3" />
                  <circle cx="539" cy="117" r="3" />
                  <circle cx="102" cy="35" r="2" />
                  <circle cx="587" cy="40" r="3" />
                </g>
              </svg>
              <LibraryPrint />
            </div>
            <PageHeader
              title={t("Course lists", "推荐课单")}
              className="relative mb-2 max-w-[62%] sm:mb-3 sm:max-w-[52%] [&_h1]:text-[1.875rem] [&_h1]:leading-[1.12] [&_h1]:font-bold [&_h1]:text-inherit sm:[&_h1]:text-[2.25rem] lg:[&_h1]:text-[2.75rem]"
            />
            <p className="relative mb-4 max-w-[50%] text-control text-balance text-[#e7deed] sm:mb-6 sm:max-w-[50%] sm:text-body">
              {locale === "zh" ? (
                <>
                  看看同学怎么选课，
                  <wbr />
                  分享你的选课心得。
                </>
              ) : (
                "Explore student picks or share your own."
              )}
            </p>
            <Button
              className="relative min-h-11 w-fit rounded-full bg-[#ffe9c9] px-5! font-semibold text-[#292131] hover:bg-white focus-visible:outline-[#ffdda8] motion-safe:active:scale-[.96] max-sm:px-4!"
              onClick={() => router.push("/lists?create=1")}
            >
              <Iconify iconify="lucide:plus" strokeWidth={2.4} />
              {t("New list", "新建课单")}
            </Button>
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-[1168px] pt-4 sm:pt-6">
        <div className="mb-6 flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-[#d7d1ca] md:flex-nowrap lg:gap-x-4">
          <ToggleGroup
            type="single"
            spacing={2}
            value={scope}
            className="-mb-px self-end max-md:order-last max-md:grid max-md:w-full max-md:grid-cols-3 md:gap-5"
            aria-label={t("Browse lists", "浏览课单")}
            onValueChange={(next) => {
              if (next) {
                setScope(next);
                setOffset(0);
              }
            }}
          >
            {[
              ["public", t("Discover", "发现")],
              ["mine", t("My lists", "我创建的")],
              ["following", t("Saved", "已收藏")],
            ].map(([value, label]) => (
              <ToggleGroupItem
                key={value}
                value={value}
                className="min-h-12 rounded-none border-b-[3px] border-transparent px-1.5 text-control whitespace-nowrap text-[#635e65] hover:bg-transparent hover:text-primary data-[state=on]:border-primary data-[state=on]:bg-transparent data-[state=on]:font-semibold data-[state=on]:text-primary max-sm:min-h-11 sm:text-body md:min-h-[53px] md:pb-1"
              >
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <form
            className="ml-auto flex min-w-0 flex-1 items-center rounded-full bg-[#ece9e6] focus-within:ring-2 focus-within:ring-primary md:mb-2 md:max-w-[22rem]"
            onSubmit={(event) => {
              event.preventDefault();
              setKeyword(query.trim());
              setOffset(0);
            }}
          >
            <SearchField
              className="min-h-11 min-w-0 flex-1 self-stretch rounded-l-full bg-transparent pl-4 text-base outline-none! placeholder:text-[#665f67] sm:text-control"
              value={query}
              onValueChange={(value) => {
                setQuery(value);
                if (!value) {
                  setKeyword("");
                  setOffset(0);
                }
              }}
              maxLength={120}
              aria-label={t("Search lists", "搜索课单")}
              placeholder={t(
                "Title, topic, major or author",
                "标题、标签、专业、学期或作者",
              )}
            />
            <Button
              type="submit"
              size="icon"
              variant="ghost"
              className="size-11 rounded-full"
              aria-label={t("Search", "搜索")}
            >
              <Iconify iconify="lucide:search" className="size-[19px]" />
            </Button>
          </form>
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full text-[#504953] hover:bg-[#ece9e6] md:mb-2"
            aria-label={
              gallery ? t("List view", "列表视图") : t("Cover view", "封面视图")
            }
            title={
              gallery ? t("List view", "列表视图") : t("Cover view", "封面视图")
            }
            onClick={() => setGallery(!gallery)}
          >
            <Iconify
              iconify={gallery ? "lucide:list" : "lucide:layout-grid"}
              className="size-5"
            />
          </Button>
        </div>
        {scope === "public" &&
          data &&
          (keyword || data.lists.some((row) => row.tags?.length)) && (
            <div
              className="-mt-3 mb-5 flex min-w-0 [scrollbar-width:thin] items-center gap-2 overflow-x-auto overscroll-x-contain py-0.5 text-meta"
              role="group"
              aria-label={t("Topics", "主题标签")}
            >
              {keyword ? (
                <>
                  <span className="shrink-0 text-muted-foreground">
                    {t("Showing", "正在查找")}
                  </span>
                  <button
                    type="button"
                    className="inline-flex min-h-9 max-w-full min-w-0 cursor-pointer items-center gap-2 rounded-md bg-[#3a2d44] px-3 text-white"
                    onClick={() => {
                      setKeyword("");
                      setQuery("");
                      setOffset(0);
                    }}
                    aria-label={t("Clear search", "清空搜索")}
                  >
                    <span className="truncate">{keyword}</span>
                    <Iconify
                      iconify="lucide:x"
                      size={14}
                      className="shrink-0"
                    />
                  </button>
                </>
              ) : (
                Array.from(new Set(data.lists.flatMap((row) => row.tags ?? [])))
                  .slice(0, 9)
                  .map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className="flex min-h-9 shrink-0 cursor-pointer items-center gap-1 rounded-md bg-[#f1eae2] px-3 font-medium text-[#574050] hover:bg-[#eadfd4] hover:text-primary"
                      onClick={() => {
                        setKeyword(tag);
                        setQuery(tag);
                        setOffset(0);
                      }}
                    >
                      <span className="font-bold text-[#a33e54]" aria-hidden>
                        #
                      </span>
                      {tag}
                    </button>
                  ))
              )}
            </div>
          )}
        {needsAccount ? (
          <Problem locale={locale} code="unauthorized" />
        ) : error ? (
          <Problem code={error} locale={locale} retry={refresh} />
        ) : !data ? (
          <div
            role="status"
            className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 sm:gap-x-6 md:grid-cols-4 lg:grid-cols-5 lg:gap-x-7"
          >
            <span className="sr-only">
              {t("Loading lists…", "正在读取课单…")}
            </span>
            {[0, 1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="aspect-square bg-[#eae5df] motion-safe:animate-pulse"
              />
            ))}
          </div>
        ) : data.lists.length ? (
          <ul
            className={
              gallery
                ? "grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-9 md:grid-cols-4 lg:grid-cols-5 lg:gap-x-7"
                : "divide-y divide-[#e1dcd6]"
            }
          >
            {data.lists.map((row) => (
              <li key={row.id} className={gallery ? "min-w-0" : "min-w-0 py-1"}>
                <ListLink row={row} locale={locale} gallery={gallery} />
              </li>
            ))}
          </ul>
        ) : (
          <div
            className="mx-auto flex max-w-lg flex-col items-center gap-2 py-12 text-center"
            role="status"
          >
            <Iconify
              iconify={
                keyword
                  ? "lucide:search-x"
                  : scope === "following"
                    ? "lucide:bookmark"
                    : "lucide:library-big"
              }
              className="mb-2 size-10 text-primary"
            />
            <h2 className="text-section-title font-semibold">
              {keyword
                ? t("No matches", "没有匹配的课单")
                : scope === "following"
                  ? t("No saved lists yet", "还没有收藏课单")
                  : scope === "mine"
                    ? t("Create your first list", "创建你的第一份课单")
                    : t("No public lists yet", "暂时还没有公开课单")}
            </h2>
            <p className="text-control text-muted-foreground">
              {keyword
                ? t(
                    "Try another course list title or major.",
                    "试试其他课单标题或专业。",
                  )
                : scope === "following"
                  ? t(
                      "Save a public list to follow its updates.",
                      "收藏公开课单后，就能在这里跟随更新。",
                    )
                  : t(
                      "Pick courses from your favorites and add a note for each.",
                      "从收藏中选几门课，写下每门课的建议。",
                    )}
            </p>
            <Button
              variant="link"
              onClick={() => {
                if (keyword) {
                  setQuery("");
                  setKeyword("");
                  setOffset(0);
                } else if (scope === "following") {
                  setScope("public");
                  setOffset(0);
                } else router.push("/lists?create=1");
              }}
            >
              {keyword
                ? t("Clear search", "清空搜索")
                : scope === "following"
                  ? t("Browse public lists", "浏览公开课单")
                  : t("Start a list", "开始创作")}
              <Iconify iconify="lucide:arrow-right" />
            </Button>
          </div>
        )}
        {(offset > 0 || data?.more) && (
          <div className="mt-7 flex items-center justify-center gap-3 border-t border-[#ded7ce] pt-5">
            <Button
              variant="outline"
              disabled={!offset}
              onClick={() => setOffset(offset - 24)}
            >
              {t("Previous", "上一页")}
            </Button>
            <span className="text-control tabular-nums">{offset / 24 + 1}</span>
            <Button
              variant="outline"
              disabled={!data?.more}
              onClick={() => setOffset(offset + 24)}
            >
              {t("Next", "下一页")}
            </Button>
          </div>
        )}
      </div>
    </>
  );
}

export function ListsWorkspace({
  id,
  create = false,
}: {
  id?: string;
  create?: boolean;
}) {
  const { locale } = usePreferences();
  const { data: session, isPending, refetch } = authClient.useSession();
  const verified = !!session?.user.emailVerified;
  const key = verified ? "account:" + session.user.id : "guest";
  // Refresh independently of list reads. The same verified account keeps its
  // draft, while a sign-out or user switch remounts the entire private tree.
  useEffect(() => {
    const check = () => {
      if (!document.hidden) void refetch();
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) check();
    };
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", restore);
    };
  }, [refetch]);
  return (
    <>
      <AppHeader active="lists" />
      <AppShell
        className="rr-block max-w-none bg-[#fffdf8] pt-0 sm:pt-0"
        data-telemetry-private
      >
        {isPending ? (
          <StateNotice>{text(locale, "Loading…", "正在读取…")}</StateNotice>
        ) : id ? (
          <ListView
            key={key + ":" + id}
            id={id}
            locale={locale}
            verified={verified}
          />
        ) : (
          <Library
            key={key + ":" + String(create)}
            create={create}
            locale={locale}
            verified={verified}
          />
        )}
      </AppShell>
      <AppFooter />
    </>
  );
}
