"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Users, LockKeyhole, AlertTriangle } from "@/components/ui/icons";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { usePreferences } from "@/hooks/use-preferences";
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
      <main
        id="main-content"
        tabIndex={-1}
        className="saved-shell explorer-shell page-shell rr-block mx-auto w-full max-w-275 max-w-[1480px] flex-1 px-8 pt-9 pb-16 max-sm:px-4 max-sm:pt-6"
        data-telemetry-private
      >
        <div className="page-header mb-7 flex flex-wrap items-start justify-between gap-5">
          <div>
            <h1 className="m-0 text-page-title font-semibold">
              <Users size={22} />
              {t("Accounts & permissions", "账号与权限")}
            </h1>
            <p>
              {t(
                "Manage administrator roles for existing accounts.",
                "管理已有账号的管理员权限。",
              )}
            </p>
          </div>
          <Link href="/admin/rmp">
            {t("RMP reconciliation", "RMP 数据核对")}
          </Link>
        </div>
        {data?.development && (
          <aside
            className="mb-5 flex items-center gap-2.5 rounded-[10px] p-3.5 [color:#61440d] [background:#fff8e9] [border:1px_solid_#b27824] [&_p]:m-0 [&_svg]:shrink-0"
            role="status"
          >
            <AlertTriangle size={20} />
            <p>
              {t(
                "Development mode · changes apply only to development accounts.",
                "开发模式 · 修改仅作用于开发账号。",
              )}
            </p>
          </aside>
        )}
        {error === "forbidden" || (!access.loading && !access.admin) ? (
          <section className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] [&_h2]:m-[0_0_12px] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-section-title [&_h2]:font-semibold [@media_(max-width:_600px)]:p-3.5">
            <h2>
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
          </section>
        ) : (
          <>
            <form
              className="m-[20px_0] flex items-center gap-2 [&_>_:first-child]:min-w-0 [&_>_:first-child]:[flex:1] [@media_(max-width:_600px)]:flex-wrap [@media_(max-width:_600px)]:[&_>_:first-child]:[flex-basis:100%]"
              onSubmit={(event) => {
                event.preventDefault();
                setPage(1);
                setQuery(search.trim());
                setLoading(true);
                setRetry((n) => n + 1);
              }}
            >
              <SearchField
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t(
                  "Name, email or account ID",
                  "姓名、邮箱或账号 ID",
                )}
                aria-label={t("Find account", "查找账号")}
              />
              <Button type="submit">{t("Search", "搜索")}</Button>
              <Button type="button" variant="outline" onClick={reload}>
                {t("Refresh", "刷新")}
              </Button>
            </form>
            {notice && <p role="status">{notice}</p>}
            {loading ? (
              <p role="status">{t("Loading accounts…", "正在加载账号…")}</p>
            ) : error ? (
              <p role="alert">
                {t("Account data is unavailable.", "账号数据暂不可用。")}
              </p>
            ) : (
              data && (
                <>
                  <p className="m-[16px_0_8px] text-control text-muted-foreground">
                    {data.total} {t("accounts", "个账号")}
                  </p>
                  <div className="overflow-x-auto rounded-[10px] bg-card [border:1px_solid_var(--line)]">
                    <table className="w-full [border-collapse:collapse] text-left text-control [&_td]:p-3 [&_td]:[vertical-align:top] [&_td]:wrap-anywhere [&_td]:[border-top:1px_solid_var(--line)] [&_td_p]:m-[4px_0_0] [&_td_small]:mt-1 [&_td_small]:block [&_td_small]:text-meta [&_td_small]:text-muted-foreground [&_td_span]:block [&_th]:p-[10px_12px] [&_th]:text-meta [&_th]:whitespace-nowrap [&_th]:text-muted-foreground [&_th]:[background:var(--subtle-surface)] [@media_(max-width:_600px)]:min-w-132.5">
                      <thead>
                        <tr>
                          <th>{t("Account", "账号")}</th>
                          <th>{t("Email verified", "邮箱已验证")}</th>
                          <th>{t("Role", "权限")}</th>
                          <th>{t("Action", "操作")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.items.map((user) => (
                          <tr key={user.id}>
                            <td>
                              <strong>{user.name}</strong>
                              <span>{user.email}</span>
                              <small>{user.id}</small>
                            </td>
                            <td>
                              {user.verified ? t("Yes", "是") : t("No", "否")}
                            </td>
                            <td>
                              {user.admin
                                ? t("Administrator", "管理员")
                                : t("User", "用户")}
                            </td>
                            <td>
                              <Button
                                size="sm"
                                variant="outline"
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
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!data.items.length && (
                      <p className="m-0 p-5 text-control text-muted-foreground">
                        {t("No matching accounts.", "未找到匹配账号。")}
                      </p>
                    )}
                  </div>
                  <div className="m-[12px_0] flex flex-wrap items-center justify-end gap-3 text-meta [@media_(max-width:_600px)]:justify-between [@media_(max-width:_600px)]:gap-2 [@media_(max-width:_600px)]:[&_button]:h-auto [@media_(max-width:_600px)]:[&_button]:min-h-11 [@media_(max-width:_600px)]:[&_button]:min-w-0 [@media_(max-width:_600px)]:[&_button]:[flex:1] [@media_(max-width:_600px)]:[&_button]:whitespace-normal">
                    <Button
                      variant="outline"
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
                      variant="outline"
                      disabled={page * data.pageSize >= data.total}
                      onClick={() => {
                        setLoading(true);
                        setPage((n) => n + 1);
                      }}
                    >
                      {t("Next", "下一页")}
                    </Button>
                  </div>
                  <h2 className="m-[32px_0_12px] text-card-title font-semibold">
                    {t("Permission audit", "权限审计")}
                  </h2>
                  <div className="overflow-x-auto rounded-[10px] bg-card [border:1px_solid_var(--line)]">
                    <table className="w-full [border-collapse:collapse] text-left text-control [&_td]:p-3 [&_td]:[vertical-align:top] [&_td]:wrap-anywhere [&_td]:[border-top:1px_solid_var(--line)] [&_td_p]:m-[4px_0_0] [&_td_small]:mt-1 [&_td_small]:block [&_td_small]:text-meta [&_td_small]:text-muted-foreground [&_td_span]:block [&_th]:p-[10px_12px] [&_th]:text-meta [&_th]:whitespace-nowrap [&_th]:text-muted-foreground [&_th]:[background:var(--subtle-surface)] [@media_(max-width:_600px)]:min-w-132.5">
                      <thead>
                        <tr>
                          <th>{t("Time & account", "时间与账号")}</th>
                          <th>{t("Change", "变更")}</th>
                          <th>{t("Operator & reason", "操作者与理由")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.audit.map((item) => (
                          <tr key={item.id}>
                            <td>
                              <span>
                                {new Date(item.createdAt).toLocaleString(
                                  locale === "zh" ? "zh-CN" : "en-US",
                                )}
                              </span>
                              <small>{item.userId}</small>
                            </td>
                            <td>
                              {item.action === "grant"
                                ? t("Granted", "授予")
                                : t("Revoked", "撤销")}
                            </td>
                            <td>
                              <span>{item.actor}</span>
                              <p>{item.reason}</p>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!data.audit.length && (
                      <p className="m-0 p-5 text-control text-muted-foreground">
                        {t(
                          "No permission changes recorded.",
                          "尚无权限变更记录。",
                        )}
                      </p>
                    )}
                  </div>
                  <div className="m-[12px_0] flex flex-wrap items-center justify-end gap-3 text-meta [@media_(max-width:_600px)]:justify-between [@media_(max-width:_600px)]:gap-2 [@media_(max-width:_600px)]:[&_button]:h-auto [@media_(max-width:_600px)]:[&_button]:min-h-11 [@media_(max-width:_600px)]:[&_button]:min-w-0 [@media_(max-width:_600px)]:[&_button]:[flex:1] [@media_(max-width:_600px)]:[&_button]:whitespace-normal">
                    <Button
                      variant="outline"
                      disabled={auditPage === 1}
                      onClick={() => {
                        setLoading(true);
                        setAuditPage((n) => n - 1);
                      }}
                    >
                      {t("Previous audit page", "上一页审计")}
                    </Button>
                    <span>{auditPage}</span>
                    <Button
                      variant="outline"
                      disabled={data.audit.length < 25}
                      onClick={() => {
                        setLoading(true);
                        setAuditPage((n) => n + 1);
                      }}
                    >
                      {t("Next audit page", "下一页审计")}
                    </Button>
                  </div>
                </>
              )
            )}
          </>
        )}
        <WorkspaceDialog
          open={!!target && access.admin}
          onOpenChange={(open) => {
            if (!open && !saving) setTarget(null);
          }}
          title={
            target?.admin
              ? t("Revoke administrator", "撤销管理员权限")
              : t("Grant administrator", "授予管理员权限")
          }
          description={target ? `${target.name} · ${target.email}` : ""}
          closeLabel={t("Close", "关闭")}
        >
          <p className="course-credits preview-summary-label helper-text m-[0_0_16px] text-meta leading-[1.7] wrap-anywhere text-muted-foreground">
            {target?.id}
          </p>
          <label className="grid gap-2 text-control [&_textarea]:w-full [&_textarea]:[resize:vertical] [&_textarea]:rounded-[8px] [&_textarea]:bg-card [&_textarea]:p-2.5 [&_textarea]:text-foreground [&_textarea]:[border:1px_solid_var(--line)] [&_textarea:focus-visible]:[outline:2px_solid_var(--ring)] [&_textarea:focus-visible]:outline-offset-[2px]">
            {t("Reason", "理由")}
            <textarea
              value={reason}
              minLength={8}
              maxLength={500}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
            />
          </label>
          <p className="course-credits preview-summary-label helper-text text-meta leading-[1.7] wrap-anywhere text-muted-foreground">
            {t(
              "Record a reason of at least 8 characters. Revocations apply to the next request.",
              "请记录至少 8 个字符的理由。撤销将在下一次请求生效。",
            )}
          </p>
          {notice && <p role="alert">{notice}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              disabled={saving || reason.trim().length < 8}
              onClick={changeRole}
            >
              {saving
                ? t("Saving…", "正在保存…")
                : t("Confirm change", "确认修改")}
            </Button>
            <Button
              variant="outline"
              disabled={saving}
              onClick={() => setTarget(null)}
            >
              {t("Cancel", "取消")}
            </Button>
          </div>
        </WorkspaceDialog>
      </main>
      <AppFooter />
    </>
  );
}
