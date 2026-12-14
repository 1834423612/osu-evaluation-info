"use client";
import { PublicationNotice } from "@/components/user-data/publication-notice";
import {
  ShareLinkField,
  copyShareField,
} from "@/components/sharing/share-link-field";
import { ExchangeArt } from "@/components/sharing/exchange-art";
import { SavedItemPicker } from "@/components/saved/saved-item-picker";
import { useState, useEffect, useRef } from "react";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createLocalSnapshot } from "@/lib/saved/local";
import { itemKey, type SavedSnapshot } from "@/lib/saved/exchange";
import { browserRequestId, sharingDate } from "@/lib/saved/share-links";
import {
  transferRequest,
  transferLink,
  TRANSFER_EVENT,
  type TransferSummary,
} from "@/lib/saved/transfer-client";
import { text, type Locale } from "@/lib/i18n";
type Created = {
  id: string;
  capability: string;
  code: string | null;
  expiresAt: string;
};
export function TransferSender({
  locale,
  selected,
  scopeKeys,
  title,
}: {
  locale: Locale;
  selected?: Set<string>;
  scopeKeys?: Set<string>;
  title?: string;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState(new Set<string>());
  const [initialKeys, setInitialKeys] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false),
    [snapshot, setSnapshot] = useState<SavedSnapshot | null>(null),
    [requestId, setRequestId] = useState(""),
    [expiry, setExpiry] = useState("3600"),
    [created, setCreated] = useState<Created | null>(null),
    [busy, setBusy] = useState(false),
    [attempted, setAttempted] = useState(false),
    [notice, setNotice] = useState(""),
    [pairs, setPairs] = useState<TransferSummary["pairs"]>([]);
  const changed =
    expiry !== "3600" ||
    picked.size !== initialKeys.size ||
    [...picked].some((key) => !initialKeys.has(key));
  useEffect(() => {
    if (!open || !created) return;
    let active = true;
    const load = async () => {
      try {
        const data = await transferRequest<{
          transfers: TransferSummary[];
        }>("");
        if (active) {
          const current = data.transfers.find((x) => x.id === created.id);
          setPairs(current?.pairs ?? []);
          if (!current)
            setNotice(
              text(
                locale,
                "Transfer completed, expired or revoked.",
                "转存已完成、过期或撤销。",
              ),
            );
        }
      } catch {}
    };
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [created, open, locale]);
  function begin() {
    try {
      const s = createLocalSnapshot(
        title?.trim() || text(locale, "Favorites transfer", "收藏转存"),
      );
      if (scopeKeys) s.items = s.items.filter((x) => scopeKeys.has(itemKey(x)));
      if (!s.items.length) throw Error();
      const keys = new Set(
        s.items
          .filter((item) => !selected?.size || selected.has(itemKey(item)))
          .map(itemKey),
      );
      setInitialKeys(keys);
      setPicked(keys);
      setExpiry("3600");
      setSnapshot(s);
      setRequestId(browserRequestId());
      setCreated(null);
      setAttempted(false);
      setPairs([]);
      setNotice("");
      setOpen(true);
    } catch {
      setNotice(
        text(
          locale,
          "Select at least one saved item.",
          "请先选择至少一项收藏。",
        ),
      );
    }
  }
  async function create() {
    setBusy(true);
    setAttempted(true);
    setNotice("");
    try {
      setCreated(
        await transferRequest<Created>("", {
          requestId,
          snapshot: snapshot
            ? {
                ...snapshot,
                items: snapshot.items.filter((x) => picked.has(itemKey(x))),
              }
            : null,
          expiresIn: Number(expiry),
        }),
      );
      window.dispatchEvent(new Event(TRANSFER_EVENT));
    } catch {
      setNotice(
        text(
          locale,
          "Transfer unavailable. Retry with the same selection or export a file.",
          "转存暂不可用，可用同一份选择重试或导出文件。",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button variant="outline" onClick={begin}>
        <Iconify iconify="lucide:arrow-right-left" size={14} />
        {text(locale, "Transfer", "临时转存")}
      </Button>
      {notice && !open ? <small role="status">{notice}</small> : null}
      <WorkspaceDialog
        guard={!created}
        dirty={changed}
        detectFormChanges={false}
        open={open}
        onOpenChange={setOpen}
        title={text(locale, "Transfer to another device", "转存到其他设备")}
        description={text(
          locale,
          "No account needed. The transfer closes after the receiver saves it.",
          "无需账号，接收方保存后即关闭。",
        )}
        closeLabel={text(locale, "Close", "关闭")}
      >
        <PublicationNotice locale={locale} />
        {!created ? (
          <>
            <SavedItemPicker
              items={snapshot?.items ?? []}
              picked={picked}
              onChange={setPicked}
              locale={locale}
              disabled={attempted}
            />
            <div className="my-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/60 p-3 text-control">
              <span className="inline-flex items-center gap-1.5">
                <Iconify iconify="lucide:clock3" size={15} />
                {text(locale, "Expires after", "有效期")}
              </span>
              <Select
                value={expiry}
                onValueChange={setExpiry}
                disabled={attempted}
              >
                <SelectTrigger
                  className="min-h-10 max-w-full border-border bg-card px-3 font-medium"
                  aria-label={text(locale, "Expires after", "有效期")}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[
                    ["900", "15 minutes", "15 分钟"],
                    ["3600", "1 hour", "1 小时"],
                    ["86400", "24 hours", "24 小时"],
                    ["604800", "7 days", "7 天"],
                  ].map(([value, en, zh]) => (
                    <SelectItem key={value} value={value}>
                      {text(locale, en, zh)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              disabled={busy || !picked.size}
              onClick={() => void create()}
            >
              {text(
                locale,
                attempted ? "Retry" : "Create transfer",
                attempted ? "重试" : "创建转存",
              )}
            </Button>
          </>
        ) : (
          <>
            <div className="mb-4 flex items-center gap-3">
              <ExchangeArt transfer className="w-24 shrink-0" />
              <strong className="text-card-title wrap-anywhere">
                {snapshot?.title}
              </strong>
            </div>
            <p className="mb-2 text-control font-medium">
              {text(locale, "Private link", "私密链接")}
            </p>
            <div className="mb-3 flex min-w-0 items-center gap-2">
              <ShareLinkField
                ref={field}
                label={text(locale, "Private link", "私密链接")}
                value={transferLink(
                  location.origin,
                  created.id,
                  created.capability,
                )}
              />
              <Button
                size="sm"
                onClick={() =>
                  void copyShareField(field.current, locale, {
                    resource: "transfer",
                    id: created.id,
                  })
                }
              >
                <Iconify iconify="lucide:copy" size={14} />
                {text(locale, "Copy link", "复制链接")}
              </Button>
            </div>
            {created.code ? (
              <p className="mt-4 rounded-lg border border-border bg-muted/40 p-3 text-control [&_small]:text-meta">
                <strong className="my-1 block font-mono text-section-title font-semibold tracking-[0.15em] text-primary tabular-nums">
                  {created.code}
                </strong>
                <small>
                  {text(
                    locale,
                    "Pairing code · 10 minutes · sender approval required",
                    "配对码 · 10 分钟有效 · 需要发送端确认",
                  )}
                </small>
              </p>
            ) : null}
            <small className="mt-2 block text-meta text-muted-foreground">
              {text(locale, "Transfer expires · ", "转存有效期至 · ") +
                sharingDate(created.expiresAt, locale)}
            </small>
            {pairs.map((pair) => (
              <div
                className="mt-4 min-w-0 rounded-lg border border-primary/30 bg-accent/40 p-3 text-control [&_button]:mt-2"
                key={pair.id}
              >
                <strong className="my-1 block font-mono text-section-title font-semibold tracking-[0.15em] text-primary tabular-nums">
                  {pair.challenge}
                </strong>
                <p>
                  {text(
                    locale,
                    "Match this number on the receiving device.",
                    "请与接收设备显示的确认数字核对。",
                  )}
                </p>
                <Button
                  variant="outline"
                  disabled={busy || pair.approved}
                  onClick={() => {
                    setBusy(true);
                    void transferRequest("/" + created.id, {
                      action: "approve",
                      pairId: pair.id,
                    })
                      .then(() =>
                        setPairs((p) =>
                          p.map((x) =>
                            x.id === pair.id ? { ...x, approved: true } : x,
                          ),
                        ),
                      )
                      .catch(() =>
                        setNotice(
                          text(
                            locale,
                            "Approval failed. Retry.",
                            "确认失败，请重试。",
                          ),
                        ),
                      )
                      .finally(() => setBusy(false));
                  }}
                >
                  <Iconify iconify="lucide:check" size={14} />
                  {pair.approved
                    ? text(locale, "Approved", "已确认")
                    : text(locale, "Approve this device", "允许此设备接收")}
                </Button>
              </div>
            ))}
          </>
        )}
        {notice ? (
          <p
            className="mt-4 border-l-2 border-primary pl-3 text-control wrap-anywhere"
            role="status"
          >
            {notice}
          </p>
        ) : null}
      </WorkspaceDialog>
    </>
  );
}
