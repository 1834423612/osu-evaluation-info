"use client";
import { PublicationNotice } from "@/components/user-data/publication-notice";
import { PageHeader } from "@/components/ui/page-header";
import { WorkspacePanel, StateNotice } from "@/components/ui/workspace-panel";
import { AppShell } from "@/components/layout/app-shell";

import { CodeEntry } from "@/components/sharing/code-entry";
import { ExchangeArt } from "@/components/sharing/exchange-art";
import {
  ShareLinkField,
  copyShareField,
} from "@/components/sharing/share-link-field";
import { flushSync } from "react-dom";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { Iconify } from "@/components/ui/icons";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { Button } from "@/components/ui/button";
import { TransferSender } from "./transfer-sender";
import { CollectionImport } from "@/components/sharing/collection-import";
import { usePreferences } from "@/hooks/use-preferences";
import { snapshotSchema, type SavedSnapshot } from "@/lib/saved/exchange";
import { text } from "@/lib/i18n";
import { sharingDate, linkCapability } from "@/lib/saved/share-links";
import {
  transferRequest,
  TransferRequestError,
  transferLink,
  TRANSFER_EVENT,
  type TransferSummary,
} from "@/lib/saved/transfer-client";
type Pair = {
  pairId: string;
  challenge: string;
};
function subscribeSession(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}
function sessionValue(key: string) {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function readPair(raw: string | null): Pair | null {
  try {
    const x = JSON.parse(raw ?? "null");
    return x && typeof x.pairId === "string" && typeof x.challenge === "string"
      ? x
      : null;
  } catch {
    return null;
  }
}
type Claim = {
  snapshot: SavedSnapshot;
  claim: string;
};
export function TransferPage({ id }: { id?: string }) {
  const { locale } = usePreferences(),
    router = useRouter();
  const [revealed, setRevealed] = useState<string>();
  const field = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [rows, setRows] = useState<TransferSummary[]>([]),
    [loadError, setLoadError] = useState(false),
    [confirm, setConfirm] = useState<string | null>(null),
    [approved, setApproved] = useState(false),
    [claim, setClaim] = useState<Claim | null>(null),
    [ackOverride, setPendingAck] = useState<string | null>(null),
    [completed, setCompleted] = useState(false),
    [linkUnavailable, setLinkUnavailable] = useState(false),
    [available, setAvailable] = useState<boolean | null>(null);
  const pairRaw = useSyncExternalStore(
    subscribeSession,
    () => sessionValue("course-atlas:transfer-pair:" + id),
    () => null,
  );
  const ackRaw = useSyncExternalStore(
    subscribeSession,
    () => sessionValue("course-atlas:transfer-ack:" + id),
    () => null,
  );
  const pair = readPair(pairRaw),
    pairId = pair?.pairId,
    pendingAck = ackOverride ?? ackRaw ?? "";
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setNotice("");
    try {
      await action();
    } catch (e) {
      if (id && e instanceof TransferRequestError && e.linkUnavailable) {
        setLinkUnavailable(true);
        return;
      }
      const message = e instanceof Error ? e.message : "";
      setNotice(
        text(
          locale,
          message === "claimed"
            ? "Another device is receiving this transfer. Try after its lease expires."
            : message === "approval_required"
              ? "Waiting for sender approval."
              : "Transfer unavailable, expired or completed. Your existing favorites are kept.",
          message === "claimed"
            ? "其他设备正在接收，请在租约到期后重试。"
            : message === "approval_required"
              ? "正在等待发送端确认。"
              : "转存不可用、已过期或已完成，已有收藏仍保留。",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (linkUnavailable) return;
    let active = true;
    const load = async () => {
      try {
        if (!id) {
          const data = await transferRequest<{
            transfers: TransferSummary[];
          }>("");
          if (active) {
            setRows(data.transfers);
            setLoadError(false);
          }
        } else if (!claim && !completed && !pendingAck) {
          const data = await transferRequest<{
            approved: boolean;
            available: boolean;
          }>("/" + id, {
            action: "status",
            capability: linkCapability("transfer", id) ?? undefined,
            pairId,
          });
          if (active) {
            setApproved(data.approved);
            setAvailable(data.available);
            setNotice("");
          }
        }
      } catch (error) {
        if (
          active &&
          id &&
          error instanceof TransferRequestError &&
          error.linkUnavailable
        ) {
          setLinkUnavailable(true);
          return;
        }
        if (active && !id) setLoadError(true);
        if (active && id) {
          // Allow a manual retry after a transient first status failure.
          setAvailable((current) => current ?? true);
          setNotice(
            text(
              locale,
              "Could not check this transfer. Please retry.",
              "暂时无法查询转存状态，请重试。",
            ),
          );
        }
      }
    };
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 4000);
    window.addEventListener(TRANSFER_EVENT, load);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener(TRANSFER_EVENT, load);
    };
  }, [id, pairId, claim, completed, pendingAck, locale, linkUnavailable]);
  async function acknowledge(token: string) {
    if (!id) return;
    setPendingAck(token);
    try {
      sessionStorage.setItem("course-atlas:transfer-ack:" + id, token);
    } catch {}
    setBusy(true);
    try {
      await transferRequest("/" + id, { action: "ack", claim: token });
      setCompleted(true);
      setPendingAck("");
      setClaim(null);
      sessionStorage.removeItem("course-atlas:transfer-ack:" + id);
      setNotice(
        text(
          locale,
          "Saved on this device. Transfer completed.",
          "已保存在本机，转存已完成。",
        ),
      );
    } catch {
      setNotice(
        text(
          locale,
          "Saved on this device. Completion could not be confirmed; retry below.",
          "已保存在本机，暂未确认完成，请点击重试。",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <AppHeader />
      <AppShell
        width={claim ? "workspace" : "form"}
        data-telemetry-private
        className="@container/receiver"
      >
        <PageHeader
          className="border-b border-border pb-5"
          title={
            <span className="flex items-center gap-2">
              <Iconify
                iconify="lucide:arrow-right-left"
                size={22}
                className="shrink-0 text-primary"
              />
              {text(locale, "Device transfers", "设备间转存")}
            </span>
          }
          description={text(
            locale,
            "Send a temporary copy of selected favorites",
            "临时发送所选收藏的副本",
          )}
          actions={!id ? <TransferSender locale={locale} /> : undefined}
        />
        <PublicationNotice locale={locale} />
        {notice && !linkUnavailable ? (
          <StateNotice>{notice}</StateNotice>
        ) : null}
        {!id ? (
          <div className="grid grid-cols-1 items-start gap-6 @min-[680px]/receiver:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] @min-[680px]/receiver:gap-10">
            <CodeEntry
              transfer
              locale={locale}
              code={code}
              busy={busy}
              onCode={setCode}
              onSubmit={() =>
                void run(async () => {
                  const result = await transferRequest<
                    Pair & {
                      id: string;
                    }
                  >("/request", { code });
                  sessionStorage.setItem(
                    "course-atlas:transfer-pair:" + result.id,
                    JSON.stringify({
                      pairId: result.pairId,
                      challenge: result.challenge,
                    }),
                  );
                  router.push(("/transfer/" + result.id) as Route);
                })
              }
            />
            <WorkspacePanel className="@min-[680px]/receiver:border-t-0 @min-[680px]/receiver:border-l @min-[680px]/receiver:py-0 @min-[680px]/receiver:pl-9">
              <h2 className="mb-3 flex items-center gap-2 text-section-title font-semibold">
                {text(
                  locale,
                  "Sent from this browser or account",
                  "此浏览器或账号发出的转存",
                )}
              </h2>
              {loadError ? (
                <StateNotice>
                  {text(
                    locale,
                    "Sent transfers could not be refreshed. Retry when online.",
                    "暂无法刷新已发出的转存，请联网后重试。",
                  )}
                </StateNotice>
              ) : null}
              {!rows.length && !loadError ? (
                <div className="grid justify-items-center gap-3 py-4 text-control text-muted-foreground">
                  <ExchangeArt transfer className="w-48 sm:w-60" />
                  {text(locale, "No active transfers", "暂无有效转存")}
                </div>
              ) : (
                rows.map((row) => (
                  <div
                    key={row.id}
                    className="border-b border-border py-5 last:border-0 first-of-type:pt-1"
                  >
                    <div className="mb-1 flex items-baseline justify-between gap-3 [&_small]:shrink-0 [&_strong]:wrap-anywhere">
                      <strong className="text-control">{row.title}</strong>
                      <small>{row.items + text(locale, " items", " 项")}</small>
                    </div>
                    <small className="text-meta text-muted-foreground">
                      {text(locale, "Expires ", "到期 ")}
                      {sharingDate(row.expiresAt, locale)}
                    </small>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      {revealed === row.id && (
                        <ShareLinkField
                          ref={field}
                          value={transferLink(
                            location.origin,
                            row.id,
                            row.capability,
                          )}
                          label={text(locale, "Private link", "私密链接")}
                        />
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) =>
                          void copyShareField(
                            {
                              trigger: e.currentTarget,
                              reveal: () => {
                                flushSync(() => setRevealed(row.id));
                                return field.current;
                              },
                            },
                            locale,
                            { resource: "transfer", id: row.id },
                          )
                        }
                      >
                        <Iconify iconify="lucide:copy" size={14} />
                        {text(locale, "Copy link", "复制链接")}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive"
                        onClick={() => setConfirm(row.id)}
                      >
                        <Iconify iconify="lucide:trash2" size={14} />
                        {text(locale, "Revoke", "撤销")}
                      </Button>
                    </div>
                    {confirm === row.id ? (
                      <div className="my-3 border-l-2 border-primary py-1 pl-3 text-control wrap-anywhere [&_button]:mt-2">
                        <p>
                          {text(
                            locale,
                            "Revoke this transfer? Its link and code will stop working.",
                            "撤销此转存？链接和配对码将失效。",
                          )}
                        </p>
                        <div className="mt-3.5 flex flex-wrap items-center gap-2">
                          <Button
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                await transferRequest("/" + row.id, {
                                  action: "revoke",
                                });
                                setRows((x) =>
                                  x.filter((r) => r.id !== row.id),
                                );
                                setConfirm(null);
                              })
                            }
                          >
                            {text(locale, "Revoke transfer", "确认撤销")}
                          </Button>
                          <Button
                            variant="ghost"
                            onClick={() => setConfirm(null)}
                          >
                            {text(locale, "Cancel", "取消")}
                          </Button>
                        </div>
                      </div>
                    ) : null}
                    {row.code ? (
                      <p>
                        <b className="my-2 block text-section-title tracking-[0.15em] tabular-nums">
                          {row.code}
                        </b>
                        <small>
                          {text(
                            locale,
                            "Pairing code · 10 minutes",
                            "配对码 · 10 分钟有效",
                          )}
                        </small>
                      </p>
                    ) : null}
                    {row.pairs.map((p) => (
                      <div
                        key={p.id}
                        className="my-3 border-l-2 border-primary py-1 pl-3 text-control wrap-anywhere [&_button]:mt-2"
                      >
                        <b className="my-2 block text-section-title tracking-[0.15em] tabular-nums">
                          {p.challenge}
                        </b>
                        <p>
                          {text(
                            locale,
                            "Match this number on the receiving device.",
                            "请与接收设备显示的确认数字核对。",
                          )}
                        </p>
                        <Button
                          variant="outline"
                          disabled={busy || p.approved}
                          onClick={() =>
                            void run(async () => {
                              await transferRequest("/" + row.id, {
                                action: "approve",
                                pairId: p.id,
                              });
                              setRows((list) =>
                                list.map((r) =>
                                  r.id === row.id
                                    ? {
                                        ...r,
                                        pairs: r.pairs.map((x) =>
                                          x.id === p.id
                                            ? { ...x, approved: true }
                                            : x,
                                        ),
                                      }
                                    : r,
                                ),
                              );
                            })
                          }
                        >
                          <Iconify iconify="lucide:check" size={14} />
                          {p.approved
                            ? text(locale, "Approved", "已确认")
                            : text(
                                locale,
                                "Approve this device",
                                "允许此设备接收",
                              )}
                        </Button>
                      </div>
                    ))}
                  </div>
                ))
              )}
            </WorkspacePanel>
          </div>
        ) : linkUnavailable ? (
          <WorkspacePanel className="border-0 py-1">
            <ExchangeArt transfer className="mb-5 w-44" />
            <p role="status" className="mb-3 text-control">
              {text(
                locale,
                "Transfer unavailable, expired or completed.",
                "转存不可用、已过期或已完成。",
              )}
            </p>
            <Button asChild variant="outline">
              <Link href="/transfer">
                {text(locale, "Enter another pairing code", "输入其他配对码")}
              </Link>
            </Button>
          </WorkspacePanel>
        ) : completed ? (
          <WorkspacePanel className="border-0 py-1">
            <Button asChild>
              <Link href="/saved">
                <Iconify iconify="lucide:check" size={16} />
                {text(locale, "Open saved favorites", "查看收藏")}
              </Link>
            </Button>
          </WorkspacePanel>
        ) : pendingAck ? (
          <Button
            disabled={busy}
            variant="outline"
            onClick={() => void acknowledge(pendingAck)}
          >
            {text(locale, "Confirm completion again", "重新确认完成")}
          </Button>
        ) : claim ? (
          <CollectionImport
            mode="sync"
            snapshot={claim.snapshot}
            locale={locale}
            disabled={busy}
            onImported={() => void acknowledge(claim.claim)}
          />
        ) : (
          <WorkspacePanel className="grid justify-items-center gap-4 border-0 py-2 text-center">
            <ExchangeArt transfer className="w-52" />
            {pair ? (
              <>
                <strong className="block text-page-title font-semibold tracking-[0.15em] text-primary tabular-nums">
                  {pair.challenge}
                </strong>
                <p role="status">
                  {approved
                    ? text(
                        locale,
                        "Sender approved this device.",
                        "发送端已允许此设备接收。",
                      )
                    : text(
                        locale,
                        "Confirm this number on the sending device.",
                        "请在发送设备上核对并确认这组数字。",
                      )}
                </p>
              </>
            ) : (
              <p className="text-control text-muted-foreground">
                {text(
                  locale,
                  "Review the items before saving them to this device.",
                  "先核对内容，再保存至本机。",
                )}
              </p>
            )}
            <Button
              disabled={busy || !available || (!!pair && !approved)}
              onClick={() =>
                void run(async () => {
                  const result = await transferRequest<Claim>("/" + id, {
                    action: "claim",
                    capability: linkCapability("transfer", id) ?? undefined,
                    pairId,
                  });
                  setClaim({
                    ...result,
                    snapshot: snapshotSchema.parse(result.snapshot),
                  });
                })
              }
            >
              {text(locale, "Receive favorites", "接收收藏")}
            </Button>
          </WorkspacePanel>
        )}
      </AppShell>
      <AppFooter />
    </>
  );
}
