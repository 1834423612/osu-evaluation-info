"use client";
import { PublicationNotice } from "@/components/user-data/publication-notice";
import {
  publicationFetch,
  publicationScope,
} from "../../lib/user-data/publication-fetch.ts";
import { useEffect, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Button } from "@/components/ui/button";
import {
  planningScope,
  planningState,
  syncPlanning,
} from "@/lib/planning/client-sync";
import { domainConflictDifferences } from "@/lib/planning/sync-selection";
import { readSyncState } from "@/lib/sync/client";
import { syncFeatures } from "@/lib/sync/features";
import { flushSync } from "react-dom";
import {
  ShareLinkField,
  ShareNameField,
  copyShareField,
  confirmShareAction,
} from "@/components/sharing/share-link-field";
import { notify } from "@/lib/notify";
import { CalendarSubscription } from "./calendar-subscription";
import {
  DEFAULT_OFFICIAL_CALENDAR_PRESENTATION,
  type OfficialCalendarPresentation,
  type UserCalendar,
} from "@/lib/calendar/model";
import { selectionIncludesAcademic } from "@/lib/calendar/academic";
import { countLabel, type Locale } from "@/lib/i18n";
import type { CalendarShareStatus } from "@/lib/calendar/presentation";
const categories = ["class", "assignment", "exam", "holiday", "event"];
const labels = ["课程", "作业", "考试", "假日", "个人日程"];
type SavedLink = {
  id: string;
  token: string;
  intentProof: string;
  calendarIds: string[];
  expiresAt: string | null;
};
export function CalendarShare({
  calendars,
  selected,
  locale,
  presentation,
  persist,
  onClose,
  onSharesChange,
}: {
  calendars: UserCalendar[];
  selected: string;
  locale: Locale;
  presentation: OfficialCalendarPresentation;
  persist: () => Promise<boolean>;
  onClose: () => void;
  onSharesChange: (links: CalendarShareStatus[]) => void;
}) {
  const t = (en: string, zh: string) => (locale === "zh" ? zh : en);
  const viewField = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  const listRevision = useRef(0);
  const initialSettings = useRef({
    kinds: [...categories],
    nickname: "",
    expiry: "604800",
  });
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  const [ids, setIds] = useState<string[]>(
      calendars.some((calendar) => calendar.id === selected) ? [selected] : [],
    ),
    [kinds, setKinds] = useState([...categories]),
    [nickname, setNickname] = useState(""),
    [expiry, setExpiry] = useState("604800");
  const [clock, setClock] = useState(() => Date.now());
  const validLink = (link: SavedLink) =>
    !link.expiresAt || Date.parse(link.expiresAt) > clock;
  const [links, setLinks] = useState<SavedLink[]>([]),
    [current, setCurrent] = useState<SavedLink | null>(null),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [failed, setFailed] = useState(false),
    [revision, setRevision] = useState(0),
    [copiedUrl, setCopiedUrl] = useState(""),
    [dirty, setDirty] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    const request = ++listRevision.current;
    const currentRead = () =>
      !c.signal.aborted && request === listRevision.current;
    fetch("/api/calendar/links", { signal: c.signal, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        if (currentRead()) setLinks(d.links);
      })
      .catch(() => {
        if (currentRead()) setFailed(true);
      })
      .finally(() => {
        if (currentRead()) setLoading(false);
      });
    return () => c.abort();
  }, [revision]);
  useEffect(() => {
    if (!loading && !failed)
      onSharesChange(
        links.map(({ calendarIds, expiresAt }) => ({ calendarIds, expiresAt })),
      );
  }, [links, loading, failed, onSharesChange]);
  useEffect(() => {
    const upcoming = links
      .map((l) => Date.parse(l.expiresAt ?? ""))
      .filter((time) => time > clock);
    if (!upcoming.length) return;
    const wake = () => setClock(Date.now());
    const timer = setTimeout(
      wake,
      Math.min(
        2147483647,
        Math.max(20, Math.min(...upcoming) - Date.now() + 1),
      ),
    );
    document.addEventListener("visibilitychange", wake);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [links, clock]);
  const view = (link: SavedLink) =>
    `${location.origin}/calendar/shared?id=${link.id}#k=${link.token}`;
  async function copy(field: HTMLInputElement | null) {
    const value = field?.value;
    if (!current || !validLink(current)) return;
    const copied = await copyShareField(field, locale, {
      resource: "calendar",
      id: current.id,
      intentProof: current.intentProof,
    });
    if (value && field?.isConnected && field.value === value)
      setCopiedUrl(copied ? value : "");
  }
  async function showLink(link: SavedLink, issued = false) {
    const session = generation.current;
    if (
      !issued &&
      !(await confirmShareAction(locale, {
        resource: "calendar",
        id: link.id,
        channel: "copy-link",
        intentProof: link.intentProof,
      }))
    )
      return;
    if (
      session !== generation.current ||
      (link.expiresAt && Date.parse(link.expiresAt) <= Date.now())
    )
      return;
    flushSync(() => setCurrent(link));
    const copied = await copyShareField(viewField.current, locale, "issued");
    if (
      session === generation.current &&
      viewField.current?.value === view(link)
    )
      setCopiedUrl(copied ? view(link) : "");
  }
  async function publish() {
    if (busy || loading) return;
    const session = generation.current;
    setBusy(true);
    try {
      const account = planningScope();
      if (!account) throw Error("account");
      const state = await readSyncState(account);
      if (!state.enabled || !syncFeatures(state).calendars)
        throw Error("sync_paused");
      if (!(await persist())) throw Error("storage");
      await syncPlanning(account, "calendars");
      if (session !== generation.current) return;
      const latest = await readSyncState(account);
      if (!latest.enabled || !syncFeatures(latest).calendars)
        throw Error("sync_paused");
      if (session !== generation.current || planningScope() !== account) return;
      const current = planningState(account);
      if (
        current.conflict &&
        domainConflictDifferences(
          current.base,
          current.plan,
          current.conflict.remote,
          "calendars",
        ).length
      )
        throw Error("conflict");
      const publishedPresentation =
        current.cloud?.schedule.officialCalendarPresentation ??
        DEFAULT_OFFICIAL_CALENDAR_PRESENTATION;
      if (
        publishedPresentation.mode !== presentation.mode ||
        publishedPresentation.locale !== presentation.locale
      )
        throw Error("calendar_not_synced");
      const response = await publicationFetch("/api/calendar/links", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Waho-Publication-Scope": publicationScope(account),
        },
        body: JSON.stringify({
          calendarIds: ids,
          categories: kinds,
          nickname,
          expiresIn: Number(expiry),
        }),
      });
      const data = await response.json();
      if (session !== generation.current) return;
      if (!response.ok) throw Error(data.error);
      const link = { ...data, calendarIds: [...ids] };
      listRevision.current++;
      setLoading(false);
      setFailed(false);
      setLinks((rows) => [link, ...rows.filter((r) => r.id !== link.id)]);
      setDirty(false);
      initialSettings.current = { kinds: [...kinds], nickname, expiry };
      await showLink(link, true);
    } catch (error) {
      if (session !== generation.current) return;
      const code = error instanceof Error ? error.message : "";
      notify(
        code === "account_changed"
          ? t(
              "Your account changed. Reopen the calendar to share.",
              "当前账号已变更，请重新打开日历再分享。",
            )
          : code === "institution_required"
            ? t(
                "Verify your school email in Account before sharing.",
                "请先在账号页面验证学校邮箱，再创建分享。",
              )
            : code === "sync_paused"
              ? t(
                  "Open Calendar sync on this page and resume syncing before sharing.",
                  "请打开本页的日历同步，恢复同步后再分享。",
                )
              : code === "conflict"
                ? t(
                    "Open Calendar sync on this page to compare the conflicting changes before sharing.",
                    "请打开本页的日历同步，核对冲突改动后再分享。",
                  )
                : code === "calendar_not_synced"
                  ? t(
                      "Wait for calendar sync to finish, then create the link again.",
                      "请等待日历同步完成，再次创建链接。",
                    )
                  : t(
                      "Could not publish. Check sign-in and calendar sync, then retry.",
                      "发布未完成，请检查登录与日历同步后重试。",
                    ),
        "error",
      );
    } finally {
      if (session === generation.current) setBusy(false);
    }
  }
  async function revoke(link: SavedLink) {
    if (busy || loading) return;
    const session = generation.current;
    setBusy(true);
    try {
      const r = await publicationFetch("/api/calendar/links", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          "X-Waho-Publication-Scope": publicationScope(planningScope()),
        },
        body: JSON.stringify({ id: link.id }),
      });
      if (!r.ok) throw Error();
      if (session !== generation.current) return;
      listRevision.current++;
      setLoading(false);
      setFailed(false);
      setLinks((rows) => rows.filter((l) => l.id !== link.id));
      if (current?.id === link.id) setCurrent(null);
      notify(t("Share revoked", "分享已撤销"), "success");
    } catch {
      if (session !== generation.current) return;
      notify(t("Could not revoke. Try again.", "撤销失败，请重试。"), "error");
    } finally {
      if (session === generation.current) setBusy(false);
    }
  }
  return (
    <>
      <WorkspaceDialog
        open
        onOpenChange={(next) => {
          if (!next) {
            generation.current++;
            setBusy(false);
            if (dirty) {
              setKinds(initialSettings.current.kinds);
              setNickname(initialSettings.current.nickname);
              setExpiry(initialSettings.current.expiry);
              setDirty(false);
            }
          }
          if (!next) onClose();
        }}
        title={t("Share calendars", "分享日历")}
        description={t(
          "Choose calendars and the content recipients can see.",
          "选择要分享的日历与允许查看的内容。 ",
        )}
        closeLabel={t("Close", "关闭")}
        dirty={dirty}
        detectFormChanges={false}
      >
        <div
          className="grid gap-5 text-foreground max-[600px]:gap-4.5 [&_button:focus-visible]:[outline:2px_solid_var(--primary)] [&_button:focus-visible]:outline-offset-[2px] [&_button:hover]:[filter:brightness(0.98)]"
          data-telemetry-private
        >
          <fieldset
            className="m-0 grid min-w-0 gap-5 p-0 [border:0]"
            disabled={busy}
            aria-label={t("Share settings", "分享设置")}
          >
            <section className="grid gap-3">
              <div className="flex items-center gap-[7px] [&_>_small]:ml-auto [&_>_small]:text-meta [&_>_small]:text-muted-foreground [&_>_svg]:shrink-0 [&_>_svg]:[color:#347c75] [&_h3]:m-0 [&_h3]:text-card-title [&_h3]:font-semibold">
                <Iconify iconify="lucide:calendar-days" size={16} />
                <h3>{t("Calendars", "分享哪些日历")}</h3>
                <small>
                  {ids.length} / {Math.min(30, calendars.length)}{" "}
                  {t("selected", "个已选")}
                </small>
              </div>
              {ids.length > 30 && (
                <p role="alert" className="text-meta text-destructive">
                  {t(
                    "You can share up to 30 calendars at once.",
                    "每次最多分享 30 个日历。",
                  )}
                </p>
              )}
              <div className="grid max-h-[min(40dvh,20rem)] [scrollbar-width:thin] grid-cols-1 divide-y divide-border overflow-y-auto overscroll-contain p-1">
                {calendars.map((c) => (
                  <button
                    key={c.id}
                    className="group/calendar-share-option flex min-h-12 min-w-0 cursor-pointer items-center gap-3 bg-card px-2 py-1 text-left text-foreground hover:bg-muted aria-checked:bg-[#edf7f2] [&_>_span:last-child]:min-w-0 [&_small]:mt-1 [&_small]:block [&_small]:text-meta [&_small]:text-muted-foreground [&_span:last-child]:flex [&_span:last-child]:flex-1 [&_span:last-child]:flex-wrap [&_span:last-child]:items-baseline [&_span:last-child]:justify-between [&_span:last-child]:gap-x-2 [&_strong]:block [&_strong]:text-control [&_strong]:font-semibold [&_strong]:wrap-anywhere"
                    role="checkbox"
                    aria-checked={ids.includes(c.id)}
                    onClick={() => {
                      setIds((old) =>
                        old.includes(c.id)
                          ? old.filter((id) => id !== c.id)
                          : [...old, c.id],
                      );
                      setDirty(true);
                    }}
                  >
                    <span className="ui-components-calendar-calendar-share-checkbox grid h-4.5 w-4.5 shrink-0 [place-items:center] rounded-[5px] [border:1px_solid_var(--line)] group-aria-checked/calendar-share-option:border-[#347c75] group-aria-checked/calendar-share-option:bg-[#347c75] group-aria-checked/calendar-share-option:text-white">
                      {ids.includes(c.id) && (
                        <Iconify iconify="lucide:check" size={13} />
                      )}
                    </span>
                    <span>
                      <strong>{c.title}</strong>
                      <small>
                        {c.kind === "official" && t("Official · ", "官方 · ")}
                        {countLabel(
                          locale,
                          c.events.length,
                          "event",
                          "events",
                          "个日程",
                        )}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
              {selectionIncludesAcademic(calendars, ids) && (
                <p className="m-0 text-meta text-muted-foreground">
                  {t("Official calendar dates", "官方校历日期")} ·{" "}
                  {presentation.mode === "original"
                    ? t("OSU original", "OSU 原文")
                    : t("Concise", "简明") +
                      " · " +
                      (presentation.locale === "zh" ? "简体中文" : "English")}
                </p>
              )}
            </section>
            <section className="grid gap-3">
              <div className="flex items-center gap-[7px] [&_>_small]:ml-auto [&_>_small]:text-meta [&_>_small]:text-muted-foreground [&_>_svg]:shrink-0 [&_>_svg]:[color:#347c75] [&_h3]:m-0 [&_h3]:text-card-title [&_h3]:font-semibold">
                <Iconify iconify="lucide:shield-check" size={16} />
                <h3>{t("Visible content", "允许查看的内容")}</h3>
              </div>
              <div className="flex flex-wrap gap-[7px] [&_button]:inline-flex [&_button]:cursor-pointer [&_button]:items-center [&_button]:gap-[5px] [&_button]:rounded-[7px] [&_button]:bg-card [&_button]:p-[7px_10px] [&_button]:text-meta [&_button]:text-muted-foreground [&_button]:[border:1px_solid_var(--line)] [&_button[aria-checked='true']]:[border-color:#a2c5bd] [&_button[aria-checked='true']]:[color:#28675e] [&_button[aria-checked='true']]:[background:color-mix(in_srgb,_#347c75_6%,_var(--surface))]">
                {categories.map((kind, index) => (
                  <button
                    key={kind}
                    role="checkbox"
                    aria-checked={kinds.includes(kind)}
                    onClick={() => {
                      setKinds((old) =>
                        old.includes(kind)
                          ? old.filter((k) => k !== kind)
                          : [...old, kind],
                      );
                      setDirty(true);
                    }}
                  >
                    {kinds.includes(kind) ? (
                      <Iconify iconify="lucide:check" size={13} />
                    ) : (
                      <span className="h-[13px] w-[13px] rounded-[3px] [border:1px_solid_var(--line)]" />
                    )}{" "}
                    {t(kind, labels[index])}
                  </button>
                ))}
              </div>
              <p className="filter-match-count m-0 flex items-center gap-2 text-meta text-muted-foreground">
                <Iconify
                  iconify="lucide:shield-check"
                  size={16}
                  className="shrink-0 text-[#28675e]"
                />
                {t(
                  "Private subscription addresses are excluded.",
                  "私密订阅来源地址不会出现在分享内容中。",
                )}
              </p>
            </section>
            <div className="grid grid-cols-[minmax(0,_1fr)_minmax(0,_1fr)] gap-3 max-[600px]:grid-cols-[minmax(0,_1fr)] [&_[data-choice-select]]:border-0 [&_[data-choice-select]]:bg-transparent [&_label]:grid [&_label]:min-w-0 [&_label]:gap-[7px] [&_label]:text-meta [&_label]:text-muted-foreground">
              <ShareNameField
                label={t("Public nickname (optional)", "公开昵称（可选）")}
                maxLength={80}
                value={nickname}
                placeholder={t("Anonymous", "匿名")}
                onChange={(value) => {
                  setNickname(value);
                  setDirty(true);
                }}
              />
              <label>
                {t("Link expiry", "链接有效期")}
                <ChoiceSelect
                  disabled={busy}
                  value={expiry}
                  onValueChange={(value) => {
                    setExpiry(value);
                    setDirty(true);
                  }}
                >
                  <option value="86400">{t("One day", "一天")}</option>
                  <option value="604800">{t("One week", "一周")}</option>
                  <option value="2592000">{t("30 days", "30 天")}</option>
                  <option value="0">
                    {t("Until revoked", "长期有效，直到撤销")}
                  </option>
                </ChoiceSelect>
              </label>
            </div>
          </fieldset>
          <p className="text-meta leading-relaxed text-muted-foreground">
            {t(
              "This calendar stays live. Changes visible through an active link are logged when synced.",
              "日历会持续更新。同步时，通过有效链接对外可见的更改也会写入安全日志。",
            )}
          </p>
          <PublicationNotice locale={locale} />
          <Button
            disabled={
              busy || loading || !ids.length || ids.length > 30 || !kinds.length
            }
            onClick={() => void publish()}
            data-analytics-action="calendar_share_publish"
          >
            {busy ? (
              <Iconify
                iconify="lucide:loader-circle"
                size={15}
                className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
              />
            ) : (
              <Iconify iconify="lucide:link2" size={15} />
            )}{" "}
            {busy
              ? t("Publishing…", "正在生成…")
              : t("Create or update link", "生成或更新分享链接")}
          </Button>
          {current && validLink(current) && (
            <section className="grid gap-3 rounded-[12px] p-4 [background:color-mix(in_srgb,_#347c75_4%,_var(--surface))] [border:1px_solid_#a2c5bd]">
              <div className="flex items-center gap-[7px] [&_>_small]:ml-auto [&_>_small]:text-meta [&_>_small]:text-muted-foreground [&_>_svg]:shrink-0 [&_>_svg]:[color:#347c75] [&_h3]:m-0 [&_h3]:text-card-title [&_h3]:font-semibold">
                <Iconify iconify="lucide:check" size={16} />
                <h3>{t("Share link ready", "分享链接已生成")}</h3>
              </div>
              <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
                <label className="grid gap-1 text-control font-medium">
                  {t("Share page", "分享网页")}
                  <ShareLinkField
                    ref={viewField}
                    value={view(current)}
                    label={t("Calendar share link", "日历分享链接")}
                  />
                </label>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void copy(viewField.current)}
                >
                  {copiedUrl === view(current) ? (
                    <Iconify iconify="lucide:check" size={14} />
                  ) : (
                    <Iconify iconify="lucide:copy" size={14} />
                  )}{" "}
                  {copiedUrl === view(current)
                    ? t("Copied", "已复制")
                    : t("Copy", "复制")}
                </Button>
              </div>
              <CalendarSubscription
                id={current.id}
                token={current.token}
                intentProof={current.intentProof}
                locale={locale}
                onCopy={copy}
                otherClients
              />
            </section>
          )}
          <section className="grid gap-3">
            <div className="flex items-center gap-[7px] [&_>_small]:ml-auto [&_>_small]:text-meta [&_>_small]:text-muted-foreground [&_>_svg]:shrink-0 [&_>_svg]:[color:#347c75] [&_h3]:m-0 [&_h3]:text-card-title [&_h3]:font-semibold">
              <Iconify iconify="lucide:share2" size={16} />
              <h3>{t("Existing shares", "已分享日历")}</h3>
              <small>{links.length}</small>
            </div>
            {loading ? (
              <p className="filter-match-count m-0 flex items-center gap-2 text-meta text-muted-foreground">
                <Iconify
                  iconify="lucide:shield-check"
                  size={16}
                  className="shrink-0 text-[#28675e]"
                />
                {t("Loading…", "正在加载…")}
              </p>
            ) : failed ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setLoading(true);
                  setFailed(false);
                  setRevision((n) => n + 1);
                }}
              >
                {t("Could not load · Retry", "加载失败 · 重试")}
              </Button>
            ) : !links.length ? (
              <p className="filter-match-count m-0 flex items-center gap-2 text-meta text-muted-foreground">
                <Iconify
                  iconify="lucide:shield-check"
                  size={16}
                  className="shrink-0 text-[#28675e]"
                />
                {t("No calendar links yet.", "还没有日历分享链接。")}
              </p>
            ) : (
              links.map((link) => (
                <div
                  className="flex items-center gap-2 rounded-[10px] p-3 [border:1px_solid_var(--line)] [&_>_div]:min-w-0 [&_>_div]:[flex:1] [&_small]:mt-[5px] [&_small]:block [&_small]:text-meta [&_small]:text-muted-foreground [&_strong]:block [&_strong]:text-meta [&_strong]:wrap-anywhere"
                  key={link.id}
                >
                  <div>
                    <strong>
                      {link.calendarIds
                        .map(
                          (id) =>
                            calendars.find((c) => c.id === id)?.title ??
                            t("Removed calendar", "已移除日历"),
                        )
                        .join(" + ")}
                    </strong>
                    <small>
                      {link.expiresAt
                        ? new Date(link.expiresAt).toLocaleDateString(
                            locale === "zh" ? "zh-CN" : "en-US",
                          )
                        : t("Until revoked", "长期有效")}
                    </small>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy || !validLink(link)}
                    onClick={() => void showLink(link)}
                  >
                    {validLink(link)
                      ? t("View links", "查看链接")
                      : t("Expired", "已过期")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={busy || loading}
                    aria-label={t("Revoke calendar share", "撤销日历分享")}
                    onClick={() => void revoke(link)}
                  >
                    <Iconify iconify="lucide:trash2" size={14} />
                  </Button>
                </div>
              ))
            )}
          </section>
        </div>
      </WorkspaceDialog>
    </>
  );
}
