"use client";
import { useEffect, useRef, useState } from "react";
import { Popover } from "radix-ui";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { usePreferences } from "@/hooks/use-preferences";
import { useDraftGuard } from "@/components/forms/draft-guard";
import { browserUuid } from "@/lib/uuid";
import { savedScope } from "@/lib/saved/scope";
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
    [groups, setGroups] = useState<SavedCollection[]>([]),
    [chosen, setChosen] = useState(new Set<string>()),
    [initial, setInitial] = useState(new Set<string>()),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [anchor, setAnchor] = useState({ left: 20, top: 90 }),
    [container, setContainer] = useState<HTMLElement | null>(null);
  const dirty =
    !!item &&
    (name.trim().length > 0 ||
      [...chosen].sort().join() !== [...initial].sort().join());
  useDraftGuard(dirty);
  const dirtyRef = useRef(dirty);
  const generation = useRef(0);
  const lastScope = useRef<string | null>(null);
  const pointer = useRef<{
    x: number;
    y: number;
    time: number;
  } | null>(null);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);
  useEffect(() => {
    const added = (event: Event) => {
      if (
        dirtyRef.current &&
        !window.confirm(
          document.documentElement.lang.startsWith("zh")
            ? "放弃尚未保存的分组选择？"
            : "Discard unsaved collection choices?",
        )
      )
        return;
      const value = (event as CustomEvent<Item>).detail;
      if (value.scope !== savedScope()) return;
      generation.current++;
      lastScope.current = value.scope;
      setBusy(false);
      const all = readCollections();
      setGroups(all);
      const ids = new Set(
        all.filter((x) => x.members.includes(value.key)).map((x) => x.id),
      );
      setChosen(ids);
      setInitial(ids);
      setName("");
      setNotice("");
      setItem(value);
      const point =
        pointer.current && Date.now() - pointer.current.time < 5000
          ? pointer.current
          : null;
      const active = point
        ? document.elementFromPoint(point.x, point.y)
        : document.activeElement;
      const rect = active?.getBoundingClientRect();
      const left = point?.x ?? rect?.left ?? 20,
        top = point?.y ?? rect?.bottom ?? 90;
      setAnchor({
        left: Math.max(12, Math.min(innerWidth - 12, left)),
        top: Math.max(12, Math.min(innerHeight - 12, top)),
      });
      setContainer(active?.closest('[role="dialog"]') as HTMLElement | null);
    };
    const scope = () => {
      if (lastScope.current !== savedScope()) {
        generation.current++;
        lastScope.current = savedScope();
      }
      setItem((old) => (old && old.scope !== savedScope() ? null : old));
    };
    const position = (event: PointerEvent) => {
      pointer.current = {
        x: event.clientX,
        y: event.clientY,
        time: Date.now(),
      };
    };
    document.addEventListener("pointerdown", position, true);
    window.addEventListener("course-atlas:favorite-added", added);
    window.addEventListener("course-atlas:preferences", scope);
    return () => {
      document.removeEventListener("pointerdown", position, true);
      window.removeEventListener("course-atlas:favorite-added", added);
      window.removeEventListener("course-atlas:preferences", scope);
    };
  }, []);
  async function save() {
    if (!item) return;
    const session = generation.current;
    setBusy(true);
    try {
      await withSavedMutation(() => {
        if (
          item.scope !== savedScope() ||
          !readLocalItems().some((x) => itemKey(x) === item.key)
        )
          throw Error();
        editCollections((current) => {
          const next = current.map((group) => ({
            ...group,
            members: chosen.has(group.id)
              ? [...new Set([...group.members, item.key])]
              : group.members.filter((key) => key !== item.key),
          }));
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
    <Popover.Root
      open={!!item}
      onOpenChange={(open) => {
        if (
          !open &&
          !busy &&
          (!dirty ||
            window.confirm(
              text(
                locale,
                "Discard collection changes?",
                "放弃尚未保存的分组选择？",
              ),
            ))
        ) {
          generation.current++;
          setItem(null);
        }
      }}
    >
      <Popover.Anchor asChild>
        <span
          aria-hidden="true"
          style={{
            position: "fixed",
            left: anchor.left,
            top: anchor.top,
            width: 1,
            height: 1,
            pointerEvents: "none",
          }}
        />
      </Popover.Anchor>
      <Popover.Portal container={container ?? undefined}>
        <Popover.Content
          className="rr-block pointer-events-auto z-[9200] flex max-h-[min(72dvh,var(--radix-popover-content-available-height))] w-[min(340px,_calc(100vw_-_24px))] flex-col overflow-y-auto overscroll-contain rounded-[14px] bg-card p-4 text-foreground [box-shadow:0_12px_48px_#24152224] [border:1px_solid_var(--line)] max-sm:max-h-[min(56dvh,var(--radix-popover-content-available-height))] max-sm:w-[min(268px,calc(100vw-16px))] max-sm:p-2.5 [&_>_button]:w-full [&_>_p]:m-[7px_0_13px] [&_>_p]:text-meta [&_>_p]:leading-[1.6] [&_>_p]:wrap-anywhere [&_>_p]:text-muted-foreground [&_>_small]:mt-2 [&_>_small]:block [&_>_small]:text-meta [&_>_small]:leading-[1.6] [&_>_strong]:flex [&_>_strong]:items-center [&_>_strong]:gap-[7px] [&_>_strong]:text-control [&_>_strong]:text-primary max-sm:[&>p]:my-1 max-sm:[&>p]:truncate max-sm:[&>p]:text-[11px] max-sm:[&>strong]:text-[13px]"
          data-save-collection-picker
          data-telemetry-private
          align="end"
          sideOffset={8}
          collisionPadding={12}
        >
          <strong>
            <Iconify iconify="lucide:check" size={15} />
            {text(locale, "Saved to favorites", "已加入收藏")}
          </strong>
          <p>{item?.title}</p>
          <div className="mb-[9px] flex shrink-0 items-center justify-between gap-2 text-meta max-sm:mb-1 [&_>_span]:flex [&_>_span]:items-center [&_>_span]:gap-1.5 [&_small]:text-meta [&_small]:text-muted-foreground">
            <span>
              <Iconify iconify="lucide:folder-open" size={14} />
              {text(locale, "Save in folders", "添加到分类")}
            </span>
            <small>
              {text(
                locale,
                `${chosen.size} selected`,
                `已选 ${chosen.size} 个`,
              )}
            </small>
          </div>
          <div className="grid max-h-[min(32dvh,_250px)] min-h-[min(42px,12dvh)] shrink gap-1.5 overflow-y-auto overscroll-contain p-[1px_4px_1px_1px] max-sm:max-h-[min(21dvh,146px)] max-sm:gap-0.5">
            {groups.map((group) => (
              <label
                className="flex min-w-0 cursor-pointer items-center gap-[9px] rounded-[9px] p-2.5 text-meta [border:1px_solid_var(--line)] [transition:background_160ms,_border-color_160ms] max-sm:min-h-8 max-sm:gap-1.5 max-sm:rounded max-sm:px-1.5 max-sm:py-1 max-sm:text-xs [&_b]:font-medium [&_em]:mt-[3px] [&_em]:block [&_em]:text-meta [&_em]:text-muted-foreground [&_em]:[font-style:normal] max-sm:[&_em]:hidden [&_input]:h-4 [&_input]:w-4 [&_input]:shrink-0 [&_input]:[accent-color:var(--primary)] [&_small]:ml-auto [&_small]:shrink-0 [&_small]:text-meta [&_small]:text-muted-foreground max-sm:[&_small]:text-[11px] [&_span]:min-w-0 [&_span]:overflow-hidden [&_span]:text-ellipsis [&_span]:whitespace-nowrap [&:hover]:[border-color:color-mix(in_srgb,_var(--primary)_40%,_var(--line))] [&:hover]:[background:color-mix(in_srgb,_var(--primary)_5%,_var(--surface))] [&[data-selected]]:[border-color:color-mix(in_srgb,_var(--primary)_40%,_var(--line))] [&[data-selected]]:[background:color-mix(in_srgb,_var(--primary)_5%,_var(--surface))] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
                key={group.id}
                data-selected={chosen.has(group.id) || undefined}
              >
                <input
                  type="checkbox"
                  checked={chosen.has(group.id)}
                  disabled={busy}
                  onChange={() =>
                    setChosen((old) => {
                      const next = new Set(old);
                      if (next.has(group.id)) next.delete(group.id);
                      else next.add(group.id);
                      return next;
                    })
                  }
                />
                <CollectionIcon icon={group.icon} />
                <span title={group.name}>
                  <b>{group.name}</b>
                  {group.tags.length ? <em>{group.tags.join(" · ")}</em> : null}
                </span>
                <small>
                  {group.members.length} {text(locale, "items", "项")}
                </small>
              </label>
            ))}
            {!groups.length ? (
              <small className="course-credits preview-summary-label helper-text p-[12px_0] text-meta text-muted-foreground">
                {text(
                  locale,
                  "Create a folder below to organize this item.",
                  "在下方新建分类，整理这条收藏。",
                )}
              </small>
            ) : null}
          </div>
          <label className="flex shrink-0 items-center gap-2 p-[12px_0] text-muted-foreground max-sm:py-1.5 [&_input]:min-w-0 [&_input]:[flex:1] [&_input]:rounded-[7px] [&_input]:bg-card [&_input]:p-2 [&_input]:text-meta [&_input]:text-foreground [&_input]:[border:1px_solid_var(--line)] max-sm:[&_input]:py-1 max-sm:[&_input]:text-base">
            <Iconify iconify="lucide:folder-plus" size={15} />
            <input
              value={name}
              disabled={busy}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              placeholder={text(
                locale,
                "New collection name",
                "新建收藏夹名称",
              )}
              aria-label={text(locale, "New collection name", "新建收藏夹名称")}
            />
          </label>
          {notice ? <small role="status">{notice}</small> : null}
          <div className="grid shrink-0 gap-1 max-sm:grid-cols-2 max-sm:[&>button]:h-8 max-sm:[&>button]:px-1 max-sm:[&>button]:text-[11px]">
            <Button size="sm" disabled={busy} onClick={() => void save()}>
              {chosen.size || name.trim()
                ? text(locale, "Save folders", "保存分类")
                : text(locale, "Keep unfiled", "暂不分类")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={async () => {
                if (!item) return;
                const session = generation.current;
                setBusy(true);
                try {
                  const result = await withSavedMutation(() => {
                    if (item.scope !== savedScope()) throw Error();
                    return removeLocalItems(new Set([item.key]));
                  });
                  if (!result.keys.length || item.scope !== savedScope())
                    return;
                  if (session === generation.current) setItem(null);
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
              {text(locale, "Remove from favorites", "取消此项收藏")}
            </Button>
          </div>
          <Popover.Arrow className="[fill:var(--surface)]" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
