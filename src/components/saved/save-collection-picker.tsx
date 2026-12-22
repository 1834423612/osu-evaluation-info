"use client";
import { Checkbox } from "@/components/ui/checkbox";
import { requestConfirmation } from "@/components/ui/confirmation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { usePreferences } from "@/hooks/use-preferences";
import { useDraftGuard } from "@/components/forms/draft-guard";
import { browserUuid } from "@/lib/uuid";
import { savedScope } from "@/lib/saved/scope";
import { createLocalTextIndex } from "@/lib/search/local-text";
import { readCollections, editCollections } from "@/lib/saved/collections";
import { notifySaveFailure } from "@/lib/saved/capacity";
import {
  readLocalItems,
  removeLocalItems,
  restoreLocalRemoval,
} from "@/lib/saved/local";
import { itemKey } from "@/lib/saved/exchange";
import { withSavedMutation } from "@/lib/saved/mutations";
import type { SavedCollection } from "@/lib/saved/collection-schema";
import { text } from "@/lib/i18n";
import { CollectionIcon } from "./collection-icon";
type Item = {
  key: string;
  title: string;
  scope: string | null;
};
export function SaveCollectionPicker() {
  const { locale } = usePreferences();
  const [item, setItem] = useState<Item | null>(null),
    [nested, setNested] = useState(false),
    [groups, setGroups] = useState<SavedCollection[]>([]),
    [chosen, setChosen] = useState(new Set<string>()),
    [initial, setInitial] = useState(new Set<string>()),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const opener = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const dirty =
    !!item &&
    (name.trim().length > 0 ||
      chosen.size !== initial.size ||
      [...initial].some((id) => !chosen.has(id)));
  useDraftGuard(dirty);
  const generation = useRef(0);
  const [filter, setFilter] = useState("");
  useEffect(() => {
    async function added(event: Event) {
      const value = (event as CustomEvent<Item>).detail;
      if (value.scope !== savedScope() || busy) return;
      if (
        dirty &&
        !(await requestConfirmation(
          text(
            locale,
            "Discard collection changes?",
            "放弃尚未保存的分组选择？",
          ),
        ))
      )
        return;
      try {
        if (!readLocalItems().some((entry) => itemKey(entry) === value.key))
          return;
        const all = readCollections();
        const ids = new Set(
          all
            .filter((group) => group.members.includes(value.key))
            .map((group) => group.id),
        );
        if (!item)
          opener.current =
            document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null;
        setNested(
          !!opener.current?.closest('[role="dialog"]') ||
            !!document.querySelector(
              '[role="dialog"][data-state="open"]:not([data-save-collection-picker])',
            ),
        );
        generation.current++;
        setGroups(all);
        setInitial(ids);
        setChosen(ids);
        setFilter("");
        setNotice("");
        setName("");
        setItem(value);
      } catch (error) {
        notifySaveFailure(error);
      }
    }
    function refresh() {
      if (!item) return;
      try {
        if (
          item.scope === savedScope() &&
          readLocalItems().some((entry) => itemKey(entry) === item.key)
        )
          return;
      } catch (error) {
        notifySaveFailure(error);
      }
      generation.current++;
      setItem(null);
      setBusy(false);
    }
    // A docked suggestion belongs to the current result. Scrolling the page
    // can dismiss it, but never discard edits or interrupt the folder list.
    // A scroll event queued before activation can arrive after mounting.
    const openingScroll = window.scrollY;
    function scroll() {
      if (
        Math.abs(window.scrollY - openingScroll) > 8 &&
        !dirty &&
        !busy &&
        !nested &&
        !panel.current?.contains(
          document.activeElement?.matches("input")
            ? document.activeElement
            : null,
        )
      ) {
        generation.current++;
        setItem(null);
      }
    }
    if (item) window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("course-atlas:favorite-added", added);
    window.addEventListener("course-atlas:preferences", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("course-atlas:favorite-added", added);
      window.removeEventListener("course-atlas:preferences", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [item, busy, dirty, locale, nested]);
  const folderIndex = useMemo(
    () => createLocalTextIndex(groups, (group) => [group.name, ...group.tags]),
    [groups],
  );
  const visible = folderIndex.filter(filter);
  async function save() {
    if (!item || busy) return;
    if (!dirty) {
      setItem(null);
      return;
    }
    const session = generation.current;
    setBusy(true);
    try {
      await withSavedMutation(() => {
        if (
          session !== generation.current ||
          item.scope !== savedScope() ||
          !readLocalItems().some((x) => itemKey(x) === item.key)
        )
          throw Error();
        editCollections((current) => {
          for (const id of chosen)
            if (!initial.has(id) && !current.some((group) => group.id === id))
              throw Error("collection_removed");
          const next = current.map((group) =>
            chosen.has(group.id) === initial.has(group.id)
              ? group
              : {
                  ...group,
                  members: chosen.has(group.id)
                    ? [...new Set([...group.members, item.key])]
                    : group.members.filter((key) => key !== item.key),
                },
          );
          if (name.trim())
            next.push({
              id: browserUuid(),
              name: name.trim(),
              icon: "lucide:folder",
              tags: [],
              members: [item.key],
            });
          return next;
        });
      });
      if (session === generation.current) setItem(null);
    } catch {
      if (session !== generation.current) return;
      setNotice(
        text(
          locale,
          "Could not save collection choices.",
          "未能保存分组选择。",
        ),
      );
    } finally {
      if (session === generation.current) setBusy(false);
    }
  }
  return (
    <Dialog.Root
      modal={nested}
      open={!!item}
      onOpenChange={async (open) => {
        if (
          !open &&
          (!dirty ||
            (await requestConfirmation(
              text(
                locale,
                "Discard collection changes?",
                "放弃尚未保存的分组选择？",
              ),
            )))
        ) {
          generation.current++;
          setBusy(false);
          setItem(null);
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[9200] bg-foreground/20" />
        <Dialog.Content
          className="rr-block fixed top-1/2 left-1/2 z-[9201] flex max-h-[calc(100dvh-32px)] w-[min(390px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-xl data-[nested=false]:top-auto data-[nested=false]:right-3 data-[nested=false]:bottom-3 data-[nested=false]:left-auto data-[nested=false]:translate-x-0 data-[nested=false]:translate-y-0 max-sm:w-[min(280px,calc(100vw-24px))] max-sm:data-[nested=false]:right-3 max-sm:data-[nested=false]:w-[calc(100vw-24px)]"
          ref={panel}
          data-nested={nested}
          data-save-collection-picker
          data-telemetry-private
          onFocusOutside={(e) => {
            if (e.target === opener.current) e.preventDefault();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            // A docked picker can close because the user focused a different
            // control. Only restore focus if closing would otherwise lose it.
            const active = document.activeElement;
            if (
              !nested &&
              active &&
              active !== document.body &&
              !panel.current?.contains(active)
            )
              return;
            if (opener.current?.isConnected)
              opener.current.focus({ preventScroll: true });
          }}
        >
          <header className="flex shrink-0 items-center gap-2 border-b border-border py-2 pr-2 pl-4">
            <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-success/10 text-success max-sm:hidden">
              <Iconify iconify="lucide:check" size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-card-title font-semibold">
                {text(locale, "Saved to favorites", "已加入收藏")}
              </Dialog.Title>
              <Dialog.Description
                className="line-clamp-2 text-meta wrap-anywhere text-muted-foreground"
                title={item?.title}
              >
                {item?.title}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button
                size="icon"
                variant="ghost"
                aria-label={text(
                  locale,
                  "Close folder picker",
                  "关闭收藏夹选择",
                )}
              >
                <Iconify iconify="lucide:x" />
              </Button>
            </Dialog.Close>
          </header>
          <div className="min-h-0 overflow-y-auto overscroll-contain p-4 max-sm:p-3">
            {groups.length ? (
              <>
                <div className="flex items-center justify-between gap-2 text-meta">
                  <strong className="font-semibold">
                    {text(locale, "Save in folders", "添加到收藏夹")}
                  </strong>
                  <span className="text-muted-foreground tabular-nums">
                    {text(
                      locale,
                      `${chosen.size} selected`,
                      `已选 ${chosen.size} 个`,
                    )}
                  </span>
                </div>
                {groups.length > 6 && (
                  <label className="mt-2 flex items-center gap-2 rounded-md border border-border px-2 focus-within:border-primary">
                    <Iconify iconify="lucide:search" size={16} />
                    <input
                      type="search"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                      aria-label={text(locale, "Search folders", "搜索收藏夹")}
                      placeholder={text(locale, "Search folders", "搜索收藏夹")}
                      className="min-w-0 flex-1 py-2 text-control max-sm:text-base"
                    />
                  </label>
                )}
                <div className="mt-2 grid max-h-[min(30dvh,280px)] gap-1 overflow-y-auto overscroll-contain">
                  {visible.map((group) => (
                    <label
                      key={group.id}
                      data-selected={chosen.has(group.id) || undefined}
                      className="flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-control focus-within:ring-2 focus-within:ring-primary focus-within:ring-inset hover:bg-muted data-selected:bg-accent"
                    >
                      <CollectionIcon icon={group.icon} />
                      <span className="min-w-0 flex-1 wrap-anywhere">
                        {group.name}
                        {group.tags.length > 0 && (
                          <span className="block truncate text-meta text-muted-foreground">
                            {group.tags.join(" · ")}
                          </span>
                        )}
                      </span>
                      <span className="text-meta text-muted-foreground tabular-nums">
                        {group.members.length}
                      </span>
                      <Checkbox
                        checked={chosen.has(group.id)}
                        disabled={busy}
                        onCheckedChange={() =>
                          setChosen((old) => {
                            const next = new Set(old);
                            if (next.has(group.id)) next.delete(group.id);
                            else next.add(group.id);
                            return next;
                          })
                        }
                      />
                    </label>
                  ))}
                  {!visible.length && (
                    <p
                      role="status"
                      className="py-2 text-control text-muted-foreground"
                    >
                      {text(locale, "No matching folders", "没有匹配的收藏夹")}
                    </p>
                  )}
                </div>
              </>
            ) : null}
            <label
              className="block text-meta font-medium text-muted-foreground"
              data-separated={groups.length || undefined}
            >
              <span className="mb-1 flex items-center gap-2 [[data-separated]_&]:mt-3">
                <Iconify iconify="lucide:folder-plus" size={16} />
                {text(locale, "New collection name", "新建收藏夹名称")}
              </span>
              <input
                className="min-h-11 w-full rounded-md border border-border bg-background px-3 text-control text-foreground focus:border-primary max-sm:text-base"
                value={name}
                disabled={busy}
                maxLength={60}
                placeholder={text(locale, "Optional", "可选")}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing)
                    void save();
                }}
              />
            </label>
            {notice && (
              <p className="mt-2 text-control text-destructive" role="alert">
                {notice}
              </p>
            )}
          </div>
          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-1 border-t border-border p-3 max-sm:flex-col-reverse max-sm:*:w-full">
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-destructive"
              disabled={busy}
              onClick={async () => {
                if (!item) return;
                const session = generation.current;
                setBusy(true);
                try {
                  const result = await withSavedMutation(() => {
                    if (
                      session !== generation.current ||
                      item.scope !== savedScope()
                    )
                      throw Error();
                    return removeLocalItems(new Set([item.key]));
                  });
                  if (item.scope !== savedScope()) return;
                  if (session === generation.current) setItem(null);
                  if (!result.keys.length) return;
                  window.dispatchEvent(
                    new CustomEvent("course-atlas:toast", {
                      detail: {
                        added: false,
                        label: item.title,
                        undo: () =>
                          withSavedMutation(() => {
                            if (item.scope !== savedScope())
                              throw Error("account_changed");
                            restoreLocalRemoval(result);
                          }).catch(notifySaveFailure),
                      },
                    }),
                  );
                } catch {
                  if (session === generation.current)
                    setNotice(
                      text(
                        locale,
                        "Could not remove this favorite. Try again.",
                        "未能取消收藏，请重试。",
                      ),
                    );
                } finally {
                  if (session === generation.current) setBusy(false);
                }
              }}
            >
              <Iconify iconify="lucide:trash2" />
              {text(locale, "Remove from favorites", "取消此项收藏")}
            </Button>
            <Button
              className="min-h-10"
              disabled={busy}
              onClick={() => void save()}
            >
              <Iconify iconify="lucide:check" />
              {chosen.size || name.trim()
                ? text(locale, "Save folders", "保存分类")
                : text(locale, "Keep unfiled", "暂不分类")}
            </Button>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
