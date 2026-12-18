"use client";
import { SavedItemContext } from "@/components/saved/saved-item-context";
import { SearchField } from "@/components/ui/search-field";
import { useId, useMemo, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { CollectionIcon } from "@/components/saved/collection-icon";
import { SelectionCheckbox } from "@/components/saved/selection-checkbox";
import { Button } from "@/components/ui/button";
import {
  itemKey,
  itemTitle,
  itemContext,
  itemKindName,
} from "@/lib/saved/exchange";
import { text, type Locale } from "@/lib/i18n";
import { createLocalTextIndex } from "@/lib/search/local-text";
import type { ShareGroup, ShareSelection } from "@/lib/saved/share-selection";
function folderName(group: ShareGroup, locale: Locale) {
  return group.collection?.name ?? text(locale, "Unfiled items", "未分类收藏");
}
export function ShareFolderPicker({
  groups,
  selection,
  onChange,
  locale,
  activeId,
  disabled,
}: {
  groups: ShareGroup[];
  selection: ShareSelection;
  onChange: (value: ShareSelection) => void;
  locale: Locale;
  activeId?: string;
  disabled: boolean;
}) {
  const prefix = useId();
  const field = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(new Set(activeId ? [activeId] : []));
  const needle = query.trim();
  const name = (group: ShareGroup) => folderName(group, locale);
  const folderIndex = useMemo(
    () =>
      createLocalTextIndex(
        groups.flatMap((group) => group.items.map((item) => ({ group, item }))),
        ({ group, item }) => [
          folderName(group, locale),
          ...(group.collection?.tags ?? []),
          itemTitle(item),
          itemContext(item),
          itemKindName(item.kind, locale),
        ],
      ),
    [groups, locale],
  );
  // Match each folder membership separately. Another folder's tags must never
  // cause the same item to be shared from an unrelated folder.
  const visible = useMemo(() => {
    const matches = new Map<ShareGroup, ShareGroup["items"]>();
    for (const { group, item } of folderIndex.filter(needle)) {
      const items = matches.get(group) ?? [];
      items.push(item);
      matches.set(group, items);
    }
    return [...matches];
  }, [folderIndex, needle]);
  function selectVisible() {
    const next = { ...selection };
    for (const [group, items] of visible)
      next[group.id] = [
        ...new Set([...(next[group.id] ?? []), ...items.map(itemKey)]),
      ];
    onChange(next);
  }
  return (
    <section
      className="min-w-0"
      aria-label={text(locale, "Choose folders and items", "选择分类与内容")}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 [&_h3]:m-0 [&_h3]:flex [&_h3]:items-center [&_h3]:gap-2 [&_h3]:text-card-title [&_h3]:font-semibold">
        <h3>
          <Iconify iconify="lucide:folder-open" size={17} />
          {text(locale, "Choose what to share", "选择分享内容")}
        </h3>
        <div className="flex items-center gap-0.5 [&_button]:px-2 [&_button]:text-meta">
          <Button
            variant="ghost"
            size="sm"
            disabled={disabled || !visible.length}
            onClick={selectVisible}
          >
            {needle
              ? text(locale, "Select matches", "选择匹配项")
              : text(locale, "All folders", "全部选择")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={
              disabled || !Object.values(selection).some((keys) => keys.length)
            }
            onClick={() => onChange({})}
          >
            {text(locale, "Clear", "清空")}
          </Button>
        </div>
      </div>
      <div className="flex min-h-11 items-center gap-2 rounded-md border border-border bg-card px-3 text-muted-foreground focus-within:border-primary focus-within:outline-2 focus-within:outline-ring/40">
        <Iconify iconify="lucide:search" size={16} />
        <SearchField
          ref={field}
          className="min-w-0 flex-1 bg-transparent text-control text-foreground outline-none max-sm:text-body [&::-webkit-search-cancel-button]:hidden"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={text(
            locale,
            "Find a folder, course or instructor",
            "查找分类、课程或教师",
          )}
          aria-label={text(locale, "Search sharing contents", "搜索分享内容")}
        />
        {query ? (
          <Button
            variant="ghost"
            size="icon-sm"
            type="button"
            onClick={() => {
              setQuery("");
              field.current?.focus();
            }}
            aria-label={text(locale, "Clear search", "清除搜索")}
          >
            <Iconify iconify="lucide:x" size={14} />
          </Button>
        ) : null}
      </div>
      <div className="mt-2 grid max-h-[min(55dvh,620px)] gap-2 overflow-y-auto overscroll-contain py-1 pr-1 max-[760px]:max-h-[40dvh]">
        {visible.map(([group, items]) => {
          const picked = new Set(selection[group.id] ?? []),
            keys = group.items.map(itemKey);
          const count = keys.filter((key) => picked.has(key)).length;
          const opened = expanded.has(group.id) || !!needle;
          const id = `${prefix}-${group.id}`;
          return (
            <section
              className="min-w-0 rounded-lg border border-border bg-card data-selected:border-primary/35 data-selected:bg-accent/25"
              key={group.id}
              data-selected={count > 0 || undefined}
            >
              <div className="flex items-center gap-2.5 px-3 py-2 [&_>_label]:m-0 [&_>_label]:w-4.5 [&_>_label]:[flex:0_0_18px] [&_>_label]:gap-0 [&_>_label]:[font-size:0]">
                <SelectionCheckbox
                  keys={needle ? items.map(itemKey) : keys}
                  selected={picked}
                  onChange={(next) =>
                    onChange({ ...selection, [group.id]: [...next] })
                  }
                  label={
                    needle
                      ? text(
                          locale,
                          `Share matches from ${name(group)}`,
                          `分享${name(group)}的匹配项`,
                        )
                      : text(
                          locale,
                          `Share all of ${name(group)}`,
                          `分享整个${name(group)}`,
                        )
                  }
                  disabled={disabled}
                />
                <span className="shrink-0 text-primary">
                  <CollectionIcon icon={group.collection?.icon} size={20} />
                </span>
                <button
                  className="flex min-w-0 [flex:1] cursor-pointer items-center justify-between gap-2.5 bg-transparent p-0 text-left text-foreground [border:0] [&_>_span]:min-w-0 [&_em]:text-primary [&_em]:[font-style:normal] [&_small]:mt-[3px] [&_small]:flex [&_small]:flex-wrap [&_small]:items-center [&_small]:gap-1.5 [&_small]:text-meta [&_small]:leading-[1.5] [&_small]:text-muted-foreground [&_strong]:block [&_strong]:text-control [&_strong]:wrap-anywhere [&_svg]:shrink-0 [&_svg]:[transition:transform_180ms] [&_svg[data-open='true']]:[transform:rotate(180deg)] [@media_(prefers-reduced-motion:_reduce)]:[&_svg]:[transition:none]"
                  type="button"
                  aria-expanded={opened}
                  aria-controls={opened ? id : undefined}
                  disabled={!!needle}
                  onClick={() =>
                    setExpanded((current) => {
                      const next = new Set(current);
                      if (next.has(group.id)) next.delete(group.id);
                      else next.add(group.id);
                      return next;
                    })
                  }
                >
                  <span>
                    <strong>{name(group)}</strong>
                    <small>
                      {count
                        ? text(
                            locale,
                            `${count} of ${keys.length} selected`,
                            `已选 ${count} / ${keys.length} 项`,
                          )
                        : text(
                            locale,
                            `${keys.length} items · select folder or expand`,
                            `${keys.length} 项 · 整组选中或展开选择`,
                          )}
                      {count > 0 && count < keys.length ? (
                        <em>{text(locale, "Partial folder", "部分分享")}</em>
                      ) : null}
                    </small>
                  </span>
                  <Iconify
                    iconify="lucide:chevron-down"
                    size={17}
                    data-open={opened}
                  />
                </button>
              </div>
              {group.collection?.tags.length ? (
                <div className="flex flex-wrap gap-x-2 pb-2 pl-16 text-meta wrap-anywhere text-muted-foreground">
                  {group.collection.tags.map((tag) => (
                    <span key={tag}>{tag}</span>
                  ))}
                </div>
              ) : null}
              {opened ? (
                <ul
                  className="ml-5 divide-y divide-border border-t border-border px-2"
                  id={id}
                >
                  {items.map((item) => {
                    const key = itemKey(item);
                    return (
                      <li key={key}>
                        <label className="flex min-w-0 cursor-pointer items-center gap-2.5 py-2.5 text-meta wrap-anywhere [&_em]:shrink-0 [&_em]:text-muted-foreground [&_em]:not-italic [&_label]:min-w-0 [&_small]:mt-0.5 [&_small]:block [&_small]:text-meta [&_small]:text-muted-foreground [&_span]:min-w-0 [&_strong]:font-medium [&>span]:flex-1">
                          <input
                            type="checkbox"
                            className="h-4.5 w-4.5 shrink-0 [accent-color:var(--primary,_#ba0c2f)]"
                            checked={picked.has(key)}
                            disabled={disabled}
                            onChange={() => {
                              const next = new Set(picked);
                              if (next.has(key)) next.delete(key);
                              else next.add(key);
                              onChange({ ...selection, [group.id]: [...next] });
                            }}
                          />
                          <span>
                            <strong>{itemTitle(item)}</strong>
                            <small>
                              <SavedItemContext item={item} locale={locale} />
                            </small>
                          </span>
                          <em>{itemKindName(item.kind, locale)}</em>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </section>
          );
        })}
        {!visible.length ? (
          <p className="course-credits preview-summary-label helper-text p-[24px_12px] text-center text-meta text-muted-foreground">
            {text(locale, "No matching saved items.", "没有匹配的收藏内容。")}
          </p>
        ) : null}
      </div>
    </section>
  );
}
