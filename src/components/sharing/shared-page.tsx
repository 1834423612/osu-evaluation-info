"use client";
import { useActionNotice } from "@/hooks/use-action-notice";
import { DraftForm } from "@/components/forms/draft-guard";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { OtpInput } from "@/components/account/otp-input";
import { Iconify } from "@/components/ui/icons";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { EmptyResult } from "@/components/brand/empty-result";
import { MeetingStrip } from "@/components/catalog/meeting-strip";
import { Button } from "@/components/ui/button";
import { CollectionImport } from "./collection-import";
import { usePreferences } from "@/hooks/use-preferences";
import { text } from "@/lib/i18n";
import {
  snapshotSchema,
  itemHref,
  courseForItem,
  type SavedSnapshot,
  type ExchangeItem,
} from "@/lib/saved/exchange";
import {
  linkCapability,
  shareLink,
  copyLink,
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
  const [snapshot, setSnapshot] = useState<SavedSnapshot | null>(null),
    [expiry, setExpiry] = useState<string | null>(""),
    [loading, setLoading] = useState(!!id),
    [error, setError] = useState(false),
    [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useActionNotice(),
    [focused, setFocused] = useState<ExchangeItem | null>(null),
    [capability, setCapability] = useState<string | undefined>();
  const opened = useRef<Promise<unknown> | null>(null);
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
        setSnapshot(snapshotSchema.parse(body.snapshot));
        setExpiry(body.expiresAt);
        setIsPublic(body.visibility === "public");
        opened.current = ensureActorSession()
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
    if (!href) return;
    if (href.startsWith("/rmp/")) {
      router.push(href as Route);
      return;
    }
    const params = new URL(href, location.origin).searchParams;
    params.delete("q");
    setFocused(item);
    history.pushState(
      { courseDetail: courseForItem(item)?.id, courseDetailDepth: 1 },
      "",
      location.pathname + "?" + params,
    );
  }
  const course = focused ? courseForItem(focused) : null;
  return (
    <>
      <AppHeader active="saved" />
      <main
        id="main-content"
        tabIndex={-1}
        className="m-[0_auto] w-full max-w-350 p-[32px_28px_64px] text-foreground max-[800px]:p-[24px_14px_48px]"
        data-telemetry-private
      >
        <nav
          className="course-credits preview-summary-label helper-text mb-[23px] flex items-center gap-2 text-meta text-muted-foreground [&_a]:[color:inherit] [&_a]:no-underline"
          aria-label={text(locale, "Breadcrumb", "当前位置")}
        >
          <a href="/saved">{text(locale, "Saved items", "我的收藏")}</a>
          <Iconify iconify="lucide:chevron-right" size={12} />
          <span>{text(locale, "Shared collection", "分享清单")}</span>
        </nav>
        <div
          className={
            snapshot
              ? "mb-7 flex items-center justify-between gap-6 max-[800px]:mb-5.5 max-[800px]:flex-wrap max-[800px]:items-start max-[800px]:gap-3 [&_:is(button,_a):focus-visible]:[outline:2px_solid_var(--primary)] [&_:is(button,_a):focus-visible]:outline-offset-[2px] [&_h1]:m-[5px_0_9px] [&_h1]:text-page-title [&_h1]:leading-[1.35] [&_h1]:font-semibold [&_h1]:tracking-[-0.025em] [&_h1]:wrap-anywhere max-[800px]:[&_h1]:text-page-title"
              : "page-header mb-7 flex flex-wrap items-start justify-between gap-5"
          }
        >
          {snapshot ? (
            <div className="flex min-w-0 items-center gap-4.5 max-[800px]:gap-3 [&_>_div]:min-w-0">
              <span className="grid h-15.5 w-15.5 shrink-0 [place-items:center] rounded-[16px] text-primary [background:color-mix(in_srgb,_var(--primary)_5%,_var(--surface))] [border:1px_solid_color-mix(in_srgb,_var(--primary)_17%,_var(--line))] max-[800px]:h-11.5 max-[800px]:w-11.5 max-[800px]:rounded-[12px]">
                <Iconify iconify="lucide:folder-open" size={28} />
              </span>
              <div>
                <h1>{snapshot.title}</h1>
                <div className="filter-match-count flex flex-wrap items-center gap-[7px_16px] text-meta text-muted-foreground [&_span]:inline-flex [&_span]:items-center [&_span]:gap-[5px]">
                  <span>
                    <Iconify iconify="lucide:library" size={12} />
                    {snapshot.items.length} {text(locale, "items", "项内容")} ·{" "}
                    {snapshot.collections?.length ?? 0}{" "}
                    {text(locale, "folders", "个分类")}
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
                </div>
              </div>
            </div>
          ) : (
            <div>
              <h1>{text(locale, "Shared collection", "分享的收藏")}</h1>
              <p>
                {id
                  ? text(locale, "Choose what to save", "选择需要转存的项目")
                  : text(locale, "Open a public share code", "打开公开分享码")}
              </p>
            </div>
          )}
          {id && snapshot && (capability || isPublic) ? (
            <Button
              variant="outline"
              onClick={() =>
                void copyLink(shareLink(location.origin, id, capability)).then(
                  (ok) =>
                    setNotice(
                      ok
                        ? text(locale, "Link copied", "链接已复制")
                        : text(
                            locale,
                            "Copy is unavailable in this browser.",
                            "当前浏览器无法复制。",
                          ),
                    ),
                )
              }
            >
              <Iconify iconify="lucide:copy" size={14} />
              {text(locale, "Copy link", "复制链接")}
            </Button>
          ) : null}
        </div>
        {notice ? (
          <p
            role="status"
            className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
          >
            {notice}
          </p>
        ) : null}
        {!id ? (
          <section className="ui-components-personal-exchange-codePanel m-[40px_auto_60px] w-[min(100%,_520px)] rounded-[22px] bg-card p-8.5 [box-shadow:0_10px_40px_#44232c06] [border:1px_solid_var(--line)] max-[600px]:m-[24px_auto] max-[600px]:p-[26px_22px] [&_>_p]:m-[0_0_26px] [&_>_p]:text-control [&_>_p]:leading-[1.8] [&_>_p]:text-muted-foreground [&_form]:grid [&_form]:gap-5 [&_form_>_button]:min-h-11 [&_form_>_button]:w-full [&_form_>_button]:rounded-[10px] [&_h2]:m-[0_0_10px] [&_h2]:text-section-title [&_h2]:font-semibold [&_h2]:tracking-[-0.025em]">
            <div className="mb-5.5 grid h-12.5 w-12.5 [place-items:center] rounded-[15px] bg-accent text-primary [border:1px_solid_var(--accent-border)]">
              <Iconify iconify="lucide:share2" size={24} />
            </div>
            <h2>
              {text(
                locale,
                "A good class is worth sharing",
                "好课程，一起收藏",
              )}
            </h2>
            <p>
              {text(
                locale,
                "Enter a share code to preview the collection before saving.",
                "输入分享码，先预览清单，再选择喜欢的内容。",
              )}
            </p>
            <DraftForm
              className="m-[14px_0] grid gap-3 [&_label]:grid [&_label]:gap-1.5 [&_label]:text-control"
              onSubmit={(e) => {
                e.preventDefault();
                void resolve();
              }}
            >
              <OtpInput
                value={code}
                onChange={setCode}
                label={text(locale, "Share code", "分享码")}
                disabled={busy}
              />
              <Button disabled={busy || code.length !== 6}>
                <Iconify iconify="lucide:share2" size={14} />
                {text(locale, "Open collection", "打开清单")}
              </Button>
            </DraftForm>
          </section>
        ) : loading ? (
          <p>{text(locale, "Loading shared items…", "正在读取分享…")}</p>
        ) : error ? (
          <EmptyResult>
            {text(
              locale,
              "This share expired, was revoked, or needs its original link.",
              "分享已过期、已撤销，或需要使用原始完整链接。",
            )}
          </EmptyResult>
        ) : snapshot ? (
          <>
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
              onImported={(keys) => {
                if (!keys.length) return;
                void (async () => {
                  await opened.current;
                  await fetch("/api/shares/" + id + "/events", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      action: "import",
                      keys,
                      capability,
                    }),
                  });
                })().catch(() => {});
              }}
            />
          </>
        ) : null}
        {course ? (
          <div className="hidden">
            <SharedCourseCard
              key={course.id}
              course={course}
              locale={locale}
              saved={preferences.saved.some((x) => x.id === course.id)}
              onSave={preferences.toggleSaved}
              enrollmentWatch={preferences.enrollmentWatch}
              enrollmentWatchInterval={preferences.enrollmentWatchInterval}
              onEnrollmentWatchChange={preferences.setEnrollmentWatch}
              onEnrollmentWatchIntervalChange={
                preferences.setEnrollmentWatchInterval
              }
            />
          </div>
        ) : null}
      </main>
      <AppFooter />
    </>
  );
}
