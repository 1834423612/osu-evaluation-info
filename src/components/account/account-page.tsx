"use client";
import { Input, Textarea } from "@/components/ui/input";
import { WorkspacePanel, StateNotice } from "@/components/ui/workspace-panel";
import { AppShell } from "@/components/layout/app-shell";

import { useActionNotice } from "@/hooks/use-action-notice";
import { confirmDiscard, DraftForm } from "@/components/forms/draft-guard";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LibraryKey } from "./library-key";
import { PageHeader } from "@/components/ui/page-header";
import { z } from "zod";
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
function AccountIndex({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const menu = useRef<HTMLElement>(null);
  useEffect(() => {
    const list = menu.current;
    if (!list) return;
    const entries = Array.from(
      list.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'),
    ).map((link) => ({
      link,
      section: document.getElementById(link.hash.slice(1)),
    }));
    let frame = 0;
    function readPosition() {
      frame = 0;
      if (!list) return;
      const small = getComputedStyle(list).display === "flex";
      const menuBox = list.getBoundingClientRect();
      const atEnd =
        window.scrollY > 0 &&
        window.scrollY + window.innerHeight >=
          document.documentElement.scrollHeight - 2;
      const threshold = small ? menuBox.bottom + 30 : menuBox.top + 24;
      const current =
        entries.findLast(
          ({ section }) =>
            section &&
            (atEnd || section.getBoundingClientRect().top <= threshold),
        ) ?? entries[0];
      if (!current || current.link.hasAttribute("aria-current")) return;
      entries.forEach(({ link }) => link.removeAttribute("aria-current"));
      current.link.setAttribute("aria-current", "location");
      if (small && !list.contains(document.activeElement)) {
        const box = current.link.getBoundingClientRect(),
          container = list.getBoundingClientRect();
        if (box.left < container.left || box.right > container.right)
          list.scrollLeft += box.left - container.left - 12;
      }
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(readPosition);
    }
    // The signed-in sections may mount after the browser tried the deep link.
    const initial = entries.find(({ link }) => link.hash === location.hash);
    if (initial && !window.scrollY) initial.section?.scrollIntoView();
    readPosition();
    const observer = new ResizeObserver(schedule);
    entries.forEach(({ section }) => {
      if (section) observer.observe(section);
    });
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <nav
      ref={menu}
      aria-label={label}
      className="sticky top-[var(--app-header-height)] z-10 flex min-w-0 [scrollbar-width:thin] gap-4 overflow-x-auto overscroll-x-contain border-b border-border bg-background md:top-24 md:grid md:gap-0 md:overflow-visible md:border-b-0 [&_a]:flex [&_a]:min-h-12 [&_a]:items-center [&_a]:gap-2 [&_a]:border-b-2 [&_a]:border-transparent [&_a]:text-control [&_a]:font-medium [&_a]:whitespace-nowrap [&_a]:text-muted-foreground md:[&_a]:border-b-0 md:[&_a]:border-l-[3px] md:[&_a]:pl-3 [&_a:hover]:text-primary [&_a:nth-child(5)]:ml-2 md:[&_a:nth-child(5)]:mt-5 md:[&_a:nth-child(5)]:ml-0 [&_a[aria-current]]:border-primary [&_a[aria-current]]:font-semibold [&_a[aria-current]]:text-primary md:[&_a[aria-current]]:bg-[#f6eae4]"
    >
      {children}
    </nav>
  );
}
export function AccountPage() {
  const { data: session } = authClient.useSession();
  useEffect(() => {
    if (!session?.user.id) return;
    const id = z
      .uuid()
      .safeParse(new URLSearchParams(location.search).get("planShare"));
    if (id.success) location.replace("/planning/share/" + id.data);
  }, [session?.user.id]);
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
      <AppShell
        width="form"
        className="saved-shell explorer-shell"
        data-telemetry-private
      >
        {notice ? <StateNotice>{notice}</StateNotice> : null}
        {view === "loading" ? (
          <div
            className="p-[32px_12px] text-center text-muted-foreground"
            role="status"
          >
            {text(locale, "Loading your space…", "正在打开你的空间…")}
          </div>
        ) : view === "unavailable" ? (
          <WorkspacePanel>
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
          </WorkspacePanel>
        ) : !session ? (
          <AuthEntry
            locale={locale}
            emailEnabled={status?.email ?? false}
            onSignedIn={refetch}
          />
        ) : (
          <>
            {status && !status.enabled ? (
              <WorkspacePanel role="status">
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
              </WorkspacePanel>
            ) : null}
            <div className="relative isolate -mx-4 flex min-w-0 items-center gap-3 overflow-hidden bg-[#2d273b] px-4 py-5 text-[#fffaf1] sm:mx-0 sm:gap-5 sm:px-7 sm:py-7">
              <span
                className="grid size-12 shrink-0 place-items-center rounded-full border-2 border-[#fff1cf] bg-[#9adbc7] text-section-title font-bold text-[#243137] ring-1 ring-[#9adbc7] sm:size-16 sm:text-page-title"
                aria-hidden
              >
                {Array.from(session.user.name || "W")[0].toUpperCase()}
              </span>
              <PageHeader
                className="mb-0! min-w-0 flex-1 [&_h1]:wrap-anywhere [&_p]:break-all [&_p]:text-[#e7dfde] max-sm:[&_p]:text-meta"
                title={session.user.name}
                description={session.user.email}
              />
              <LibraryKey className="pointer-events-none -my-14 hidden w-52 shrink-0 lg:block" />
              <Button
                variant="ghost"
                title={text(locale, "Sign out", "退出登录")}
                aria-label={text(locale, "Sign out", "退出登录")}
                className="min-h-11 text-[#ffebce] hover:bg-white/10 hover:text-white focus-visible:outline-[#ffdf9b] max-sm:size-11 max-sm:px-0!"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    if (!(await confirmDiscard())) return;
                    const result = await authClient.signOut();
                    if (!result.error) await refetch();
                    return result;
                  })
                }
              >
                <LogOut size={17} />
                <span className="max-sm:sr-only">
                  {text(locale, "Sign out", "退出登录")}
                </span>
              </Button>
            </div>
            <div className="items-start md:mt-7 md:grid md:grid-cols-[11.5rem_minmax(0,1fr)] md:gap-8 lg:gap-12">
              <AccountIndex
                label={text(locale, "Account sections", "账号设置")}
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
              </AccountIndex>
              <div className="min-w-0 max-md:pt-5">
                <section
                  className="mb-7 scroll-mt-16 md:scroll-mt-0 [&_h2]:mb-4 [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2"
                  id="profile"
                >
                  <h2>
                    <UserRound size={18} />
                    {text(locale, "Profile", "个人资料")}
                  </h2>
                  <DraftForm
                    className="flex flex-wrap items-end gap-3"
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
                    <div className="min-w-0 flex-1 basis-40 [&_label]:grid [&_label]:gap-2 [&_label]:font-medium">
                      <label>
                        {text(locale, "Display name", "昵称")}
                        <Input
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
                      className="min-h-11"
                      disabled={
                        busy ||
                        !profileName.trim() ||
                        profileName.trim() === session.user.name
                      }
                    >
                      {text(locale, "Save changes", "保存更改")}
                    </Button>
                  </DraftForm>
                </section>
                {status?.profile ? (
                  <InstitutionalProfile
                    key={session.user.id}
                    locale={locale}
                    user={session.user}
                  />
                ) : (
                  <WorkspacePanel>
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
                  </WorkspacePanel>
                )}
                <div
                  id="sync"
                  className="scroll-mt-16 md:scroll-mt-0 [&_h2]:mb-4 [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2"
                >
                  {session.user.emailVerified ? (
                    <SyncPanel
                      key={session.user.id}
                      accountId={session.user.id}
                      locale={locale}
                    />
                  ) : (
                    <p>
                      {text(
                        locale,
                        "Verify your email to sync this device.",
                        "验证邮箱后即可同步此设备。",
                      )}
                    </p>
                  )}
                  <DevelopmentAccount
                    account={session.user.id}
                    locale={locale}
                  />
                </div>
                <section
                  id="security"
                  className="scroll-mt-16 border-t-2 border-[#493949] pt-5 md:scroll-mt-0 [&_h2]:mb-4 [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2"
                >
                  <h2>
                    <ShieldCheck size={18} />
                    {text(locale, "Sign-in & security", "登录与安全")}
                  </h2>
                  <div className="grid min-w-0">
                    <WorkspacePanel className="border-0 pt-0!">
                      <h3 className="mb-2 flex items-center gap-2 text-card-title">
                        <Fingerprint size={18} />
                        {text(locale, "Passkeys", "通行密钥")}
                      </h3>
                      <p className="mb-4 text-control leading-[1.7] text-muted-foreground">
                        {text(
                          locale,
                          "Use your fingerprint, face or security key to sign in.",
                          "使用指纹、面容或安全密钥，登录。",
                        )}
                      </p>
                      <ul className="m-[14px_0] grid gap-2 p-0 [list-style:none]">
                        {keys.map((key) => (
                          <li
                            className="flex min-w-0 items-center gap-3 border-t border-border py-3 first:border-t-0 [&>svg]:shrink-0 [&>svg]:text-muted-foreground"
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
                        <StateNotice>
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
                        </StateNotice>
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
                          <Input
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
                    </WorkspacePanel>
                    <WorkspacePanel>
                      <h3 className="mb-2 flex items-center gap-2 text-card-title">
                        <KeyRound size={18} />
                        {text(locale, "Password", "登录密码")}
                      </h3>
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
                            <Input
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
                            <Input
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
                      <details className="filter-match-count mt-5 border-t border-border pt-2 text-control text-muted-foreground [&_summary]:min-h-11 [&_summary]:cursor-pointer [&_summary]:py-3 [&_summary]:font-medium [&_summary]:text-foreground">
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
                            <Textarea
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
                    </WorkspacePanel>
                  </div>
                </section>
                <section
                  className="scroll-mt-16 border-t-2 border-[#493949] pt-5 md:scroll-mt-0 [&_h2]:mb-3 [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2"
                  id="devices"
                >
                  <h2>
                    <Monitor size={18} />
                    {text(locale, "Signed-in devices", "登录设备")}
                  </h2>
                  <p className="mb-4 text-control leading-[1.7] text-muted-foreground">
                    {text(
                      locale,
                      "Review where you are signed in. Location is estimated from the network address.",
                      "登录设备的位置根据网络地址估算。",
                    )}
                  </p>
                  {deviceError ? (
                    <StateNotice>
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
                    </StateNotice>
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
                          className="flex min-w-0 items-center gap-3 border-t border-border py-3 first:border-t-0 [&>svg]:shrink-0 [&>svg]:text-muted-foreground"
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
      </AppShell>
      <AppFooter />
    </>
  );
}
