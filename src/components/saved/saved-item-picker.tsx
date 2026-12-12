"use client";
import { SavedItemContext } from "@/components/saved/saved-item-context";
import { SelectionCheckbox } from "./selection-checkbox";
import {
  itemKey,
  itemTitle,
  itemKindName,
  type ExchangeItem,
} from "@/lib/saved/exchange";
import { text, type Locale } from "@/lib/i18n";
export function SavedItemPicker({
  items,
  picked,
  onChange,
  locale,
  disabled = false,
}: {
  items: ExchangeItem[];
  picked: Set<string>;
  onChange: (value: Set<string>) => void;
  locale: Locale;
  disabled?: boolean;
}) {
  return (
    <div className="mb-2 min-w-0">
      <div className="flex items-center justify-between gap-3 border-b border-border pb-3 text-control font-medium [&>span]:text-meta [&>span]:whitespace-nowrap [&>span]:text-muted-foreground [&>span]:tabular-nums">
        <SelectionCheckbox
          keys={items.map(itemKey)}
          selected={picked}
          onChange={onChange}
          label={text(locale, "Select all", "全选")}
          disabled={disabled}
        />
        <span role="status">
          {picked.size} / {items.length} {text(locale, "selected", "项已选")}
        </span>
      </div>
      <ul className="max-h-[min(42dvh,22rem)] divide-y divide-border overflow-y-auto overscroll-contain pr-2 text-control [&_li]:py-3 [&_small]:mt-1 [&_small]:block [&_small]:text-meta [&_small]:leading-relaxed [&_small]:text-muted-foreground [&_strong]:block [&_strong]:font-semibold [&_strong]:wrap-anywhere">
        {items.map((item) => {
          const key = itemKey(item);
          return (
            <li key={key}>
              <label className="flex min-w-0 [flex:1] cursor-pointer items-center gap-3 [&_+_a]:inline-flex [&_+_a]:min-h-11 [&_+_a]:min-w-11 [&_+_a]:[flex:0_0_auto] [&_+_a]:items-center [&_+_a]:justify-center [&_+_a]:p-2.5">
                <input
                  className="h-4.5 w-4.5 shrink-0 [accent-color:var(--primary,_#ba0c2f)]"
                  type="checkbox"
                  disabled={disabled}
                  checked={picked.has(key)}
                  onChange={() => {
                    const next = new Set(picked);
                    if (next.has(key)) next.delete(key);
                    else next.add(key);
                    onChange(next);
                  }}
                />
                <span className="min-w-0 wrap-anywhere">
                  <strong>{itemTitle(item)}</strong>
                  <small>
                    {itemKindName(item.kind, locale)} ·{" "}
                    <SavedItemContext item={item} locale={locale} />
                  </small>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
