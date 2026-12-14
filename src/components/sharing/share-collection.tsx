"use client";
import { PublicationNotice } from "@/components/user-data/publication-notice";
import {
  publicationFetch,
  publicationScope,
} from "../../lib/user-data/publication-fetch.ts";
import { flushSync } from "react-dom";
import { authenticatedAccount } from "@/lib/saved/scope";
import {
  ShareLinkField,
  ShareNameField,
  copyShareField,
} from "@/components/sharing/share-link-field";
import { ExchangeArt } from "./exchange-art";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ShareFolderPicker } from "./share-folder-picker";
import { useRef, useState } from "react";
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
import { readCollections } from "@/lib/saved/collections";
import {
  shareGroups,
  initialShareSelection,
  projectShareSelection,
  shareSelectionFingerprint,
  type ShareGroup,
  type ShareSelection,
} from "@/lib/saved/share-selection";
import { itemKey, type SavedSnapshot } from "@/lib/saved/exchange";
import {
  rememberShare,
  shareLink,
  ensureActorSession,
  browserRequestId,
  sharingDate,
} from "@/lib/saved/share-links";
import { text, type Locale } from "@/lib/i18n";
type Created = {
  id: string;
  capability: string | null;
  intentProof?: string;
  management: string;
  code: string | null;
  expiresAt: string | null;
};
export function ShareCollection({
  locale,
  selected,
  activeCollectionId,
  title,
}: {
  locale: Locale;
  selected?: Set<string>;
  activeCollectionId?: string;
  title?: string;
}) {
  const field = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  const snapshotAccount = useRef<string | null>(null);
  const [groups, setGroups] = useState<ShareGroup[]>([]);
  const [selection, setSelection] = useState<ShareSelection>({});
  const [baseline, setBaseline] = useState("");
  const [includeFolders, setIncludeFolders] = useState(true),
    [showAuthor, setShowAuthor] = useState(false);
  const [requestId, setRequestId] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [open, setOpen] = useState(false),
    [snapshot, setSnapshot] = useState<SavedSnapshot | null>(null),
    [visibility, setVisibility] = useState<"link" | "public">("link"),
    [expiry, setExpiry] = useState("604800"),
    [created, setCreated] = useState<Created | null>(null),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  function begin() {
    generation.current++;
    setBusy(false);
    try {
      snapshotAccount.current = authenticatedAccount();
      const next = createLocalSnapshot(
        title?.trim() || text(locale, "Shared collection", "分享的收藏"),
      );
      if (!next.items.length) throw Error();
      const folders = shareGroups(next.items, readCollections());
      folders.sort(
        (a, b) =>
          Number(b.id === activeCollectionId) -
          Number(a.id === activeCollectionId),
      );
      const choices = initialShareSelection(
        folders,
        selected ?? new Set(),
        activeCollectionId,
      );
      setGroups(folders);
      setSelection(choices);
      setSnapshot(next);
      setBaseline(
        JSON.stringify([
          next.title,
          shareSelectionFingerprint(choices),
          true,
          false,
          "link",
          "604800",
        ]),
      );
      setRequestId(browserRequestId());
      setAttempted(false);
      setIncludeFolders(true);
      setShowAuthor(false);
      setVisibility("link");
      setCreated(null);
      setNotice("");
      setOpen(true);
    } catch {
      setNotice(
        text(
          locale,
          "Select at least one readable saved item.",
          "请先选择可读取的收藏项目。",
        ),
      );
    }
  }
  const projected = projectShareSelection(groups, selection);
  const picked = projected.keys;
  const dirty =
    !!snapshot &&
    baseline !==
      JSON.stringify([
        snapshot.title,
        shareSelectionFingerprint(selection),
        includeFolders,
        showAuthor,
        visibility,
        expiry,
      ]);
  async function create() {
    const current = generation.current;
    const account = authenticatedAccount();
    setBusy(true);
    setAttempted(true);
    setNotice("");
    try {
      if (snapshotAccount.current !== account) throw Error("account_changed");
      await ensureActorSession();
      if (current !== generation.current || authenticatedAccount() !== account)
        throw Error("account_changed");
      const response = await publicationFetch("/api/shares", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Waho-Publication-Scope": publicationScope(account),
        },
        body: JSON.stringify({
          showAuthor,
          snapshot: snapshot
            ? {
                ...snapshot,
                items: snapshot.items.filter((x) => picked.has(itemKey(x))),
                ...(includeFolders
                  ? {
                      collections: projected.collections,
                    }
                  : {}),
              }
            : null,
          requestId,
          visibility,
          expiresIn: Number(expiry),
        }),
      });
      if (!response.ok)
        throw Error((await response.json()).error ?? "unavailable");
      const data: Created = await response.json();
      if (authenticatedAccount() !== account) return;
      rememberShare({
        id: data.id,
        url: shareLink(location.origin, data.id, data.capability),
        management: data.management,
        title: snapshot!.title,
        expiresAt: data.expiresAt,
      });
      if (current !== generation.current) return;
      flushSync(() => setCreated(data));
      await copyShareField(field.current, locale, "issued");
    } catch (error) {
      if (current !== generation.current) return;
      if (error instanceof Error && error.message === "account_changed") {
        setNotice(
          text(
            locale,
            "Your account changed. Reopen sharing under the intended account.",
            "当前账号已变更，请在原账号下重新打开分享。",
          ),
        );
        return;
      }
      setNotice(
        text(
          locale,
          error instanceof Error &&
            ["institution_required", "unauthorized"].includes(error.message)
            ? "Sign in and verify your school email to share permanent links, folders or your nickname."
            : "Sharing is unavailable or the limit was reached. Local export remains available.",
          error instanceof Error &&
            ["institution_required", "unauthorized"].includes(error.message)
            ? "分享长期链接、文件夹或昵称前，请先登录并验证学校邮箱。"
            : "分享服务暂不可用或已达上限，仍可导出本地文件。",
        ),
      );
    } finally {
      if (current === generation.current) setBusy(false);
    }
  }
  const url = created
    ? shareLink(
        typeof location === "undefined" ? "" : location.origin,
        created.id,
        created.capability,
      )
    : "";
  return (
    <>
      <Button variant="outline" onClick={begin}>
        <Iconify iconify="lucide:share2" size={14} />
        <span className="sr-only">
          {activeCollectionId
            ? text(locale, "Share this folder", "分享此分类")
            : text(locale, "Choose sharing contents", "选择分享内容")}
        </span>
        <span aria-hidden="true">
          {activeCollectionId
            ? text(locale, "Share folder", "分享分类")
            : text(locale, "Share", "分享")}
        </span>
        {selected?.size ? " (" + selected.size + ")" : ""}
      </Button>
      {notice && !open ? (
        <span
          className="text-control leading-[1.65] text-muted-foreground"
          role="status"
        >
          {notice}
        </span>
      ) : null}
      <WorkspaceDialog
        wide={!created}
        guard={!created}
        dirty={dirty}
        detectFormChanges={false}
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          if (!value) {
            generation.current++;
            setNotice("");
          }
        }}
        title={text(locale, "Share your collections", "分享收藏分类")}
        description={
          created
            ? text(
                locale,
                "Send the link to the people you want to share with.",
                "将链接发送给需要查看的人。",
              )
            : text(
                locale,
                "Select whole folders or expand them to choose individual items.",
                "整组选中分类，也可展开后只分享其中部分内容。",
              )
        }
        closeLabel={text(locale, "Close", "关闭")}
      >
        {notice ? (
          <p
            role="status"
            className="mb-3 rounded-lg border border-border bg-muted/50 p-3 text-control wrap-anywhere"
          >
            {notice}
          </p>
        ) : null}
        {!created ? (
          <div className="grid min-w-0 grid-cols-1 items-start gap-4 min-[810px]:grid-cols-[minmax(0,1.25fr)_minmax(288px,1fr)]">
            <ShareFolderPicker
              groups={groups}
              selection={selection}
              onChange={setSelection}
              locale={locale}
              activeId={activeCollectionId}
              disabled={attempted}
            />
            <aside
              className="grid min-w-0 gap-3 rounded-lg border border-border bg-muted/40 p-4 max-sm:p-3 [&_h3]:flex [&_h3]:items-center [&_h3]:gap-2 [&_h3]:text-card-title [&_h3]:font-semibold [&_small]:text-meta [&_small]:leading-relaxed [&_small]:text-muted-foreground"
              aria-label={text(
                locale,
                "Sharing settings and preview",
                "分享设置与预览",
              )}
            >
              <h3>
                <Iconify iconify="lucide:settings2" size={16} />
                {text(locale, "Link settings", "链接设置")}
              </h3>
              <ShareNameField
                label={text(locale, "Share title", "分享标题")}
                placeholder={text(
                  locale,
                  "Name this collection",
                  "填写分享标题",
                )}
                maxLength={80}
                value={snapshot?.title ?? ""}
                disabled={attempted}
                onChange={(title) =>
                  setSnapshot((current) =>
                    current ? { ...current, title } : current,
                  )
                }
              />
              <ToggleGroup
                type="single"
                value={visibility}
                onValueChange={(next) => {
                  if (next === "link" || next === "public") setVisibility(next);
                }}
                aria-label={text(locale, "Sharing method", "分享方式")}
                disabled={attempted}
                spacing={1}
                className="w-full flex-nowrap rounded-lg border border-border bg-card p-1 [&_button]:min-h-10 [&_button]:min-w-0 [&_button]:flex-1 [&_button]:rounded-md [&_button]:px-1 [&_button]:text-meta [&_button]:whitespace-normal [&_button[data-state=on]]:bg-accent [&_button[data-state=on]]:font-semibold [&_button[data-state=on]]:text-primary"
              >
                <ToggleGroupItem value="link">
                  <Iconify iconify="lucide:link2" size={14} />
                  {text(locale, "Link", "分享链接")}
                </ToggleGroupItem>
                <ToggleGroupItem value="public">
                  <Iconify iconify="lucide:share2" size={14} />
                  {text(locale, "Link + code", "链接与分享码")}
                </ToggleGroupItem>
              </ToggleGroup>
              {visibility === "public" ? (
                <small>
                  {text(
                    locale,
                    "Anyone can look up this code for up to 24 hours. The link follows the expiry below.",
                    "任何人均可查询公开码，最长有效 24 小时。链接按下方有效期保留。",
                  )}
                </small>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-x-2 text-control">
                <span>{text(locale, "Link expires after", "链接有效期")}</span>
                <Select
                  value={expiry}
                  onValueChange={setExpiry}
                  disabled={attempted}
                >
                  <SelectTrigger
                    aria-label={text(
                      locale,
                      "Link expires after",
                      "链接有效期",
                    )}
                    className="min-h-10 max-w-full border-border bg-card px-3 font-medium"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[8502]">
                    {[
                      ["3600", "1 hour", "1 小时"],
                      ["86400", "24 hours", "24 小时"],
                      ["604800", "7 days", "7 天"],
                      ["2592000", "30 days", "30 天"],
                      ["0", "Until revoked", "长期有效，直到撤销"],
                    ].map(([value, en, zh]) => (
                      <SelectItem key={value} value={value}>
                        {text(locale, en, zh)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <label className="flex cursor-pointer items-start gap-[9px] text-meta leading-[1.6] [&_input]:mt-[1px] [&_small]:mt-[3px] [&_small]:block [&_small]:text-meta">
                <input
                  type="checkbox"
                  className="h-4.5 w-4.5 shrink-0 [accent-color:var(--primary,_#ba0c2f)]"
                  checked={includeFolders}
                  disabled={attempted}
                  onChange={(event) => setIncludeFolders(event.target.checked)}
                />
                <span>
                  {text(
                    locale,
                    "Keep selected folder structure",
                    "保留所选分类结构",
                  )}
                  <small>
                    {text(
                      locale,
                      "Shares their names, icons and tags. Other folders stay private.",
                      "分享所选分类的名称、图标与标签，其他分类不会公开。",
                    )}
                  </small>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-[9px] text-meta leading-[1.6] [&_input]:mt-[1px] [&_small]:mt-[3px] [&_small]:block [&_small]:text-meta">
                <input
                  type="checkbox"
                  className="h-4.5 w-4.5 shrink-0 [accent-color:var(--primary,_#ba0c2f)]"
                  checked={showAuthor}
                  disabled={attempted}
                  onChange={(event) => setShowAuthor(event.target.checked)}
                />
                <span>
                  {text(locale, "Show my account nickname", "显示我的账号昵称")}
                </span>
              </label>
              <section
                className="border-t border-border pt-3 text-meta leading-relaxed text-muted-foreground [&_li]:wrap-anywhere [&_p]:mt-1 [&_strong]:text-control [&_strong]:text-foreground [&_ul]:mt-1 [&_ul]:flex [&_ul]:flex-wrap [&_ul]:gap-x-3"
                aria-live="polite"
              >
                <strong>
                  <Iconify
                    iconify="lucide:folder-open"
                    size={15}
                    style={{ display: "inline", marginRight: 6 }}
                  />
                  {includeFolders
                    ? text(
                        locale,
                        `${projected.collections.length} folders · ${picked.size} items`,
                        `${projected.collections.length} 个分类 · ${picked.size} 项内容`,
                      )
                    : text(
                        locale,
                        `${picked.size} items`,
                        `${picked.size} 项内容`,
                      )}
                </strong>
                <p>
                  {text(
                    locale,
                    "Recipients can preview and copy their own selection.",
                    "接收者可预览分类，再勾选需要的内容转存。",
                  )}
                  {projected.duplicates
                    ? text(
                        locale,
                        " Items in multiple folders are copied once.",
                        " 重复归类的项目只转存一次。",
                      )
                    : ""}
                </p>
                {includeFolders && projected.collections.length ? (
                  <ul>
                    {projected.collections.map((folder) => (
                      <li key={folder.id}>
                        {folder.name} · {folder.members.length}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {(includeFolders && projected.collections.length > 0) ||
                showAuthor ||
                expiry === "0" ? (
                  <p className="flex items-start gap-1.5 text-foreground">
                    <Iconify
                      className="mt-0.5 shrink-0"
                      iconify="lucide:lock"
                      size={14}
                    />
                    {text(
                      locale,
                      "Requires a verified school email.",
                      "此分享需要登录并验证学校邮箱。",
                    )}
                  </p>
                ) : null}
              </section>
              <PublicationNotice locale={locale} />
              <Button
                className="min-h-11 w-full"
                disabled={busy || !snapshot?.title.trim() || !picked.size}
                onClick={() => void create()}
              >
                <Iconify iconify="lucide:share2" size={15} />
                {busy
                  ? text(locale, "Creating…", "正在创建…")
                  : attempted
                    ? text(locale, "Retry same share", "重试这份分享")
                    : text(
                        locale,
                        `Create share · ${picked.size} items`,
                        `创建分享 · ${picked.size} 项`,
                      )}
              </Button>
              {attempted && !busy ? (
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setRequestId(browserRequestId());
                      setAttempted(false);
                      setNotice("");
                    }}
                  >
                    {text(locale, "Edit selection", "修改分享内容")}
                  </Button>
                  <small>
                    {text(
                      locale,
                      "Starts a new request; the previous attempt may have created a link.",
                      "修改后作为新请求提交；上次请求可能已生成链接。",
                    )}
                  </small>
                </div>
              ) : null}
            </aside>
          </div>
        ) : (
          <>
            <div className="mb-4 flex min-w-0 items-center gap-3 rounded-lg bg-success-soft p-3 text-success">
              <ExchangeArt className="w-24 shrink-0" />
              <strong className="min-w-0 text-card-title wrap-anywhere">
                {snapshot?.title}
              </strong>
            </div>
            <label className="mb-4 grid gap-2 text-control font-medium">
              {text(locale, "Share link", "分享链接")}
              <ShareLinkField
                ref={field}
                value={url}
                label={text(locale, "Share link", "分享链接")}
              />
            </label>
            {created.code ? (
              <div className="mb-3 rounded-lg border border-border bg-muted/50 p-3 text-control wrap-anywhere">
                <strong className="mb-2 block text-page-title tracking-[0.18em] tabular-nums">
                  {created.code}
                </strong>
                <small>
                  {text(
                    locale,
                    "Public code · up to 24 hours",
                    "公开分享码 · 最长 24 小时",
                  )}
                </small>
              </div>
            ) : null}
            <p className="mb-3 text-meta text-muted-foreground">
              {text(locale, "Expires", "到期")} ·{" "}
              {sharingDate(created.expiresAt, locale)}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={() =>
                  void copyShareField(field.current, locale, {
                    resource: "share",
                    id: created.id,
                    intentProof: created.intentProof,
                  })
                }
              >
                <Iconify iconify="lucide:copy" size={14} />
                {text(locale, "Copy link", "复制链接")}
              </Button>
              <Button
                variant="outline"
                onClick={() =>
                  window.open(url, "_blank", "noopener,noreferrer")
                }
              >
                <Iconify iconify="lucide:external-link" size={14} />
                {text(locale, "Open", "打开")}
              </Button>
            </div>
          </>
        )}
      </WorkspaceDialog>
    </>
  );
}
