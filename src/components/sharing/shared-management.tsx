"use client";
import { PublicationNotice } from "@/components/user-data/publication-notice";
import { publicationFetch } from "../../lib/user-data/publication-fetch.ts";
import { flushSync } from "react-dom";
import { authenticatedAccount } from "@/lib/saved/scope";
import {
  ShareLinkField,
  copyShareField,
  confirmShareAction,
} from "./share-link-field";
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
  useEffect(
    () => () => {
      linkRequest.current++;
      latestRequest.current++;
    },
    [],
  );
  const [filter, setFilter] = useState<"active" | "all">("active");
  const [now, setNow] = useState(() => Date.now());
  const [manual, setManual] = useState<{
    id: string;
    url: string;
    intentProof?: string;
  } | null>(null);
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
        r = await publicationFetch("/api/shares/" + pending.row.id, {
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
        if (
          typeof data.capability !== "string" ||
          !/^[a-zA-Z0-9_-]{43}$/.test(data.capability)
        )
          throw Error();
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
          setManual({ id: pending.row.id, url, intentProof: data.intentProof });
          setPending(null);
        });
        await copyShareField(field.current, locale, "issued");
      } else {
        setManual(null);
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
      let intentProof: string | undefined;
      if (row.visibility === "link") {
        const response = await publicationFetch("/api/shares/" + row.id, {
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
          const prefix = url + "#k=";
          if (
            response.status !== 409 ||
            data.error !== "replace_link" ||
            !local?.url.startsWith(prefix)
          )
            throw Error();
          const capability = local.url.slice(prefix.length);
          if (!/^[a-zA-Z0-9_-]{43}$/.test(capability)) throw Error();
          // Legacy rows lack a recoverable seed. Authenticate this exact cached
          // link on the normal read endpoint before requesting a copy receipt.
          const read = await fetch("/api/shares/read", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: row.id, capability }),
            redirect: "error",
            cache: "no-store",
            signal: AbortSignal.timeout(10000),
          });
          if (!read.ok) throw Error();
          const receipt = await read.json();
          if (
            receipt.id !== row.id ||
            receipt.visibility !== "link" ||
            typeof receipt.intentProof !== "string" ||
            !/^[a-f0-9]{64}$/.test(receipt.intentProof)
          )
            throw Error();
          intentProof = receipt.intentProof;
          if (
            request !== linkRequest.current ||
            authenticatedAccount() !== account
          )
            return;
          if (
            !(await confirmShareAction(locale, {
              resource: "share",
              id: row.id,
              channel: "copy-link",
              intentProof,
            }))
          )
            throw Error();
          if (
            request !== linkRequest.current ||
            authenticatedAccount() !== account
          )
            return;
          url = local.url;
        } else {
          if (
            typeof data.capability !== "string" ||
            !/^[a-zA-Z0-9_-]{43}$/.test(data.capability)
          )
            throw Error();
          url = shareLink(location.origin, row.id, data.capability);
          intentProof = data.intentProof;
        }
        rememberShare({
          id: row.id,
          url,
          management: local?.management ?? "",
          title: row.title,
          expiresAt: row.expires_at,
        });
      }
      if (
        row.visibility === "public" &&
        !(await confirmShareAction(locale, {
          resource: "share",
          id: row.id,
          channel: "copy-link",
        }))
      )
        return;
      if (request !== linkRequest.current || authenticatedAccount() !== account)
        return;
      flushSync(() => setManual({ id: row.id, url, intentProof }));
      await copyShareField(field.current, locale, "issued");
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
          setManual(null);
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
        <div className="grid min-w-0 gap-4 text-control text-foreground [&_li_small]:text-meta [&_li_small]:text-muted-foreground [&_li_strong]:leading-normal [&_li_strong]:wrap-anywhere">
          <PublicationNotice locale={locale} />
          {!pending && rows && (
            <div className="grid grid-cols-3 items-start divide-x divide-border rounded-lg bg-muted/60 py-3 text-center text-meta text-muted-foreground [&_span]:grid [&_span]:gap-1 [&_span]:px-1 [&_strong]:text-section-title [&_strong]:font-semibold [&_strong]:text-foreground [&_strong]:tabular-nums">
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
              className="border-l-2 border-primary py-1 pl-3 text-control wrap-anywhere"
            >
              {notice}
            </p>
          ) : null}
          {pending ? (
            <>
              <p className="border-l-2 border-destructive py-1 pl-3 font-semibold wrap-anywhere">
                {pending.row.title}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => setPending(null)}
                >
                  {text(locale, "Cancel", "取消")}
                </Button>
                <Button
                  disabled={busy}
                  variant={
                    pending.action === "revoke" ? "destructive" : "default"
                  }
                  onClick={() => void change()}
                >
                  {text(locale, "Confirm", "确认")}
                </Button>
              </div>
            </>
          ) : (
            <>
              {loadFailed && (
                <p
                  role="alert"
                  className="border-l-2 border-destructive py-1 pl-3 text-control"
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
              {manual ? (
                <div className="flex items-center gap-2">
                  <ShareLinkField
                    ref={field}
                    value={manual.url}
                    label={text(
                      locale,
                      "Select and copy this link",
                      "请选择并复制此链接",
                    )}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void copyShareField(field.current, locale, {
                        resource: "share",
                        id: manual.id,
                        intentProof: manual.intentProof,
                      })
                    }
                  >
                    {text(locale, "Copy link", "复制链接")}
                  </Button>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-1">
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
                <p className="text-meta leading-relaxed text-muted-foreground">
                  {text(locale, "Loading…", "正在读取…")}
                </p>
              ) : !visibleRows ? null : !visibleRows.length ? (
                <p className="text-meta leading-relaxed text-muted-foreground">
                  {rows?.length
                    ? text(locale, "No active links.", "没有有效的分享链接。")
                    : text(locale, "No shared links yet.", "还没有分享链接。")}
                </p>
              ) : (
                <ul className="grid gap-3">
                  {visibleRows.map((row) => {
                    const active =
                      !row.revoked_at &&
                      (!row.expires_at || Date.parse(row.expires_at) > now);
                    return (
                      <li
                        className="grid min-w-0 gap-2 rounded-lg border border-border bg-card p-3"
                        data-active={active}
                        key={row.id}
                      >
                        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 [&_small]:col-span-2">
                          <strong>{row.title}</strong>
                          <span className="text-meta font-semibold text-muted-foreground tabular-nums">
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
                          <span className="text-meta leading-relaxed text-muted-foreground">
                            {row.previews} {text(locale, "previews", "预览")} ·{" "}
                            {row.opens} {text(locale, "opens", "打开")} ·{" "}
                            {row.imports} {text(locale, "imports", "转存")}
                          </span>
                          {row.code &&
                          row.code_expires_at &&
                          Date.parse(row.code_expires_at) > now ? (
                            <span className="text-meta font-semibold text-muted-foreground tabular-nums">
                              {row.code}
                            </span>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="ghost"
                            className="text-primary"
                            size="sm"
                            disabled={!active}
                            onClick={() => void copy(row)}
                          >
                            <Iconify iconify="lucide:copy" size={13} />
                            {text(locale, "Copy link", "复制链接")}
                          </Button>
                          {row.visibility === "link" ? (
                            <Button
                              variant="ghost"
                              className="text-primary"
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
                                    const response = await publicationFetch(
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
                            className="text-destructive"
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
