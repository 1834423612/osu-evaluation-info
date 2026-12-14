"use client";
import { PublicationNotice } from "@/components/user-data/publication-notice";
import { publicationFetch } from "../../lib/user-data/publication-fetch.ts";
import { flushSync } from "react-dom";
import {
  ShareLinkField,
  copyShareField,
  confirmShareAction,
} from "@/components/sharing/share-link-field";
import { CodeEntry } from "./code-entry";
import { ExchangeArt } from "./exchange-art";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { StateNotice } from "@/components/ui/workspace-panel";
import { AppShell } from "@/components/layout/app-shell";

import { useActionNotice } from "@/hooks/use-action-notice";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import type { Route } from "next";
import { Iconify } from "@/components/ui/icons";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { EmptyResult } from "@/components/brand/empty-result";
import { MeetingStrip } from "@/components/catalog/meeting-strip";
import { Button } from "@/components/ui/button";
import { CollectionImport } from "./collection-import";
import { usePreferences } from "@/hooks/use-preferences";
import { countLabel, text } from "@/lib/i18n";
import {
  snapshotSchema,
  itemHref,
  itemKey,
  courseForItem,
  type SavedSnapshot,
  type ExchangeItem,
} from "@/lib/saved/exchange";
import {
  linkCapability,
  shareLink,
  sharingDate,
  ensureActorSession,
} from "@/lib/saved/share-links";
const SharedCourseCard = dynamic(
  () => import("@/components/catalog/course-card").then((m) => m.CourseCard),
  { ssr: false },
);
export function SharedPage({ id }: { id?: string }) {
  const router = useRouter();
  const preferences = usePreferences(),
    { locale } = preferences;
  const [isPublic, setIsPublic] = useState(false);
  const [intentProof, setIntentProof] = useState<string>();
  const [snapshot, setSnapshot] = useState<SavedSnapshot | null>(null),
    [expiry, setExpiry] = useState<string | null>(""),
    [loading, setLoading] = useState(!!id),
    [error, setError] = useState(false),
    [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useActionNotice(),
    [capability, setCapability] = useState<string | undefined>();
  const field = useRef<HTMLInputElement>(null);
  const [revealed, setRevealed] = useState<string>();
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController(),
      cap = linkCapability("share", id);
    fetch("/api/shares/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, capability: cap }),
      signal: controller.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const body = await r.json();
        if (controller.signal.aborted) return;
        setCapability(cap);
        setIntentProof(body.intentProof);
        setSnapshot(snapshotSchema.parse(body.snapshot));
        setExpiry(body.expiresAt);
        setIsPublic(body.visibility === "public");
        void ensureActorSession()
          .then(() =>
            fetch("/api/shares/" + id + "/events", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "open", capability: cap }),
              keepalive: true,
            }),
          )
          .catch(() => {});
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id]);
  async function resolve() {
    setBusy(true);
    setNotice("");
    try {
      const r = await fetch("/api/shares/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (!r.ok) throw Error();
      const body = await r.json();
      router.push(("/share/" + encodeURIComponent(body.id)) as Route);
    } catch {
      setNotice(
        text(locale, "Code expired or unavailable.", "分享码已过期或不可用。"),
      );
    } finally {
      setBusy(false);
    }
  }
  function openItem(item: ExchangeItem) {
    const href = itemHref(item);
    if (!href || !snapshot) return;
    if (href.startsWith("/rmp/")) {
      router.push(href as Route);
      return;
    }
    const params = new URL(href, location.origin).searchParams;
    params.delete("q");
    // Positions are stable within the immutable collection and reveal no item identifiers.
    params.set("sharedItem", String(snapshot.items.indexOf(item)));
    history.pushState(
      { courseDetail: courseForItem(item)?.id, courseDetailDepth: 1 },
      "",
      location.pathname + "?" + params,
    );
  }
  return (
    <>
      <AppHeader active="saved" />
      <AppShell width={snapshot ? "workspace" : "form"} data-telemetry-private>
        <nav
          className="mb-4 flex items-center gap-2 text-meta text-muted-foreground [&_a:hover]:underline"
          aria-label={text(locale, "Breadcrumb", "当前位置")}
        >
          <Link href="/saved">{text(locale, "Saved items", "我的收藏")}</Link>
          <Iconify iconify="lucide:chevron-right" size={12} />
          <span>{text(locale, "Shared collection", "分享清单")}</span>
        </nav>
        <PageHeader
          className="border-b border-border pb-5 [&_h1]:wrap-anywhere"
          title={
            <span className="flex min-w-0 items-center gap-3">
              {id && <ExchangeArt className="w-20 shrink-0 sm:w-28" />}
              <span className="min-w-0 wrap-anywhere">
                {snapshot?.title ??
                  (id
                    ? text(locale, "Shared collection", "分享的收藏")
                    : text(locale, "Open a shared collection", "打开分享收藏"))}
              </span>
            </span>
          }
          description={
            snapshot ? (
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 [&>span]:inline-flex [&>span]:items-center [&>span]:gap-1">
                <span>
                  <Iconify iconify="lucide:library" size={12} />
                  {countLabel(
                    locale,
                    snapshot.items.length,
                    "item",
                    "items",
                    "项内容",
                  )}{" "}
                  ·{" "}
                  {countLabel(
                    locale,
                    snapshot.collections?.length ?? 0,
                    "folder",
                    "folders",
                    "个分类",
                  )}
                </span>
                {snapshot.author?.nickname ? (
                  <span>
                    <Iconify iconify="lucide:user-round" size={12} />
                    {snapshot.author.nickname}
                  </span>
                ) : null}
                <span>
                  <Iconify iconify="lucide:clock3" size={12} />
                  {text(locale, "Expires ", "有效期至 ")}
                  {sharingDate(expiry, locale)}
                </span>
              </span>
            ) : id ? undefined : (
              text(
                locale,
                "Preview the courses, then choose what to save.",
                "预览课程后，可自行选择要转存的内容。",
              )
            )
          }
          actions={
            id && snapshot && (capability || isPublic) ? (
              <div className="flex max-w-full min-w-0 items-center gap-2">
                {revealed === id && (
                  <ShareLinkField
                    ref={field}
                    value={shareLink(location.origin, id, capability)}
                    label={text(locale, "Share link", "分享链接")}
                  />
                )}
                <Button
                  variant="outline"
                  onClick={(e) =>
                    void copyShareField(
                      {
                        trigger: e.currentTarget,
                        reveal: () => {
                          flushSync(() => setRevealed(id));
                          return field.current;
                        },
                      },
                      locale,
                      { resource: "share", id, intentProof },
                    )
                  }
                >
                  <Iconify iconify="lucide:copy" size={14} />
                  {text(locale, "Copy link", "复制链接")}
                </Button>
              </div>
            ) : undefined
          }
        />
        {id && snapshot && <PublicationNotice locale={locale} />}
        {notice ? <StateNotice>{notice}</StateNotice> : null}
        {!id ? (
          <div className="grid items-center gap-5 py-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] sm:gap-10 sm:py-6">
            <ExchangeArt className="w-36 justify-self-center sm:w-full sm:max-w-[350px]" />
            <CodeEntry
              locale={locale}
              code={code}
              busy={busy}
              onCode={setCode}
              onSubmit={() => void resolve()}
            />
          </div>
        ) : loading ? (
          <p>{text(locale, "Loading shared items…", "正在读取分享…")}</p>
        ) : error ? (
          <EmptyResult>
            {text(
              locale,
              "This share expired, was revoked, or needs its original link.",
              "分享已过期、已撤销，或需要使用原始完整链接。",
            )}
            <Button variant="link" asChild>
              <Link href="/share">
                {text(
                  locale,
                  "Enter a different share code",
                  "输入另一组分享码",
                )}
              </Link>
            </Button>
          </EmptyResult>
        ) : snapshot ? (
          <>
            <SharedDetail items={snapshot.items} preferences={preferences} />
            <CollectionImport
              key={id}
              snapshot={snapshot}
              locale={locale}
              renderItem={(item) =>
                item.kind === "course" ? (
                  item.payload.description ? (
                    <p className="[display:-webkit-box] overflow-hidden wrap-anywhere [-webkit-box-orient:vertical] [-webkit-line-clamp:2]">
                      {item.payload.description}
                    </p>
                  ) : null
                ) : item.kind === "section" ? (
                  <div>
                    <p>{item.payload.section.session}</p>
                    {item.payload.section.meetings.map((meeting, index) => (
                      <MeetingStrip
                        key={index}
                        meeting={meeting}
                        instructionMode={item.payload.section.instructionMode}
                        locale={locale}
                      />
                    ))}
                    <p>
                      {item.payload.section.instructors
                        .map((teacher) => teacher.name)
                        .join(" · ")}
                    </p>
                  </div>
                ) : null
              }
              onOpen={openItem}
              beforeImport={async () => {
                // Establish the guest cookie before the permission/intent write.
                await ensureActorSession();
                return confirmShareAction(locale, {
                  resource: "share",
                  id,
                  channel: "import-request",
                  intentProof,
                });
              }}
              onImported={async (keys) => {
                if (!keys.length) return;
                const response = await publicationFetch(
                  "/api/shares/" + id + "/events",
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      action: "import",
                      keys,
                      capability,
                    }),
                    signal: AbortSignal.timeout(7000),
                  },
                );
                if (!response.ok) throw Error("import_receipt");
              }}
            />
          </>
        ) : null}
      </AppShell>
      <AppFooter />
    </>
  );
}

