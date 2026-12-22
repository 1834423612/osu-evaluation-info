"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Iconify } from "@/components/ui/icons";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { PublicationNotice } from "@/components/user-data/publication-notice";
import {
  ShareLinkField,
  copyShareField,
  confirmShareAction,
} from "@/components/sharing/share-link-field";
import { semesterPattern, timetableSelection } from "@/lib/calendar/timetable";
import {
  planningScope,
  planningState,
  subscribePlanningScope,
  syncPlanning,
} from "@/lib/planning/client-sync";
import { semesterLabel } from "@/lib/planning/workspace";
import { readSyncState } from "@/lib/sync/client";
import { syncFeatures } from "@/lib/sync/features";
import {
  publicationFetch,
  publicationScope,
} from "@/lib/user-data/publication-fetch";
import type { Locale } from "@/lib/i18n";
import { CalendarSubscription } from "./calendar-subscription";

type Props = {
  term: string;
  locale: Locale;
  persist: () => Promise<boolean>;
  onClose: () => void;
};
type Grant = {
  id: string;
  token: string;
  intentProof: string;
  expiresAt: string | null;
  author: { timetableTerm: string; includeLocations: boolean };
};
export function TimetableShare(props: Props) {
  const account = useSyncExternalStore(
    subscribePlanningScope,
    planningScope,
    () => null,
  );
  return (
    <TimetableShareDialog
      key={JSON.stringify([account, props.term])}
      {...props}
      account={account}
    />
  );
}
function TimetableShareDialog({
  term,
  locale,
  persist,
  onClose,
  account,
}: Props & { account: string | null }) {
  const t = (en: string, zh: string) => (locale === "zh" ? zh : en);
  const [links, setLinks] = useState<Grant[]>([]);
  const [visible, reveal] = useState<Grant | null>(null);
  const [locations, setLocations] = useState(false),
    [expiry, setExpiry] = useState("604800");
  const [loading, setLoading] = useState(!!account),
    [failed, setFailed] = useState(false),
    [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [dirty, setDirty] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const epoch = useRef(0);
  const field = useRef<HTMLInputElement>(null);
  const current = links.find((l) => l.author.timetableTerm === term);
  const valid = (link: Grant) =>
    !link.expiresAt || Date.parse(link.expiresAt) > now;
  const headers = {
    "X-Waho-Publication-Scope": publicationScope(account),
    "Content-Type": "application/json",
  };
  useEffect(() => {
    if (!account) return;
    const current = epoch.current;
    const controller = new AbortController();
    fetch("/api/calendar/links?scope=timetable", {
      headers: { "X-Waho-Publication-Scope": publicationScope(account) },
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(({ links }) => {
        if (controller.signal.aborted || planningScope() !== account) return;
        const rows: Grant[] = links.filter(
          (link: Grant) => link.author?.timetableTerm,
        );
        setLinks(rows);
        setLocations(
          rows.find((link) => link.author.timetableTerm === term)?.author
            .includeLocations ?? false,
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
      epoch.current = current + 1;
    };
  }, [account, term, revision]);
  useEffect(() => {
    const expires = links.flatMap((l) =>
      l.expiresAt && Date.parse(l.expiresAt) > now
        ? [Date.parse(l.expiresAt)]
        : [],
    );
    if (!expires.length) return;
    const refresh = () => setNow(Date.now());
    const timer = setTimeout(
      refresh,
      Math.min(2147483647, Math.max(1, Math.min(...expires) - Date.now() + 1)),
    );
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [links, now]);
  async function enabled(owner: string) {
    const state = await readSyncState(owner);
    if (!state.enabled || !syncFeatures(state).planning) throw Error("paused");
  }
  async function act(action: "publish" | "show" | "revoke", link?: Grant) {
    if (!account || busy || loading) return;
    const generation = epoch.current;
    const active = () =>
      generation === epoch.current && planningScope() === account;
    setError("");
    setBusy(true);
    try {
      if (action === "show" && link) {
        if (
          (await confirmShareAction(locale, {
            resource: "calendar",
            id: link.id,
            intentProof: link.intentProof,
            channel: "copy-link",
          })) &&
          active()
        )
          reveal(link);
        return;
      }
      if (action === "revoke" && link) {
        const r = await publicationFetch("/api/calendar/links", {
          method: "DELETE",
          headers,
          body: JSON.stringify({ id: link.id }),
        });
        if (!r.ok) throw Error("revoke");
        if (active()) {
          setLinks((old) => old.filter((l) => l.id !== link.id));
          if (visible?.id === link.id) reveal(null);
        }
        return;
      }
      await enabled(account);
      if (!active()) return;
      if (!(await persist())) throw Error("storage");
      if (!active()) return;
      await syncPlanning(account, "planning");
      if (!active()) return;
      await enabled(account);
      if (!active()) return;
      const state = planningState(account);
      if (
        state.problem ||
        state.conflict ||
        !state.cloud ||
        timetableSelection(state.plan, term) !==
          timetableSelection(state.cloud, term)
      )
        throw Error("calendar_not_synced");
      const r = await publicationFetch("/api/calendar/links", {
        method: "POST",
        headers,
        body: JSON.stringify({
          timetableTerm: term,
          planningVersion: state.version,
          includeLocations: locations,
          expiresIn: Number(expiry),
        }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error);
      if (!active()) return;
      const grant: Grant = {
        ...data,
        author: { timetableTerm: term, includeLocations: locations },
      };
      setLinks((old) => [grant, ...old.filter((l) => l.id !== grant.id)]);
      setDirty(false);
      reveal(grant);
    } catch (e) {
      if (!active()) return;
      const code = e instanceof Error ? e.message : "";
      setError(
        code === "paused"
          ? t("Enable planning sync before sharing.", "请先开启规划同步。")
          : code === "institution_required"
            ? t(
                "Verify your school email in Account to share.",
                "请先在账号页验证学校邮箱。",
              )
            : code === "calendar_not_synced"
              ? t(
                  "Check your registered courses and resolve any planning sync conflicts first.",
                  "请先核对已注册课程，并处理规划同步冲突。",
                )
              : t(
                  "The change could not be confirmed. Check your account and retry.",
                  "未能确认更改，请检查账号后重试。",
                ),
      );
    } finally {
      if (active()) setBusy(false);
    }
  }
  return (
    <WorkspaceDialog
      open
      title={t("Share & subscribe", "分享与订阅")}
      closeLabel={t("Close", "关闭")}
      description={t(
        "Only registered classes for the selected term are included.",
        "仅包含所选学期的已注册课程。",
      )}
      onOpenChange={(open) => {
        if (!open) {
          epoch.current++;
          onClose();
        }
      }}
      dirty={dirty}
      detectFormChanges={false}
    >
      <div data-telemetry-private className="grid min-w-0 gap-4">
        {!account ? (
          <p>
            {t(
              "Sign in and enable planning sync to create live links.",
              "请登录并开启规划同步，以创建实时链接。",
            )}
          </p>
        ) : loading ? (
          <p role="status">{t("Loading links…", "正在读取链接…")}</p>
        ) : failed ? (
          <Button
            variant="outline"
            onClick={() => {
              setFailed(false);
              setLoading(true);
              setRevision((v) => v + 1);
            }}
          >
            {t("Retry loading links", "重新读取链接")}
          </Button>
        ) : (
          <>
            {semesterPattern.test(term) && (
              <>
                <fieldset disabled={busy} className="grid min-w-0 gap-3">
                  <legend className="mb-2 text-card-title font-semibold">
                    {semesterLabel(term, locale)}
                  </legend>
                  <p className="text-control text-muted-foreground">
                    {t(
                      "Anyone with this link can see course names, campus and times, including changes after sync. Grades, instructors, section numbers and personal events stay private.",
                      "持有链接的人可查看课程名称、校区和时间，后续同步的更改也会公开。成绩、教师、班号及个人日程始终保密。",
                    )}
                  </p>
                  <label className="flex items-center gap-2 text-control font-medium">
                    <Checkbox
                      checked={locations}
                      onCheckedChange={(v) => {
                        setLocations(v);
                        setDirty(true);
                      }}
                    />
                    {t("Include classroom locations", "同时公开教室位置")}
                  </label>
                  {current &&
                    valid(current) &&
                    current.author.includeLocations !== locations && (
                      <p className="rounded-lg bg-amber-50 p-2 text-meta text-amber-900">
                        {t(
                          "Changing location privacy replaces the link. Existing subscriptions will need the new address.",
                          "更改位置权限会替换链接，已有订阅需换用新地址。",
                        )}
                      </p>
                    )}
                  <label className="grid gap-1 text-control font-medium">
                    {t("Link expiry", "链接有效期")}
                    <ChoiceSelect
                      className="w-full"
                      value={expiry}
                      onValueChange={(v) => {
                        setExpiry(v);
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
                </fieldset>
                <PublicationNotice locale={locale} />
                <Button disabled={busy} onClick={() => void act("publish")}>
                  <Iconify iconify="lucide:link2" size={16} />
                  {current && valid(current)
                    ? t("Update link", "更新链接")
                    : t("Create live link", "创建实时链接")}
                </Button>
              </>
            )}
            {error && (
              <p role="alert" className="text-control text-destructive">
                {error}
              </p>
            )}
            {visible && valid(visible) && (
              <section className="grid min-w-0 gap-3 rounded-xl bg-muted/50 p-3">
                <h3 className="text-control font-semibold">
                  {semesterLabel(visible.author.timetableTerm, locale)} ·{" "}
                  {visible.author.includeLocations
                    ? t("Locations included", "已含教室位置")
                    : t("Locations hidden", "位置已隐藏")}
                </h3>
                <label className="grid min-w-0 gap-1 text-control font-medium">
                  {t("Read-only timetable", "只读课表")}
                  <ShareLinkField
                    ref={field}
                    label={t("Timetable link", "课表链接")}
                    value={
                      location.origin +
                      "/timetable/share#" +
                      new URLSearchParams({
                        id: visible.id,
                        key: visible.token,
                      })
                    }
                  />
                </label>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    void copyShareField(field.current, locale, {
                      resource: "calendar",
                      id: visible.id,
                      intentProof: visible.intentProof,
                    })
                  }
                >
                  {t("Copy timetable link", "复制课表链接")}
                </Button>
                <CalendarSubscription
                  id={visible.id}
                  token={visible.token}
                  intentProof={visible.intentProof}
                  locale={locale}
                  otherClients
                  systemLabel={t(
                    "iPhone / System calendar",
                    "iPhone / 系统日历",
                  )}
                />
                <p className="text-meta text-muted-foreground">
                  {t(
                    "Paste the subscription URL into Outlook, or open the system calendar on iPhone. Your calendar app controls refresh times. Untimed classes appear on the read-only page.",
                    "在 Outlook 粘贴订阅地址，iPhone 可打开系统日历。刷新频率由日历客户端决定，未定时间的课程可在只读课表查看。",
                  )}
                </p>
              </section>
            )}
            {links.length > 0 && (
              <section className="grid gap-2">
                <h3 className="text-control font-semibold">
                  {t("Manage links", "管理链接")}
                </h3>
                {links.map((link) => (
                  <div
                    key={link.id}
                    className="flex flex-wrap items-center gap-2 border-t pt-2"
                  >
                    <div className="mr-auto grid text-control">
                      {semesterLabel(link.author.timetableTerm, locale)}
                      <small className="text-meta text-muted-foreground">
                        {!valid(link)
                          ? t("Expired", "已过期")
                          : link.expiresAt
                            ? t("Expires ", "到期日期 ") +
                              new Date(link.expiresAt).toLocaleDateString(
                                locale,
                              )
                            : t("Until revoked", "撤销前有效")}
                      </small>
                    </div>
                    {valid(link) && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => void act("show", link)}
                      >
                        {t("View", "查看")}
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => void act("revoke", link)}
                    >
                      {t("Revoke", "撤销")}
                    </Button>
                  </div>
                ))}
              </section>
            )}
            {!term && !links.length && (
              <p>{t("No shared timetables.", "没有已分享的课表。")}</p>
            )}
          </>
        )}
      </div>
    </WorkspaceDialog>
  );
}
