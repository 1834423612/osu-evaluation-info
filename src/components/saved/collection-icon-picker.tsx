"use client";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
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
      <ToggleGroup
        type="single"
        value={category}
        onValueChange={(next) => {
          if (next) setCategory(next);
        }}
        aria-label={text(locale, "Icon category", "图标类别")}
        size="sm"
        spacing={1}
      >
        {[
          { id: "all", en: "All", zh: "全部" },
          ...collectionIconCategories,
        ].map((item) => (
          <ToggleGroupItem value={item.id} key={item.id}>
            {text(locale, item.en, item.zh)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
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
      <ToggleGroup
        type="single"
        value={selected.id}
        onValueChange={(next) => {
          if (next) onChange(next);
        }}
        aria-label={text(locale, "Choose icon", "选择图标")}
        spacing={1}
        variant="outline"
        disabled={disabled}
        className="grid max-h-48 w-full grid-cols-[repeat(auto-fill,minmax(44px,1fr))] overflow-y-auto p-1"
      >
        {icons.map((icon) => (
          <ToggleGroupItem
            value={icon.id}
            key={icon.id}
            className="relative min-h-11 px-0"
            title={text(locale, icon.label, icon.zh)}
            aria-label={text(locale, icon.label, icon.zh)}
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
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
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
