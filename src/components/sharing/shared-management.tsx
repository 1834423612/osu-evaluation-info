"use client";
import { flushSync } from "react-dom";
import { authenticatedAccount } from "@/lib/saved/scope";
import { ShareLinkField, copyShareField } from "./share-link-field";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useActionNotice } from "@/hooks/use-action-notice";
import { authClient } from "@/lib/auth/client";
import { useEffect, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { text, type Locale } from "@/lib/i18n";
import {
  readShareLinks,
  rememberShare,
  shareLink,
  sharingDate,
} from "@/lib/saved/share-links";
type Row = {
  id: string;
  title: string;
  visibility: "public" | "link";
  expires_at: string | null;
  revoked_at: string | null;
  code: string | null;
  code_expires_at: string | null;
  previews: number;
  opens: number;
  imports: number;
};
async function readManagedShares() {
  const response = await fetch("/api/shares", { cache: "no-store" });
  if (!response.ok) throw Error();
  const { shares } = await response.json();
  if (!Array.isArray(shares)) throw Error();
  return { rows: shares as Row[], checkedAt: Date.now() };
}

export function SharedManagement({ locale }: { locale: Locale }) {
  const { data: session, isPending } = authClient.useSession();
  if (isPending) return null;
  return (
    <SharedManagementBody key={session?.user.id ?? "guest"} locale={locale} />
  );
}
function SharedManagementBody({ locale }: { locale: Locale }) {
  const field = useRef<HTMLInputElement>(null);
  const linkRequest = useRef(0);
  const latestRequest = useRef(0);
  const [filter, setFilter] = useState<"active" | "all">("active");
  const [now, setNow] = useState(() => Date.now());
  const [manualUrl, setManualUrl] = useState("");
  const [open, setOpen] = useState(false),
    [rows, setRows] = useState<Row[] | null>(null),
    [loadFailed, setLoadFailed] = useState(false),
    [loading, setLoading] = useState(false),
    [notice, setNotice] = useActionNotice(),
    [pending, setPending] = useState<{
      row: Row;
      action: "revoke" | "rotate";
    } | null>(null),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [open]);
  async function load(clearNotice = true) {
    const request = ++latestRequest.current;
    setLoading(true);
    if (clearNotice) setNotice("");
    try {
      const result = await readManagedShares();
      if (request !== latestRequest.current) return;
      setNow(result.checkedAt);
      setRows(result.rows);
      setLoadFailed(false);
    } catch {
      if (request !== latestRequest.current) return;
      setLoadFailed(true);
      setNotice(
        text(locale, "Sharing service unavailable.", "分享服务暂不可用。"),
      );
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }
  async function change() {
    if (!pending) return;
    const request = ++linkRequest.current;
    const account = authenticatedAccount();
    setBusy(true);
    try {
      const local = readShareLinks().find((x) => x.id === pending.row.id),
        r = await fetch("/api/shares/" + pending.row.id, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: pending.action,
            management: local?.management,
          }),
        });
      if (!r.ok) throw Error();
      const data = await r.json();
      if (authenticatedAccount() !== account) return;
      if (pending.action === "rotate") {
        const url = shareLink(location.origin, pending.row.id, data.capability);
        rememberShare({
          id: pending.row.id,
          url,
          management: local?.management ?? "",
          title: pending.row.title,
          expiresAt: pending.row.expires_at,
        });
        if (request !== linkRequest.current) return;
        flushSync(() => {
          setManualUrl(url);
          setPending(null);
        });
        await copyShareField(field.current, locale);
      } else {
        setManualUrl("");
        setPending(null);
        setNotice(text(locale, "Share revoked", "分享已撤销"));
      }
      await load(false);
    } catch {
      setNotice(
        text(locale, "Could not change this share.", "未能修改此分享。"),
      );
    } finally {
      setBusy(false);
    }
  }
  async function copy(row: Row) {
    const request = ++linkRequest.current;
    const account = authenticatedAccount();
    try {
      const local = readShareLinks().find((x) => x.id === row.id);
      let url = shareLink(location.origin, row.id);
      if (row.visibility === "link") {
        const response = await fetch("/api/shares/" + row.id, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "copy",
            management: local?.management,
          }),
        });
        const data = await response.json();
        if (
          authenticatedAccount() !== account ||
          request !== linkRequest.current
        )
          return;
        if (!response.ok) {
          if (data.error === "replace_link" && local?.url) url = local.url;
          else throw Error();
        } else url = shareLink(location.origin, row.id, data.capability);
        rememberShare({
          id: row.id,
          url,
          management: local?.management ?? "",
          title: row.title,
          expiresAt: row.expires_at,
        });
      }
      if (request !== linkRequest.current) return;
      flushSync(() => setManualUrl(url));
      await copyShareField(field.current, locale);
    } catch {
      setNotice(
        text(
          locale,
          "Could not copy this share. Refresh or replace its link.",
          "未能复制此分享，请刷新或更换链接。",
        ),
      );
    }
  }
  const visibleRows = rows?.filter(
    (row) =>
      filter === "all" ||
      (!row.revoked_at &&
        (!row.expires_at || Date.parse(row.expires_at) > now)),
  );
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setOpen(true);
          setPending(null);
          setManualUrl("");
          void load();
        }}
      >
        <Iconify iconify="lucide:link2" size={14} />
        {text(locale, "Shared links", "已分享链接")}
      </Button>
      <WorkspaceDialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          if (!value) {
            linkRequest.current++;
            setPending(null);
          }
        }}
        title={
          pending
            ? text(
                locale,
                pending.action === "rotate"
                  ? "Replace this link?"
                  : "Revoke this share?",
                pending.action === "rotate" ? "更换此链接？" : "撤销此分享？",
              )
            : text(locale, "Shared collections", "已分享的清单")
        }
        description={
          pending
            ? text(
                locale,
                "Existing links will stop working.",
                "现有链接将立即失效。",
              )
            : text(locale, "Links, expiry and usage", "链接、有效期与使用情况")
        }
        closeLabel={text(locale, "Close", "关闭")}
      >
        <div className="grid gap-4.5 text-foreground [&_>_p]:m-0 [&_>_p]:text-meta [&_>_p]:leading-[1.7] [&_>_ul]:m-0 [&_>_ul]:grid [&_>_ul]:gap-3 [&_>_ul]:p-0 [&_>_ul]:[list-style:none] [&_>_ul_>_li]:grid [&_>_ul_>_li]:items-start [&_>_ul_>_li]:gap-3 [&_>_ul_>_li]:rounded-[12px] [&_>_ul_>_li]:bg-card [&_>_ul_>_li]:p-4 [&_>_ul_>_li]:[border:1px_solid_var(--line)] max-[600px]:[&_>_ul_>_li]:p-3.5 [&_input]:min-w-0 [&_li_>_div:first-child]:grid [&_li_>_div:first-child]:grid-cols-[minmax(0,_1fr)_auto] [&_li_>_div:first-child]:items-start [&_li_>_div:first-child]:gap-[6px_12px] [&_li_>_div:last-child]:flex [&_li_>_div:last-child]:flex-wrap [&_li_>_div:last-child]:gap-[7px] max-[600px]:[&_li_>_div:last-child_button]:text-meta [&_li_>_div:nth-child(2)]:pb-3 [&_li_>_div:nth-child(2)]:text-meta [&_li_>_div:nth-child(2)]:[border-bottom:1px_solid_var(--line)] [&_li_small]:col-[1/-1] [&_li_small]:mt-0 [&_li_small]:text-meta [&_li_small]:text-muted-foreground [&_li_strong]:text-control [&_li_strong]:leading-[1.5] [&_li_strong]:wrap-anywhere">
          {!pending && rows && (
            <div className="grid grid-cols-[repeat(3,_minmax(0,_1fr))] rounded-[12px] p-[15px_0] [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [&_span]:grid [&_span]:[justify-items:center] [&_span]:gap-[5px] [&_span]:text-meta [&_span]:text-muted-foreground [&_span_+_span]:[border-left:1px_solid_var(--line)] [&_strong]:text-section-title [&_strong]:font-semibold [&_strong]:text-foreground [&_strong]:tabular-nums max-[600px]:[&_strong]:text-section-title">
              <span>
                <strong>
                  {
                    rows.filter(
                      (row) =>
                        !row.revoked_at &&
                        (!row.expires_at || Date.parse(row.expires_at) > now),
                    ).length
                  }
                </strong>
                {text(locale, "Active links", "有效分享")}
              </span>
              <span>
                <strong>{rows.reduce((sum, row) => sum + row.opens, 0)}</strong>
                {text(locale, "Opens", "访问")}
              </span>
              <span>
                <strong>
                  {rows.reduce((sum, row) => sum + row.imports, 0)}
                </strong>
                {text(locale, "Saved by others", "转存")}
              </span>
            </div>
          )}
          {notice ? (
            <p
              role="status"
              className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
            >
              {notice}
            </p>
          ) : null}
          {pending ? (
            <>
              <p>{pending.row.title}</p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => setPending(null)}
                >
                  {text(locale, "Cancel", "取消")}
                </Button>
                <Button disabled={busy} onClick={() => void change()}>
                  {text(locale, "Confirm", "确认")}
                </Button>
              </div>
            </>
          ) : (
            <>
              {loadFailed && (
                <p
                  role="alert"
                  className="rounded-lg border bg-muted p-3 text-control"
                >
                  {rows
                    ? text(
                        locale,
                        "Refresh failed. Showing the last loaded links.",
                        "刷新失败，当前显示上次读取的分享链接。",
                      )
                    : text(
                        locale,
                        "Shared links could not be loaded. Refresh to try again.",
                        "无法读取分享链接，请刷新重试。",
                      )}
                </p>
              )}
              {manualUrl ? (
                <div className="flex items-center gap-2">
                  <ShareLinkField
                    ref={field}
                    value={manualUrl}
                    label={text(
                      locale,
                      "Select and copy this link",
                      "请选择并复制此链接",
                    )}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void copyShareField(field.current, locale)}
                  >
                    {text(locale, "Copy link", "复制链接")}
                  </Button>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-2 [&_>_button:first-child]:[order:1] [&_>_button:first-child]:ml-auto">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void load()}
                  disabled={loading}
                >
                  <Iconify iconify="lucide:refresh-cw" size={13} />
                  {text(locale, "Refresh", "刷新")}
                </Button>
                {rows && (
                  <ToggleGroup
                    type="single"
                    value={filter}
                    onValueChange={(next) => {
                      if (next === "active" || next === "all") setFilter(next);
                    }}
                    aria-label={text(locale, "Share status", "分享状态")}
                    size="sm"
                  >
                    {(["active", "all"] as const).map((value) => (
                      <ToggleGroupItem value={value} key={value}>
                        {text(
                          locale,
                          value === "active" ? "Active" : "All shares",
                          value === "active" ? "有效分享" : "全部分享",
                        )}{" "}
                        ·{" "}
                        {
                          rows.filter(
                            (row) =>
                              value === "all" ||
                              (!row.revoked_at &&
                                (!row.expires_at ||
                                  Date.parse(row.expires_at) > now)),
                          ).length
                        }
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                )}
              </div>
              {loading && !rows ? (
                <p className="text-control leading-[1.65] text-muted-foreground">
                  {text(locale, "Loading…", "正在读取…")}
                </p>
              ) : !visibleRows ? null : !visibleRows.length ? (
                <p className="text-control leading-[1.65] text-muted-foreground">
                  {rows?.length
                    ? text(locale, "No active links.", "没有有效的分享链接。")
                    : text(locale, "No shared links yet.", "还没有分享链接。")}
                </p>
              ) : (
                <ul className="m-[14px_0] grid gap-2 p-0 [list-style:none]">
                  {visibleRows.map((row) => {
                    const active =
                      !row.revoked_at &&
                      (!row.expires_at || Date.parse(row.expires_at) > now);
                    return (
                      <li
                        className="grid gap-2.5 rounded-[9px] p-3.5 [border:1px_solid_var(--line)] [transition:border-color_160ms,_background_160ms] [&_small]:mt-2 [&_small]:block [&_small]:text-meta [&_small]:text-muted-foreground [&_strong]:mr-2.5 [&_strong]:inline [&_strong]:text-control [&_strong]:wrap-anywhere"
                        data-active={active}
                        key={row.id}
                      >
                        <div>
                          <strong>{row.title}</strong>
                          <span className="ui-components-ui-workspace-badge course-credits preview-summary-label helper-text inline-flex items-center gap-[5px] rounded-[20px] p-[4px_9px] text-meta text-muted-foreground [border:1px_solid_var(--line)]">
                            {row.revoked_at
                              ? text(locale, "Revoked", "已撤销")
                              : !active
                                ? text(locale, "Expired", "已过期")
                                : text(
                                    locale,
                                    row.visibility === "public"
                                      ? "Public code"
                                      : "Link only",
                                    row.visibility === "public"
                                      ? "公开码"
                                      : "仅链接",
                                  )}
                          </span>
                          <small>
                            {text(locale, "Expires", "到期")} ·{" "}
                            {sharingDate(row.expires_at, locale)}
                          </small>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-control leading-[1.65] text-muted-foreground">
                            {row.previews} {text(locale, "previews", "预览")} ·{" "}
                            {row.opens} {text(locale, "opens", "打开")} ·{" "}
                            {row.imports} {text(locale, "imports", "转存")}
                          </span>
                          {row.code &&
                          row.code_expires_at &&
                          Date.parse(row.code_expires_at) > now ? (
                            <span className="ui-components-ui-workspace-badge course-credits preview-summary-label helper-text inline-flex items-center gap-[5px] rounded-[20px] p-[4px_9px] text-meta text-muted-foreground [border:1px_solid_var(--line)]">
                              {row.code}
                            </span>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={!active}
                            onClick={() => void copy(row)}
                          >
                            <Iconify iconify="lucide:copy" size={13} />
                            {text(locale, "Copy link", "复制链接")}
                          </Button>
                          {row.visibility === "link" ? (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={!active}
                              onClick={() =>
                                setPending({ row, action: "rotate" })
                              }
                            >
                              {text(locale, "Replace link", "更换链接")}
                            </Button>
                          ) : null}
                          {row.visibility === "public" &&
                            active &&
                            (!row.code_expires_at ||
                              Date.parse(row.code_expires_at) <= now) && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busy}
                                onClick={async () => {
                                  setBusy(true);
                                  try {
                                    const response = await fetch(
                                      "/api/shares/" + row.id,
                                      {
                                        method: "POST",
                                        headers: {
                                          "Content-Type": "application/json",
                                        },
                                        body: JSON.stringify({
                                          action: "renew-code",
                                          management: readShareLinks().find(
                                            (link) => link.id === row.id,
                                          )?.management,
                                        }),
                                      },
                                    );
                                    if (!response.ok) throw Error();
                                    const data = await response.json();
                                    setNotice(
                                      text(locale, "New code: ", "新分享码：") +
                                        data.code,
                                    );
                                    await load(false);
                                  } catch {
                                    setNotice(
                                      text(
                                        locale,
                                        "Could not renew code",
                                        "分享码生成失败",
                                      ),
                                    );
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                              >
                                {text(
                                  locale,
                                  "Generate a new code",
                                  "生成新的分享码",
                                )}
                              </Button>
                            )}
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={!active}
                            onClick={() =>
                              setPending({ row, action: "revoke" })
                            }
                          >
                            <Iconify iconify="lucide:trash2" size={13} />
                            {text(locale, "Revoke", "撤销")}
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>
      </WorkspaceDialog>
    </>
  );
}
