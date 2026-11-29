"use client";
import { useActionNotice } from "@/hooks/use-action-notice";
import { confirmDiscard, DraftForm } from "@/components/forms/draft-guard";
import { useEffect, useState } from "react";
import {
  Fingerprint,
  LogOut,
  KeyRound,
  Monitor,
  Smartphone,
  Trash2,
  Cloud,
  UserRound,
  History,
  Bookmark,
  ShieldCheck,
} from "@/components/ui/icons";
import Link from "next/link";
import { SyncPanel } from "@/components/sync/sync-panel";
import { DevelopmentAccount } from "./development-account";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth/client";
import { usePreferences } from "@/hooks/use-preferences";
import { text } from "@/lib/i18n";
import { InstitutionalProfile } from "./institutional-profile";
import { AuthEntry } from "./auth-entry";
import { accountView, type AccountStatus } from "@/lib/auth/status";
import type { AccountDevice } from "@/lib/auth/devices";
import { useAdminAccess } from "@/hooks/use-admin-access";
type Passkey = {
  id: string;
  name?: string | null;
  createdAt?: Date | null;
  backedUp: boolean;
};
async function loadDevices(signal?: AbortSignal): Promise<AccountDevice[]> {
  const response = await fetch("/api/account/devices", {
    cache: "no-store",
    signal,
  });
  if (!response.ok)
    throw Error(response.status === 401 ? "unauthorized" : "unavailable");
  const value = await response.json();
  if (!Array.isArray(value.devices)) throw Error("unavailable");
  return value.devices;
}
function deviceName(agent: string, model?: string) {
  const browser = /Edg\//.test(agent)
    ? "Edge"
    : /Firefox\//.test(agent)
      ? "Firefox"
      : /Chrome\//.test(agent)
        ? "Chrome"
        : /Safari\//.test(agent)
          ? "Safari"
          : "Browser";
  const os = /iPhone/.test(agent)
    ? "iPhone"
    : /iPad/.test(agent)
      ? "iPad"
      : /Android/.test(agent)
        ? "Android"
        : /Windows/.test(agent)
          ? "Windows"
          : /Mac/.test(agent)
            ? "macOS"
            : /Linux/.test(agent)
              ? "Linux"
              : "";
  return [model || os, browser].filter(Boolean).join(" · ");
}
export function AccountPage() {
  const { data: session } = authClient.useSession();
  return <AccountWorkspace key={session?.user.id ?? "guest"} />;
}
function AccountWorkspace() {
  const access = useAdminAccess();
  const { locale } = usePreferences(),
    { data: session, isPending, refetch } = authClient.useSession();
  const [status, setStatus] = useState<AccountStatus | null>(null),
    [statusRevision, setStatusRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useActionNotice(),
    [keys, setKeys] = useState<Passkey[]>([]),
    [devices, setDevices] = useState<AccountDevice[]>([]),
    [profileName, setProfileName] = useState(""),
    [keyName, setKeyName] = useState(""),
    [password, setPassword] = useState(""),
    [oldPassword, setOldPassword] = useState(""),
    [codes, setCodes] = useState<string[]>([]),
    [deviceError, setDeviceError] = useState(false),
    [deviceLoading, setDeviceLoading] = useState(true),
    [keyError, setKeyError] = useState(false);
  const date = (value: Date | string | null | undefined) =>
    value
      ? new Date(value).toLocaleString(locale === "zh" ? "zh-CN" : "en-US", {
          year: "numeric",
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          timeZoneName: "short",
        })
      : text(locale, "Date unavailable", "时间不可用");
  useEffect(() => {
    const c = new AbortController();
    fetch("/api/account/status", { signal: c.signal, cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(setStatus)
      .catch(() => {
        if (!c.signal.aborted)
          setStatus({
            enabled: false,
            email: false,
            passkey: false,
            profile: false,
          });
      });
    return () => c.abort();
  }, [statusRevision]);
  const view = accountView(!!session, isPending, status);
  async function refreshDevices() {
    setDeviceLoading(true);
    try {
      setDevices(await loadDevices());
      setDeviceError(false);
    } catch (error) {
      setDeviceError(true);
      throw error;
    } finally {
      setDeviceLoading(false);
    }
  }
  async function refreshKeys() {
    const result = await authClient.passkey.listUserPasskeys();
    setKeyError(!!result.error);
    if (result.error) throw Error(result.error.code ?? "unavailable");
    if (result.data) setKeys(result.data);
  }
  useEffect(() => {
    if (!session?.user.id) return;
    const controller = new AbortController();
    void loadDevices(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setDevices(value);
          setDeviceError(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setDeviceError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setDeviceLoading(false);
      });
    void authClient.passkey
      .listUserPasskeys()
      .then((value) => {
        if (!controller.signal.aborted) {
          if (value.data) setKeys(value.data);
          setKeyError(!!value.error);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setKeyError(true);
      });
    return () => {
      controller.abort();
    };
  }, [session?.user.id]);
  async function run(
    action: () => Promise<{
      error?: unknown;
    } | void>,
    success?: string,
  ) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      const result = await action();
      if (result?.error)
        throw Error(
          typeof result.error === "object" &&
            result.error &&
            "code" in result.error
            ? String(result.error.code)
            : "unavailable",
        );
      if (success) setNotice(success);
    } catch (error) {
      const needsSignIn =
        error instanceof Error && error.message === "SESSION_NOT_FRESH";
      setNotice(
        text(
          locale,
          needsSignIn
            ? "Sign in again to change sign-in security. You can still view your devices."
            : "Could not complete this action. Please retry.",
          needsSignIn
            ? "更改登录安全设置前，请重新登录。设备列表仍可查看。"
            : "操作未完成，请重试。",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <AppHeader active="account" />
      <main
        id="main-content"
        tabIndex={-1}
        className="saved-shell explorer-shell page-shell mx-auto w-full max-w-[1480px] flex-1 px-8 pt-9 pb-16 max-sm:px-4 max-sm:pt-6"
        data-telemetry-private
      >
        {notice ? (
          <p
            role="status"
            className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
          >
            {notice}
          </p>
        ) : null}
        {view === "loading" ? (
          <div
            className="p-[32px_12px] text-center text-muted-foreground"
            role="status"
          >
            {text(locale, "Loading your space…", "正在打开你的空间…")}
          </div>
        ) : view === "unavailable" ? (
          <section className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5">
            <h1>{text(locale, "Your account", "我的账号")}</h1>
            <p className="text-control leading-[1.65] text-muted-foreground">
              {text(
                locale,
                "Account services are temporarily unavailable. Your local favorites are still here.",
                "账号服务暂不可用，本地收藏仍可正常使用。",
              )}
            </p>
            <Button asChild variant="outline">
              <Link href="/saved">
                {text(locale, "Open favorites", "查看收藏")}
              </Link>
            </Button>
          </section>
        ) : !session ? (
          <AuthEntry
            locale={locale}
            emailEnabled={status?.email ?? false}
            onSignedIn={refetch}
          />
        ) : (
          <>
            {status && !status.enabled ? (
              <section
                className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5"
                role="status"
              >
                <p>
                  {text(
                    locale,
                    "Some account features are unavailable. Your signed-in profile and local favorites are still accessible.",
                    "部分账号功能暂不可用。你仍可查看登录资料和使用本地收藏。",
                  )}
                </p>
                <Button
                  variant="outline"
                  onClick={() => {
                    setStatus(null);
                    setStatusRevision((value) => value + 1);
                  }}
                >
                  {text(locale, "Retry account services", "重试账号服务")}
                </Button>
              </section>
            ) : null}
            <div className="mb-5 flex items-center gap-4.5 rounded-[20px] bg-card p-[18px_20px] [border:1px_solid_var(--line)] [@media_(max-width:_640px)]:flex-wrap [@media_(max-width:_640px)]:gap-[13px] [@media_(max-width:_640px)]:p-5">
              <div
                className="grid h-11 w-11 shrink-0 [place-items:center] rounded-[18px] bg-accent text-section-title font-bold text-primary [@media_(max-width:_640px)]:h-12 [@media_(max-width:_640px)]:w-12 [@media_(max-width:_640px)]:rounded-[14px] [@media_(max-width:_640px)]:text-section-title"
                aria-hidden="true"
              >
                {(session.user.name || "W").slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 [flex:1] [&_h1]:m-[0_0_8px] [&_h1]:text-page-title [&_h1]:tracking-[-0.025em] [&_h1]:wrap-anywhere [&_p]:m-0 [&_p]:overflow-hidden [&_p]:text-meta [&_p]:text-ellipsis [&_p]:whitespace-nowrap [&_p]:text-muted-foreground [&_p:focus]:wrap-anywhere [&_p:focus]:whitespace-normal [@media_(max-width:_640px)]:[&_h1]:text-page-title">
                <h1>{session.user.name}</h1>
                <p title={session.user.email} tabIndex={0}>
                  {session.user.email}
                </p>
              </div>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    if (!confirmDiscard()) return;
                    const result = await authClient.signOut();
                    if (!result.error) await refetch();
                    return result;
                  })
                }
              >
                <LogOut size={15} />
                {text(locale, "Sign out", "退出登录")}
              </Button>
            </div>
            <div className="grid grid-cols-[200px_minmax(0,_1fr)] items-start gap-7.5 [@media_(max-width:_640px)]:block [@media_(max-width:_850px)]:grid-cols-[160px_minmax(0,_1fr)] [@media_(max-width:_850px)]:gap-4.5">
              <nav
                className="sticky top-24 grid gap-[5px] [&_a]:flex [&_a]:items-center [&_a]:gap-2.5 [&_a]:rounded-[10px] [&_a]:p-[12px_14px] [&_a]:text-control [&_a]:text-muted-foreground [&_a:hover]:bg-accent [&_a:hover]:text-primary [@media_(max-width:_640px)]:static [@media_(max-width:_640px)]:m-[0_0_24px] [@media_(max-width:_640px)]:flex [@media_(max-width:_640px)]:overflow-x-auto [@media_(max-width:_640px)]:pb-2 [@media_(max-width:_640px)]:[border-bottom:1px_solid_var(--line)] [@media_(max-width:_640px)]:[&_a]:p-2.5 [@media_(max-width:_640px)]:[&_a]:whitespace-nowrap"
                aria-label={text(locale, "Account sections", "账号设置")}
              >
                <a href="#profile">
                  <UserRound size={16} />
                  {text(locale, "Profile", "个人资料")}
                </a>
                <a href="#sync">
                  <Cloud size={16} />
                  {text(locale, "Sync", "云端同步")}
                </a>
                <a href="#security">
                  <ShieldCheck size={16} />
                  {text(locale, "Security", "登录安全")}
                </a>
                <a href="#devices">
                  <Monitor size={16} />
                  {text(locale, "Devices", "登录设备")}
                </a>
                <Link href="/saved">
                  <Bookmark size={16} />
                  {text(locale, "Favorites", "我的收藏")}
                </Link>
                <Link href="/history">
                  <History size={16} />
                  {text(locale, "Recent activity", "最近记录")}
                </Link>
                {access.admin ? (
                  <Link href="/admin/users">
                    <ShieldCheck size={16} />
                    {text(locale, "Administration", "管理后台")}
                  </Link>
                ) : null}
              </nav>
              <div>
                <section
                  className={
                    "mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5" +
                    " " +
                    "[scroll-margin-top:100px] [&_h2]:m-[4px_0_18px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-[9px] [&_h2]:text-section-title"
                  }
                  id="profile"
                >
                  <h2>
                    <UserRound size={18} />
                    {text(locale, "Profile", "个人资料")}
                  </h2>
                  <DraftForm
                    onSubmit={(e) => {
                      e.preventDefault();
                      void run(
                        async () => {
                          const result = await authClient.updateUser({
                            name: profileName.trim(),
                          });
                          if (!result.error) {
                            setProfileName("");
                            await refetch();
                          }
                          return result;
                        },
                        text(locale, "Name updated", "昵称已更新"),
                      );
                    }}
                  >
                    <div className="m-[14px_0] grid gap-3 [&_label]:grid [&_label]:gap-1.5 [&_label]:text-control">
                      <label>
                        {text(locale, "Display name", "昵称")}
                        <input
                          className="min-h-10.5 w-full rounded-[8px] bg-card p-[9px_12px] text-control text-foreground [border:1px_solid_var(--line)] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px]"
                          value={profileName}
                          placeholder={session.user.name}
                          onChange={(e) => setProfileName(e.target.value)}
                          maxLength={60}
                          required
                          autoComplete="nickname"
                        />
                      </label>
                    </div>
                    <Button
                      variant="outline"
                      disabled={busy || !profileName.trim()}
                    >
                      {text(locale, "Save changes", "保存更改")}
                    </Button>
                  </DraftForm>
                </section>
                {status?.profile ? (
                  <InstitutionalProfile locale={locale} />
                ) : (
                  <section className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5">
                    <h2>
                      {text(
                        locale,
                        "School email & public profile",
                        "学校邮箱与公开资料",
                      )}
                    </h2>
                    <p className="text-control leading-[1.65] text-muted-foreground">
                      {text(
                        locale,
                        "These settings are temporarily unavailable.",
                        "这些设置暂不可用。",
                      )}
                    </p>
                  </section>
                )}
                <div
                  id="sync"
                  className="[scroll-margin-top:100px] [&_h2]:m-[4px_0_18px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-[9px] [&_h2]:text-section-title"
                >
                  <SyncPanel accountId={session.user.id} locale={locale} />
                  <DevelopmentAccount
                    account={session.user.id}
                    locale={locale}
                  />
                </div>
                <section
                  id="security"
                  className="[scroll-margin-top:100px] [&_h2]:m-[4px_0_18px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-[9px] [&_h2]:text-section-title"
                >
                  <h2>
                    <ShieldCheck size={18} />
                    {text(locale, "Sign-in & security", "登录与安全")}
                  </h2>
                  <div className="grid gap-4">
                    <section className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5">
                      <h2>
                        <Fingerprint size={18} />
                        {text(locale, "Passkeys", "通行密钥")}
                      </h2>
                      <p className="m-[-6px_0_20px] text-control leading-[1.7] text-muted-foreground">
                        {text(
                          locale,
                          "Use your fingerprint, face or security key to sign in.",
                          "使用指纹、面容或安全密钥，轻松完成登录。",
                        )}
                      </p>
                      <ul className="m-[14px_0] grid gap-2 p-0 [list-style:none]">
                        {keys.map((key) => (
                          <li
                            className="flex min-w-0 items-center gap-3 rounded-[9px] bg-card p-[12px_14px] [border:1px_solid_var(--line)] [&_a]:min-w-0 [&_a]:[flex:1] [&_a]:[color:inherit] [&_a]:no-underline [&_button]:shrink-0 [&_small]:mt-[5px] [&_small]:block [&_small]:text-meta [&_small]:text-muted-foreground [&_strong]:block [&_strong]:text-control [&_strong]:wrap-anywhere [@media_(max-width:_600px)]:gap-[9px] [@media_(max-width:_600px)]:p-3"
                            key={key.id}
                          >
                            <Fingerprint size={19} />
                            <div className="min-w-0 [flex:1] [&_small]:mt-1 [&_small]:block [&_small]:text-meta [&_small]:leading-[1.8] [&_small]:wrap-anywhere [&_small]:text-muted-foreground [&_strong]:flex [&_strong]:flex-wrap [&_strong]:items-center [&_strong]:gap-2 [&_strong]:text-control">
                              <strong>
                                {key.name ||
                                  text(locale, "Passkey", "通行密钥")}
                              </strong>
                              <small>
                                {text(
                                  locale,
                                  key.backedUp
                                    ? "Synced by your credential provider"
                                    : "Device or security key",
                                  key.backedUp
                                    ? "由密钥提供方同步"
                                    : "设备或安全密钥",
                                )}
                                <br />
                                {text(locale, "Added · ", "添加于 · ")}
                                {date(key.createdAt)}
                              </small>
                            </div>
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label={text(
                                locale,
                                "Remove passkey",
                                "移除通行密钥",
                              )}
                              disabled={busy}
                              onClick={() =>
                                void run(async () => {
                                  const result =
                                    await authClient.passkey.deletePasskey({
                                      id: key.id,
                                    });
                                  if (!result.error) await refreshKeys();
                                  return result;
                                })
                              }
                            >
                              <Trash2 size={15} />
                            </Button>
                          </li>
                        ))}
                      </ul>
                      {keyError ? (
                        <p
                          className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
                          role="status"
                        >
                          {text(
                            locale,
                            "Passkeys could not be loaded.",
                            "通行密钥暂不可用。",
                          )}
                          <Button
                            variant="ghost"
                            disabled={busy}
                            onClick={() => void run(refreshKeys)}
                          >
                            {text(locale, "Retry", "重试")}
                          </Button>
                        </p>
                      ) : !keys.length ? (
                        <p className="text-control leading-[1.65] text-muted-foreground">
                          {text(
                            locale,
                            "No passkeys added yet.",
                            "尚未添加通行密钥。",
                          )}
                        </p>
                      ) : null}
                      <div className="m-[14px_0] grid gap-3 [&_label]:grid [&_label]:gap-1.5 [&_label]:text-control">
                        <label>
                          {text(locale, "Passkey name", "密钥名称")}
                          <input
                            className="min-h-10.5 w-full rounded-[8px] bg-card p-[9px_12px] text-control text-foreground [border:1px_solid_var(--line)] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px]"
                            value={keyName}
                            maxLength={60}
                            onChange={(e) => setKeyName(e.target.value)}
                            placeholder={text(locale, "My laptop", "我的电脑")}
                          />
                        </label>
                      </div>
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            const result = await authClient.passkey.addPasskey({
                              name:
                                keyName.trim() ||
                                text(locale, "My device", "我的设备"),
                            });
                            if (!result.error) {
                              setKeyName("");
                              await refreshKeys();
                            }
                            return result;
                          })
                        }
                      >
                        <Fingerprint size={15} />
                        {text(locale, "Add a passkey", "添加通行密钥")}
                      </Button>
                    </section>
                    <section className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5">
                      <h2>
                        <KeyRound size={18} />
                        {text(locale, "Password", "登录密码")}
                      </h2>
                      <DraftForm
                        onSubmit={(e) => {
                          e.preventDefault();
                          void run(
                            async () => {
                              if (oldPassword) {
                                const result = await authClient.changePassword({
                                  currentPassword: oldPassword,
                                  newPassword: password,
                                  revokeOtherSessions: true,
                                });
                                if (result.error) return result;
                              } else {
                                const r = await fetch("/api/account/password", {
                                  method: "POST",
                                  headers: {
                                    "Content-Type": "application/json",
                                  },
                                  body: JSON.stringify({ password }),
                                });
                                if (!r.ok) throw Error();
                              }
                              setOldPassword("");
                              setPassword("");
                              await refreshDevices();
                            },
                            text(locale, "Password updated", "密码已更新"),
                          );
                        }}
                      >
                        <div className="m-[14px_0] grid gap-3 [&_label]:grid [&_label]:gap-1.5 [&_label]:text-control">
                          <label>
                            {text(
                              locale,
                              "Current password (if set)",
                              "当前密码（已设置时填写）",
                            )}
                            <input
                              className="min-h-10.5 w-full rounded-[8px] bg-card p-[9px_12px] text-control text-foreground [border:1px_solid_var(--line)] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px]"
                              type="password"
                              autoComplete="current-password"
                              value={oldPassword}
                              onChange={(e) => setOldPassword(e.target.value)}
                            />
                          </label>
                          <label>
                            {text(
                              locale,
                              "New password · at least 8 characters",
                              "新密码 · 至少 8 个字符",
                            )}
                            <input
                              className="min-h-10.5 w-full rounded-[8px] bg-card p-[9px_12px] text-control text-foreground [border:1px_solid_var(--line)] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px]"
                              type="password"
                              autoComplete="new-password"
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              required
                              minLength={8}
                              maxLength={128}
                            />
                          </label>
                        </div>
                        <Button variant="outline" disabled={busy}>
                          {text(locale, "Update password", "更新密码")}
                        </Button>
                      </DraftForm>
                      <details className="filter-match-count mt-[25px] pt-4.5 text-meta text-muted-foreground [border-top:1px_solid_var(--line)] [&_form]:mt-3.5 [&_form]:grid [&_form]:gap-3 [&_input]:min-h-11.5 [&_input]:w-full [&_input]:rounded-[10px] [&_input]:bg-card [&_input]:p-[11px_13px] [&_input]:text-control [&_input]:text-foreground [&_input]:[border:1px_solid_var(--line)] [&_input]:[transition:border-color_150ms,_box-shadow_150ms] [&_input:focus-visible]:[outline:2px_solid_var(--ring)] [&_input:focus-visible]:outline-offset-[3px] [&_label]:grid [&_label]:gap-2 [&_label]:text-meta [&_label]:font-medium [&_label]:text-secondary-foreground [&_summary]:cursor-pointer">
                        <summary>
                          {text(locale, "Recovery codes", "恢复码")}
                        </summary>
                        <p className="text-control leading-[1.65] text-muted-foreground">
                          {text(
                            locale,
                            "Each code works once for one year. Generating new codes invalidates the previous set.",
                            "每个恢复码限用一次，一年内有效。生成新码后，旧码立即失效。",
                          )}
                        </p>
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void run(async () => {
                              const result = await authClient.$fetch<{
                                codes: string[];
                              }>("/recovery/generate", {
                                method: "POST",
                                body: {},
                              });
                              if (result.data) setCodes(result.data.codes);
                              return result;
                            })
                          }
                        >
                          {text(
                            locale,
                            "Generate recovery codes",
                            "生成恢复码",
                          )}
                        </Button>
                        {codes.length ? (
                          <>
                            <textarea
                              className="min-h-10.5 w-full rounded-[8px] bg-card p-[9px_12px] text-control text-foreground [border:1px_solid_var(--line)] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px]"
                              readOnly
                              rows={10}
                              value={codes.join("\n")}
                              aria-label={text(
                                locale,
                                "Recovery codes — save privately",
                                "恢复码，请妥善保存",
                              )}
                            />
                            <div className="mt-3.5 flex flex-wrap items-center gap-2">
                              <Button
                                variant="outline"
                                onClick={() => {
                                  const url = URL.createObjectURL(
                                    new Blob([codes.join("\n")], {
                                      type: "text/plain",
                                    }),
                                  );
                                  const a = document.createElement("a");
                                  a.href = url;
                                  a.download = "waho-recovery-codes.txt";
                                  a.click();
                                  setTimeout(
                                    () => URL.revokeObjectURL(url),
                                    1000,
                                  );
                                }}
                              >
                                {text(locale, "Download codes", "下载恢复码")}
                              </Button>
                              <Button
                                variant="ghost"
                                onClick={() => setCodes([])}
                              >
                                {text(locale, "Hide codes", "隐藏恢复码")}
                              </Button>
                            </div>
                          </>
                        ) : null}
                      </details>
                    </section>
                  </div>
                </section>
                <section
                  className={
                    "mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5" +
                    " " +
                    "[scroll-margin-top:100px] [&_h2]:m-[4px_0_18px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-[9px] [&_h2]:text-section-title"
                  }
                  id="devices"
                >
                  <h2>
                    <Monitor size={18} />
                    {text(locale, "Signed-in devices", "登录设备")}
                  </h2>
                  <p className="m-[-6px_0_20px] text-control leading-[1.7] text-muted-foreground">
                    {text(
                      locale,
                      "Review where you are signed in. Location is estimated from the network address.",
                      "查看登录设备；归属地根据网络地址估算。",
                    )}
                  </p>
                  {deviceError ? (
                    <p
                      role="status"
                      className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
                    >
                      {text(
                        locale,
                        "Devices could not be loaded.",
                        "设备列表暂不可用。",
                      )}
                      <Button
                        variant="ghost"
                        disabled={busy || deviceLoading}
                        onClick={() => void run(refreshDevices)}
                      >
                        {text(locale, "Retry", "重试")}
                      </Button>
                    </p>
                  ) : null}
                  {deviceLoading ? (
                    <p
                      className="text-control leading-[1.65] text-muted-foreground"
                      role="status"
                    >
                      {text(locale, "Loading devices…", "正在读取登录设备…")}
                    </p>
                  ) : null}
                  <ul className="m-[14px_0] grid gap-2 p-0 [list-style:none]">
                    {devices.map((device) => {
                      const agent = device.agent ?? "",
                        location = [
                          device.location?.city,
                          device.location?.region,
                          device.location?.country,
                        ]
                          .filter(Boolean)
                          .join(" · ");
                      const Mobile = /Android|iPhone|iPad/.test(agent)
                        ? Smartphone
                        : Monitor;
                      return (
                        <li
                          key={device.id}
                          className="flex min-w-0 items-center gap-3 rounded-[9px] bg-card p-[12px_14px] [border:1px_solid_var(--line)] [&_a]:min-w-0 [&_a]:[flex:1] [&_a]:[color:inherit] [&_a]:no-underline [&_button]:shrink-0 [&_small]:mt-[5px] [&_small]:block [&_small]:text-meta [&_small]:text-muted-foreground [&_strong]:block [&_strong]:text-control [&_strong]:wrap-anywhere [@media_(max-width:_600px)]:gap-[9px] [@media_(max-width:_600px)]:p-3"
                        >
                          <Mobile size={20} />
                          <div className="min-w-0 [flex:1] [&_small]:mt-1 [&_small]:block [&_small]:text-meta [&_small]:leading-[1.8] [&_small]:wrap-anywhere [&_small]:text-muted-foreground [&_strong]:flex [&_strong]:flex-wrap [&_strong]:items-center [&_strong]:gap-2 [&_strong]:text-control">
                            <strong>
                              {deviceName(agent, device.context?.model)}
                              {device.id === session.session.id ? (
                                <span className="rounded-[6px] p-[3px_7px] text-meta font-medium [color:#386a5d] [background:#eff7f3]">
                                  {text(locale, "This device", "当前设备")}
                                </span>
                              ) : null}
                            </strong>
                            <small>
                              {device.ip ||
                                text(locale, "IP unavailable", "IP 暂不可用")}
                              {location ? " · " + location : ""}
                              <br />
                              {text(locale, "Signed in · ", "登录于 · ")}
                              {date(device.createdAt)}
                              {device.updatedAt ? (
                                <>
                                  <br />
                                  {text(
                                    locale,
                                    "Last active · ",
                                    "最近活动 · ",
                                  )}
                                  {date(device.updatedAt)}
                                </>
                              ) : null}
                            </small>
                          </div>
                          {device.id !== session.session.id ? (
                            <Button
                              variant="ghost"
                              disabled={busy}
                              onClick={() =>
                                void run(async () => {
                                  const response = await fetch(
                                    "/api/account/devices",
                                    {
                                      method: "POST",
                                      headers: {
                                        "Content-Type": "application/json",
                                      },
                                      body: JSON.stringify({ id: device.id }),
                                    },
                                  );
                                  const result = await response.json();
                                  if (!response.ok)
                                    throw Error(
                                      result.code ??
                                        result.error ??
                                        "unavailable",
                                    );
                                  await refreshDevices();
                                })
                              }
                            >
                              {text(locale, "Sign out", "退出")}
                            </Button>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                  <Button
                    variant="outline"
                    disabled={busy || devices.length < 2}
                    onClick={() =>
                      void run(async () => {
                        const result = await authClient.revokeOtherSessions();
                        if (!result.error) await refreshDevices();
                        return result;
                      })
                    }
                  >
                    {text(locale, "Sign out other devices", "退出其他设备")}
                  </Button>
                </section>
              </div>
            </div>
          </>
        )}
      </main>
      <AppFooter />
    </>
  );
}