function SharedDetail({
  items,
  preferences,
}: {
  items: ExchangeItem[];
  preferences: ReturnType<typeof usePreferences>;
}) {
  const params = useSearchParams();
  const courseId = params.get("course");
  if (!courseId) return null;

  function matches(item: ExchangeItem) {
    const href = itemHref(item);
    if (!href?.startsWith("/?")) return false;
    const target = new URLSearchParams(href.slice(2));
    return (
      target.get("course") === courseId &&
      target.get("focusSection") === params.get("focusSection") &&
      ["term", "campus"].every(
        (key) => !params.has(key) || params.get(key) === target.get(key),
      )
    );
  }
  let selected: ExchangeItem | undefined;
  const index = params.get("sharedItem");
  if (index !== null) {
    // An immutable share can contain several kinds of saved item for one course.
    const item = /^(0|[1-9]\d*)$/.test(index)
      ? items[Number(index)]
      : undefined;
    if (item && matches(item)) selected = item;
  } else {
    // Earlier links identify courses and sections without a snapshot position.
    const candidates = items.filter(matches);
    selected =
      candidates.length === 1
        ? candidates[0]
        : candidates.find((item) => item.kind === "course");
  }
  if (!selected) return null;
  const course = courseForItem(selected);
  if (!course) return null;
  const { locale } = preferences;
  return (
    <div className="hidden">
      <SharedCourseCard
        key={itemKey(selected)}
        course={course}
        locale={locale}
        saved={preferences.saved.some((x) => x.id === course.id)}
        onSave={preferences.toggleSaved}
        enrollmentWatch={preferences.enrollmentWatch}
        enrollmentWatchInterval={preferences.enrollmentWatchInterval}
        onEnrollmentWatchChange={preferences.setEnrollmentWatch}
        onEnrollmentWatchIntervalChange={preferences.setEnrollmentWatchInterval}
      />
    </div>
  );
}
