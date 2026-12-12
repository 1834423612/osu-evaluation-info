"use client";
import { AdminHeading, AdminSearch } from "./admin-tools";
import { WorkspacePanel } from "@/components/ui/workspace-panel";
import { AppShell } from "@/components/layout/app-shell";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LockKeyhole, AlertTriangle, Iconify } from "@/components/ui/icons";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableCell,
  TableHead,
} from "@/components/ui/table";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { usePreferences } from "@/hooks/use-preferences";
import { isDevSandbox } from "@/lib/development/sandbox";
import { useAdminAccess, refreshAdminAccess } from "@/hooks/use-admin-access";
type User = {
  id: string;
  name: string;
  email: string;
  verified: boolean;
  admin: boolean;
  createdAt: string;
};
type Audit = {
  id: string;
  userId: string;
  action: string;
  actor: string;
  reason: string;
  createdAt: string;
};
type Data = {
  items: User[];
  page: number;
  total: number;
  pageSize: number;
  audit: Audit[];
  development: boolean;
};
export function AdminUsersPage() {
  const access = useAdminAccess();
  const { locale } = usePreferences();
  const t = (en: string, zh: string) => (locale === "zh" ? zh : en);
  const [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(1),
    [auditPage, setAuditPage] = useState(1),
    [retry, setRetry] = useState(0),
    [data, setData] = useState<Data | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [target, setTarget] = useState<User | null>(null),
    [reason, setReason] = useState(""),
    [saving, setSaving] = useState(false),
    [notice, setNotice] = useState("");
  useEffect(() => {
    const c = new AbortController();
    fetch(
      "/api/admin/users?" +
        new URLSearchParams({
          search: query,
          page: String(page),
          auditPage: String(auditPage),
        }),
      { signal: c.signal, cache: "no-store" },
    )
      .then(async (r) => {
        const result = await r.json();
        if (!r.ok) throw Error(result.error ?? "unavailable");
        return result;
      })
      .then((value) => {
        if (!c.signal.aborted) {
          setData(value);
          setError("");
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          setError(e.message);
          setData(null);
        }
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [query, page, auditPage, retry, access.admin]);
  const reload = () => {
    setLoading(true);
    setRetry((n) => n + 1);
  };
  async function changeRole() {
    if (!target) return;
    setSaving(true);
    setNotice("");
    try {
      const r = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: target.id,
          action: target.admin ? "revoke" : "grant",
          reason,
        }),
      });
      const result = await r.json();
      if (!r.ok) throw Error(result.error ?? "unavailable");
      setTarget(null);
      setReason("");
      setNotice(t("Permissions updated.", "权限已更新。"));
      refreshAdminAccess();
      reload();
    } catch (e) {
      setNotice(
        e instanceof Error && e.message === "last_admin"
          ? t(
              "The final administrator must remain authorized.",
              "必须保留至少一名管理员。",
            )
          : e instanceof Error && e.message === "email_unverified"
            ? t(
                "Verify the account email before granting administrator access.",
                "请先验证账号邮箱，再授予管理员权限。",
              )
            : t(
                "Permission change failed. Check access and try again.",
                "权限修改失败，请检查权限后重试。",
              ),
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <AppHeader active="rmp" />
      <AppShell
        className="saved-shell explorer-shell rr-block"
        data-telemetry-private
      >
        <AdminHeading
          section="users"
          title={t("Accounts & permissions", "账号与权限")}
          description={t(
            "Manage administrator roles for existing accounts.",
            "管理已有账号的管理员权限。",
          )}
          actions={
            <Link href="/admin/rmp">
              {t("RMP reconciliation", "RMP 数据核对")}
              <Iconify iconify="lucide:arrow-up-right" size={15} />
            </Link>
          }
        />
        {data && (data.development || isDevSandbox()) && (
          <aside
            className="mb-5 flex items-center gap-2.5 border-l-[3px] border-[#d99b35] bg-[#fff0cd] px-3 py-2 text-meta text-[#704611]"
            role="status"
          >
            <AlertTriangle className="shrink-0" size={16} />
            <p>
              {t(
                "Development mode · changes apply only to development accounts.",
                "开发模式 · 修改仅作用于开发账号。",
              )}
            </p>
          </aside>
        )}
        {error === "forbidden" || (!access.loading && !access.admin) ? (
          <WorkspacePanel>
            <h2 className="flex items-center gap-2 text-section-title font-semibold">
              <LockKeyhole size={18} />
              {t("Administrator access required", "需要管理员权限")}
            </h2>
            <p>
              {t(
                "Sign in with a verified administrator account. Permission changes apply to your current session.",
                "请使用已验证的管理员账号登录。权限变更会应用于当前会话。",
              )}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <Link href="/account">{t("Account", "账号")}</Link>
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  access.refresh();
                  reload();
                }}
              >
                {t("Check access", "检查权限")}
              </Button>
            </div>
          </WorkspacePanel>
        ) : (
          <section>
            <form
              role="search"
              className="mb-3 flex items-center justify-between gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                setPage(1);
                setQuery(search.trim());
                setLoading(true);
                setRetry((n) => n + 1);
              }}
            >
              <AdminSearch
                className="w-full max-w-2xl pr-1"
                locale={locale}
                value={search}
                onChange={setSearch}
                onClear={() => {
                  if (query) {
                    setQuery("");
                    setPage(1);
                    setLoading(true);
                  }
                }}
                label={t("Find account", "查找账号")}
                placeholder={t("Name, email or ID", "姓名、邮箱或账号 ID")}
              >
                <Button
                  type="submit"
                  size="sm"
                  className="bg-[#513c7e] hover:bg-[#402c67] max-sm:size-9 max-sm:px-0!"
                >
                  <span className="max-sm:sr-only">{t("Search", "搜索")}</span>
                  <Iconify iconify="lucide:arrow-right" size={16} />
                </Button>
              </AdminSearch>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={t("Refresh", "刷新")}
                onClick={reload}
              >
                <Iconify iconify="lucide:refresh-cw" size={16} />
                <span className="max-sm:sr-only">{t("Refresh", "刷新")}</span>
              </Button>
            </form>
            {notice && !target && (
              <p
                role="status"
                className="mb-2 flex items-center gap-1.5 text-control text-[#166050]"
              >
                <Iconify iconify="lucide:check" size={16} />
                {notice}
              </p>
            )}
            {loading ? (
              <p role="status">{t("Loading accounts…", "正在加载账号…")}</p>
            ) : error ? (
              <p role="alert">
                {t("Account data is unavailable.", "账号数据暂不可用。")}
              </p>
            ) : (
              data && (
                <div className="grid min-w-0 gap-x-8 gap-y-5 xl:grid-cols-[minmax(0,1fr)_minmax(19rem,27%)]">
                  <section
                    className="min-w-0"
                    aria-label={t("Accounts", "账号")}
                  >
                    <h2 className="mt-1 mb-2 flex items-center gap-2 text-card-title font-semibold">
                      <Iconify
                        iconify="lucide:users"
                        size={18}
                        className="text-[#624f87]"
                      />
                      {data.total}{" "}
                      {t(data.total === 1 ? "account" : "accounts", "个账号")}
                      {query && (
                        <span className="text-meta font-normal wrap-anywhere text-muted-foreground">
                          {t("Matching", "匹配")} “{query}”
                        </span>
                      )}
                    </h2>
                    <Table
                      containerClassName="rounded-none border-0 border-y bg-transparent"
                      className="max-md:block [&_td]:align-middle [&_td]:wrap-anywhere max-md:[&_td]:p-0"
                    >
                      <TableHeader className="max-md:sr-only">
                        <TableRow>
                          <TableHead>{t("Account", "账号")}</TableHead>
                          <TableHead>
                            {t("Email verified", "邮箱已验证")}
                          </TableHead>
                          <TableHead>{t("Role", "权限")}</TableHead>
                          <TableHead className="text-right">
                            {t("Action", "操作")}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="max-md:block">
                        {data.items.map((user) => (
                          <TableRow
                            key={user.id}
                            className="max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:items-center max-md:gap-x-2 max-md:gap-y-1 max-md:py-3"
                          >
                            <TableCell className="max-md:col-span-full">
                              <strong className="text-control font-semibold">
                                {user.name}
                              </strong>
                              <span className="block text-meta">
                                {user.email}
                              </span>
                              <small className="block text-meta text-muted-foreground">
                                {user.id}
                              </small>
                            </TableCell>
                            <TableCell className="text-meta max-md:col-start-1">
                              <span
                                className="inline-flex items-center gap-1 data-[verified=false]:text-[#8b4a09] data-[verified=true]:text-[#156051]"
                                data-verified={user.verified}
                              >
                                <Iconify
                                  iconify={
                                    user.verified
                                      ? "lucide:badge-check"
                                      : "lucide:alert-triangle"
                                  }
                                  size={15}
                                  className="shrink-0"
                                />
                                {user.verified
                                  ? t("Verified", "已验证")
                                  : t("Unverified", "未验证")}
                              </span>
                            </TableCell>
                            <TableCell className="text-meta max-md:col-start-1">
                              <span
                                className="inline-flex items-center gap-1 data-[admin=true]:font-semibold data-[admin=true]:text-[#5a3d86]"
                                data-admin={user.admin}
                              >
                                <Iconify
                                  iconify={
                                    user.admin
                                      ? "lucide:shield-check"
                                      : "lucide:user-round"
                                  }
                                  size={15}
                                  className="shrink-0"
                                />
                                {user.admin
                                  ? t("Administrator", "管理员")
                                  : t("User", "用户")}
                              </span>
                            </TableCell>
                            <TableCell className="text-right max-md:col-start-2 max-md:row-span-2 max-md:row-start-2">
                              <Button
                                size="sm"
                                variant="ghost"
                                className={
                                  user.admin
                                    ? "text-primary hover:text-primary"
                                    : "text-[#493778]"
                                }
                                disabled={!user.verified && !user.admin}
                                onClick={() => {
                                  setTarget(user);
                                  setReason("");
                                  setNotice("");
                                }}
                              >
                                {user.admin
                                  ? t("Revoke admin", "撤销管理员")
                                  : t("Grant admin", "授予管理员")}
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    {!data.items.length && (
                      <p className="m-0 p-5 text-control text-muted-foreground">
                        {t("No matching accounts.", "未找到匹配账号。")}
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap items-center justify-end gap-3 text-control tabular-nums">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={page === 1}
                        onClick={() => {
                          setLoading(true);
                          setPage((n) => n - 1);
                        }}
                      >
                        {t("Previous", "上一页")}
                      </Button>
                      <span>
                        {page} /{" "}
                        {Math.max(1, Math.ceil(data.total / data.pageSize))}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={page * data.pageSize >= data.total}
                        onClick={() => {
                          setLoading(true);
                          setPage((n) => n + 1);
                        }}
                      >
                        {t("Next", "下一页")}
                      </Button>
                    </div>
                  </section>
                  <section className="min-w-0 border-border max-xl:border-t max-xl:pt-4 xl:border-l xl:pl-6">
                    <h2 className="mt-1 mb-3 flex items-center gap-2 text-card-title font-semibold">
                      <Iconify
                        iconify="lucide:history"
                        size={18}
                        className="text-[#624f87]"
                      />
                      {t("Permission audit", "权限审计")}
                    </h2>
                    <ol className="ml-1 border-l border-[#c6b7d9] pl-4">
                      {data.audit.map((item) => (
                        <li
                          key={item.id}
                          className="relative min-w-0 pb-5 text-meta wrap-anywhere"
                        >
                          <span
                            aria-hidden
                            className="absolute top-1 -left-[1.34rem] size-2.5 rounded-full bg-primary data-[grant=true]:bg-[#157063]"
                            data-grant={item.action === "grant"}
                          />
                          <time
                            className="block text-muted-foreground tabular-nums"
                            dateTime={item.createdAt}
                          >
                            {new Date(item.createdAt).toLocaleString(
                              locale === "zh" ? "zh-CN" : "en-US",
                            )}
                          </time>
                          <strong
                            className="font-semibold text-primary data-[grant=true]:text-[#156051]"
                            data-grant={item.action === "grant"}
                          >
                            {item.action === "grant"
                              ? t("Granted", "授予")
                              : t("Revoked", "撤销")}
                          </strong>{" "}
                          {item.userId}
                          <p className="my-1 text-control">{item.reason}</p>
                          <span className="text-muted-foreground">
                            {t("Operator", "操作者")} · {item.actor}
                          </span>
                        </li>
                      ))}
                    </ol>
                    {!data.audit.length && (
                      <p className="m-0 p-5 text-control text-muted-foreground">
                        {t(
                          "No permission changes recorded.",
                          "尚无权限变更记录。",
                        )}
                      </p>
                    )}
                    <div className="mt-2 flex items-center justify-between gap-1 text-meta">
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={t("Previous audit page", "上一页审计")}
                        disabled={auditPage === 1}
                        onClick={() => {
                          setLoading(true);
                          setAuditPage((n) => n - 1);
                        }}
                      >
                        <Iconify iconify="lucide:chevron-left" size={15} />
                        {t("Previous", "上一页")}
                      </Button>
                      <span>{auditPage}</span>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={t("Next audit page", "下一页审计")}
                        disabled={data.audit.length < 25}
                        onClick={() => {
                          setLoading(true);
                          setAuditPage((n) => n + 1);
                        }}
                      >
                        {t("Next", "下一页")}
                        <Iconify iconify="lucide:chevron-right" size={15} />
                      </Button>
                    </div>
                  </section>
                </div>
              )
            )}
          </section>
        )}
        <WorkspaceDialog
          open={!!target && access.admin}
          onOpenChange={(open) => {
            if (!open && !saving) {
              setTarget(null);
              setNotice("");
            }
          }}
          title={
            target?.admin
              ? t("Revoke administrator", "撤销管理员权限")
              : t("Grant administrator", "授予管理员权限")
          }
          description={target ? `${target.name} · ${target.email}` : ""}
          closeLabel={t("Close", "关闭")}
        >
          <p className="mb-3 text-meta wrap-anywhere text-muted-foreground">
            {target?.id}
          </p>
          <label className="grid gap-2 text-control font-medium">
            {t("Reason", "理由")}
            <Textarea
              className="border-[#9b8ca8] font-normal"
              placeholder={t(
                "Why should this permission change?",
                "请说明权限变更原因",
              )}
              value={reason}
              minLength={8}
              maxLength={500}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
            />
          </label>
          <p className="mt-2 text-meta text-muted-foreground">
            {t(
              "Record a reason of at least 8 characters. Revocations apply to the next request.",
              "请记录至少 8 个字符的理由。撤销将在下一次请求生效。",
            )}
          </p>
          {notice && <p role="alert">{notice}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              disabled={saving || reason.trim().length < 8}
              variant={target?.admin ? "destructive" : "default"}
              onClick={changeRole}
            >
              {saving
                ? t("Saving…", "正在保存…")
                : t("Confirm change", "确认修改")}
            </Button>
            <Button
              variant="outline"
              disabled={saving}
              onClick={() => {
                setTarget(null);
                setNotice("");
              }}
            >
              {t("Cancel", "取消")}
            </Button>
          </div>
        </WorkspaceDialog>
      </AppShell>
      <AppFooter />
    </>
  );
}
