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
    <div className="m-[18px_0] overflow-hidden rounded-[12px] [border:1px_solid_var(--line)]">
      <div className="flex items-center justify-between gap-3 p-[13px_15px] text-meta [background:var(--subtle-surface)] [border-bottom:1px_solid_var(--line)] [&_>_span]:whitespace-nowrap [&_>_span]:text-muted-foreground [&_>_span]:tabular-nums">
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
      <ul className="m-0 max-h-60 overflow-y-auto [overscroll-behavior:contain] p-0 [list-style:none] [&_li]:p-[12px_15px] [&_li]:[border-bottom:1px_solid_var(--line)] [&_li:last-child]:[border-bottom:0] [&_small]:block [&_small]:text-meta [&_small]:leading-[1.7] [&_small]:text-muted-foreground [&_strong]:block [&_strong]:text-meta [&_strong]:leading-[1.6] [&_strong]:font-semibold [&_strong]:wrap-anywhere">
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
                <span>
                  <strong>{itemTitle(item)}</strong>
                  <small>
                    {itemKindName(item.kind, locale)} · <SavedItemContext item={item} locale={locale} />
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
