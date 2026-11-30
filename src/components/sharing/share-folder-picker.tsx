"use client";
import { SavedItemContext } from "@/components/saved/saved-item-context";
import { SearchField } from "@/components/ui/search-field";
import { useId, useState } from "react";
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
import type { ShareGroup, ShareSelection } from "@/lib/saved/share-selection";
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
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(new Set(activeId ? [activeId] : []));
  const needle = query.trim().toLocaleLowerCase();
  const name = (group: ShareGroup) =>
    group.collection?.name ?? text(locale, "Unfiled items", "未分类收藏");
  const matches = (group: ShareGroup) =>
    group.items.filter(
      (item) =>
        !needle ||
        `${name(group)} ${group.collection?.tags.join(" ") ?? ""} ${itemTitle(item)} ${itemContext(item)} ${itemKindName(item.kind, locale)}`
          .toLocaleLowerCase()
          .includes(needle),
    );
  const visible = groups.filter((group) => matches(group).length);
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
            disabled={disabled}
            onClick={() =>
              onChange(
                Object.fromEntries(
                  groups.map((group) => [group.id, group.items.map(itemKey)]),
                ),
              )
            }
          >
            {text(locale, "All folders", "全部选择")}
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
      <label className="flex items-center gap-[9px] rounded-[10px] bg-card p-[10px_12px] text-muted-foreground [border:1px_solid_var(--line)] [&_button]:grid [&_button]:[place-items:center] [&_button]:bg-transparent [&_button]:p-1 [&_button]:[color:inherit] [&_button]:[border:0] [&_input]:w-full [&_input]:min-w-0 [&_input]:bg-transparent [&_input]:text-meta [&_input]:text-foreground [&_input]:[outline:0] [&_input]:[border:0] [&:focus-within]:border-primary">
        <Iconify iconify="lucide:search" size={16} />
        <SearchField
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
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label={text(locale, "Clear search", "清除搜索")}
          >
            <Iconify iconify="lucide:x" size={14} />
          </button>
        ) : null}
      </label>
      <div className="mt-3 grid max-h-[min(55dvh,_620px)] gap-2.5 overflow-y-auto [overscroll-behavior:contain] p-[1px_5px_3px_1px] max-[760px]:max-h-[42dvh]">
        {visible.map((group) => {
          const picked = new Set(selection[group.id] ?? []),
            keys = group.items.map(itemKey);
          const count = keys.filter((key) => picked.has(key)).length;
          const opened = expanded.has(group.id) || !!needle;
          const id = `${prefix}-${group.id}`;
          return (
            <section
              className="min-w-0 rounded-[12px] bg-card [border:1px_solid_var(--line)] [transition:border-color_160ms,_background_160ms] [&[data-selected]]:[border-color:color-mix(in_srgb,_var(--primary)_42%,_var(--line))] [&[data-selected]]:[background:color-mix(in_srgb,_var(--primary)_3%,_var(--surface))] [@media_(prefers-reduced-motion:_reduce)]:[transition:none]"
              key={group.id}
              data-selected={count > 0 || undefined}
            >
              <div className="flex items-center gap-2.5 p-[13px] [&_>_label]:m-0 [&_>_label]:w-4.5 [&_>_label]:[flex:0_0_18px] [&_>_label]:gap-0 [&_>_label]:[font-size:0]">
                <SelectionCheckbox
                  keys={keys}
                  selected={picked}
                  onChange={(next) =>
                    onChange({ ...selection, [group.id]: [...next] })
                  }
                  label={text(
                    locale,
                    `Share all of ${name(group)}`,
                    `分享整个${name(group)}`,
                  )}
                  disabled={disabled}
                />
                <span className="grid h-[35px] w-[35px] shrink-0 [place-items:center] rounded-[9px] text-primary [background:color-mix(in_srgb,_var(--primary)_7%,_var(--surface))]">
                  <CollectionIcon icon={group.collection?.icon} size={20} />
                </span>
                <button
                  className="flex min-w-0 [flex:1] cursor-pointer items-center justify-between gap-2.5 bg-transparent p-0 text-left text-foreground [border:0] [&_>_span]:min-w-0 [&_em]:text-primary [&_em]:[font-style:normal] [&_small]:mt-[3px] [&_small]:flex [&_small]:flex-wrap [&_small]:items-center [&_small]:gap-1.5 [&_small]:text-meta [&_small]:leading-[1.5] [&_small]:text-muted-foreground [&_strong]:block [&_strong]:text-control [&_strong]:wrap-anywhere [&_svg]:shrink-0 [&_svg]:[transition:transform_180ms] [&_svg[data-open='true']]:[transform:rotate(180deg)] [@media_(prefers-reduced-motion:_reduce)]:[&_svg]:[transition:none]"
                  type="button"
                  aria-expanded={opened}
                  aria-controls={id}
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
                <div className="flex flex-wrap gap-[5px] p-[0_13px_10px_76px] [&_span]:rounded-[5px] [&_span]:p-[2px_7px] [&_span]:text-meta [&_span]:wrap-anywhere [&_span]:text-muted-foreground [&_span]:[background:color-mix(in_srgb,_var(--ink)_5%,_var(--surface))]">
                  {group.collection.tags.map((tag) => (
                    <span key={tag}>{tag}</span>
                  ))}
                </div>
              ) : null}
              {opened ? (
                <ul
                  className="m-0 p-[3px_13px_7px] [border-top:1px_solid_var(--line)] [list-style:none] [&_li_+_li]:[border-top:1px_solid_color-mix(in_srgb,_var(--line)_60%,_transparent)]"
                  id={id}
                >
                  {matches(group).map((item) => {
                    const key = itemKey(item);
                    return (
                      <li key={key}>
                        <label className="flex min-w-0 cursor-pointer items-center gap-2.5 p-[11px_0] [&_>_span]:min-w-0 [&_>_span]:[flex:1] [&_em]:shrink-0 [&_em]:rounded-[5px] [&_em]:p-[3px_6px] [&_em]:text-meta [&_em]:text-muted-foreground [&_em]:[font-style:normal] [&_em]:[background:color-mix(in_srgb,_var(--ink)_5%,_var(--surface))] [&_small]:mt-0.5 [&_small]:block [&_small]:text-meta [&_small]:leading-[1.5] [&_small]:wrap-anywhere [&_small]:text-muted-foreground [&_strong]:block [&_strong]:text-meta [&_strong]:leading-[1.5] [&_strong]:font-medium [&_strong]:wrap-anywhere">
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
                            <small><SavedItemContext item={item} locale={locale} /></small>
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
