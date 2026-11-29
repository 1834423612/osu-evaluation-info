"use client";
import { SearchField } from "@/components/ui/search-field";
import { useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { CollectionIcon } from "./collection-icon";
import {
  collectionIconCatalog,
  collectionIconCategories,
  findCollectionIcons,
} from "@/lib/saved/collection-icon-catalog";
import { text, type Locale } from "@/lib/i18n";
export function CollectionIconPicker({
  locale,
  value,
  onChange,
  disabled = false,
}: {
  locale: Locale;
  value?: string;
  onChange: (icon: string) => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const selected =
    collectionIconCatalog.find((icon) => icon.id === value) ??
    collectionIconCatalog[0];
  const icons = findCollectionIcons(query, category);
  return (
    <section className="min-w-0 [&_>_input]:w-full [&_>_input]:min-w-0 [&_h3]:m-[14px_0_8px] [&_h3]:text-card-title [&_h3]:font-semibold">
      <h3>{text(locale, "Collection icon", "分组图标")}</h3>
      <div className="mb-3 flex items-center gap-3 rounded-[12px] p-3 text-foreground [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [&_small]:mt-[3px] [&_small]:block [&_small]:text-meta [&_small]:text-muted-foreground [&_strong]:block [&_strong]:text-control">
        <span className="grid h-11 w-11 shrink-0 [place-items:center] rounded-[10px] bg-accent text-accent-foreground">
          <CollectionIcon icon={selected.id} size={24} />
        </span>
        <span>
          <strong>{text(locale, selected.label, selected.zh)}</strong>
          <small>{text(locale, "Selected icon", "当前图标")}</small>
        </span>
      </div>
      <SearchField
        className="min-h-10.5 w-full rounded-[8px] bg-card p-[9px_12px] text-control text-foreground [border:1px_solid_var(--line)] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px]"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.preventDefault();
        }}
        placeholder={text(
          locale,
          "Search icons, e.g. book, lab, music",
          "搜索图标，例如：书、实验、音乐",
        )}
        aria-label={text(locale, "Find collection icon", "查找分组图标")}
      />
      <div
        className="mt-2.5 flex flex-wrap gap-1.5 [&_button]:min-h-9 [&_button]:rounded-[20px] [&_button]:bg-card [&_button]:p-[7px_10px] [&_button]:text-meta [&_button]:text-secondary-foreground [&_button]:[border:1px_solid_var(--line)] [&_button:focus-visible]:[outline:2px_solid_var(--ring)] [&_button:focus-visible]:outline-offset-[2px] [&_button[aria-pressed='true']]:[border-color:var(--accent-border)] [&_button[aria-pressed='true']]:bg-accent [&_button[aria-pressed='true']]:text-accent-foreground"
        role="group"
        aria-label={text(locale, "Icon category", "图标类别")}
      >
        {[
          { id: "all", en: "All", zh: "全部" },
          ...collectionIconCategories,
        ].map((item) => (
          <button
            type="button"
            key={item.id}
            aria-pressed={category === item.id}
            onClick={() => setCategory(item.id)}
          >
            {text(locale, item.en, item.zh)}
          </button>
        ))}
      </div>
      <p
        className="m-[10px_0_4px] text-meta leading-[1.6] text-muted-foreground"
        role="status"
      >
        {text(
          locale,
          `${icons.length} icons · available offline`,
          `${icons.length} 个图标 · 可离线使用`,
        )}
      </p>
      <div
        className="grid max-h-60 grid-cols-[repeat(auto-fill,_minmax(44px,_1fr))] gap-2 overflow-y-auto [overscroll-behavior:contain] p-[6px_3px] [&_button]:relative [&_button]:grid [&_button]:[aspect-ratio:1] [&_button]:min-h-11 [&_button]:cursor-pointer [&_button]:[place-items:center] [&_button]:rounded-[10px] [&_button]:bg-card [&_button]:text-secondary-foreground [&_button]:[border:1px_solid_var(--line)] [&_button:disabled]:cursor-default [&_button:disabled]:opacity-[0.55] [&_button:focus-visible]:[outline:2px_solid_var(--ring)] [&_button:focus-visible]:outline-offset-[2px] [&_button:hover]:border-muted-foreground [&_button:hover]:bg-secondary [&_button[aria-pressed='true']]:bg-accent [&_button[aria-pressed='true']]:text-accent-foreground [&_button[aria-pressed='true']]:[border:2px_solid_var(--accent-foreground)]"
        role="group"
        aria-label={text(locale, "Choose icon", "选择图标")}
      >
        {icons.map((icon) => (
          <button
            type="button"
            key={icon.id}
            title={text(locale, icon.label, icon.zh)}
            aria-label={text(locale, icon.label, icon.zh)}
            aria-pressed={selected.id === icon.id}
            disabled={disabled}
            onClick={() => onChange(icon.id)}
          >
            <CollectionIcon icon={icon.id} size={22} />
            {selected.id === icon.id ? (
              <Iconify
                iconify="lucide:check"
                className="absolute top-[3px] right-[3px]"
                size={10}
                aria-hidden="true"
              />
            ) : null}
          </button>
        ))}
      </div>
      {!icons.length ? (
        <p className="m-[10px_0_4px] text-meta leading-[1.6] text-muted-foreground">
          {text(
            locale,
            "No matching icons. Try another word or category.",
            "没有匹配的图标，请尝试其他关键词或类别。",
          )}
        </p>
      ) : null}
    </section>
  );
}
