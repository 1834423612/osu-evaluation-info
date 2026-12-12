"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { AppShell } from "@/components/layout/app-shell";
import { EmptyResult } from "@/components/brand/empty-result";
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
      <>
        <PageHeader title={t("New list", "新建课单")} />
        <Problem code="unauthorized" locale={locale} />
        <Button variant="link" onClick={() => router.replace("/lists")}>
          {t("All lists", "全部课单")}
        </Button>
      </>
    );
  if (create && verified)
    return (
      <ListEditor
        locale={locale}
        cancel={() => router.replace("/lists")}
        saved={(id) => router.replace(listHref(id))}
      />
    );
  return (
    <>
      <PageHeader
        title={t("Course lists", "推荐课单")}
        actions={
          <Button onClick={() => router.push("/lists?create=1")}>
            <Iconify iconify="lucide:plus" />
            {t("New list", "新建课单")}
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <ToggleGroup
          type="single"
          layout="categories"
          value={scope}
          aria-label={t("Browse lists", "浏览课单")}
          onValueChange={(next) => {
            if (next) {
              setScope(next);
              setOffset(0);
              if (create) router.replace("/lists");
            }
          }}
        >
          <ToggleGroupItem value="public">
            {t("Discover", "发现")}
          </ToggleGroupItem>
          <ToggleGroupItem value="mine">
            {t("My lists", "我创建的")}
          </ToggleGroupItem>
          <ToggleGroupItem value="following">
            {t("Saved", "已收藏")}
          </ToggleGroupItem>
        </ToggleGroup>
        <form
          className="flex min-w-0 flex-1 basis-72 items-center gap-2 sm:max-w-md"
          onSubmit={(event) => {
            event.preventDefault();
            setKeyword(query.trim());
            setOffset(0);
          }}
        >
          <SearchField
            value={query}
            onValueChange={(value) => {
              setQuery(value);
              if (!value) {
                setKeyword("");
                setOffset(0);
              }
            }}
            appearance="field"
            maxLength={120}
            aria-label={t("Search lists", "搜索课单")}
            placeholder={t(
              "Title, major, term or creator",
              "标题、专业、学期或作者",
            )}
          />
          <Button type="submit" variant="outline">
            <Iconify iconify="lucide:search" />
            {t("Search", "搜索")}
          </Button>
        </form>
      </div>
      {needsAccount ? (
        <Problem locale={locale} code="unauthorized" />
      ) : error ? (
        <Problem code={error} locale={locale} retry={refresh} />
      ) : !data ? (
        <StateNotice>{t("Loading lists…", "正在读取课单…")}</StateNotice>
      ) : data.lists.length ? (
        <ul className="grid min-w-0 gap-x-5 gap-y-2 md:grid-cols-2 xl:grid-cols-3">
          {data.lists.map((row) => (
            <li key={row.id} className="min-w-0 border-b border-border py-2">
              <ListLink row={row} locale={locale} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyResult layout="stack">
          <div className="text-control">
            {keyword
              ? t(
                  "No matches. Try a different search.",
                  "没有匹配项，请更换搜索词。",
                )
              : scope === "following"
                ? t(
                    "Save a public list to follow its updates.",
                    "收藏公开课单后，就能在这里跟随更新。",
                  )
                : scope === "mine"
                  ? t(
                      "Create a list from your saved courses.",
                      "从收藏的课程创建第一份课单。",
                    )
                  : t(
                      "No public lists yet. Start one from your saved courses.",
                      "还没有公开课单。可以从收藏的课程创建课单。",
                    )}
          </div>
        </EmptyResult>
      )}
      {(offset > 0 || data?.more) && (
        <div className="mt-5 flex items-center justify-center gap-3">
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
        width={id || create ? "form" : "workspace"}
        className="rr-block"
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
