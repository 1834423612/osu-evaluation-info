import { useRef, useState } from "react";
import { CollectionIcon } from "@/components/saved/collection-icon";
import {
  collectionIconCategories,
  findCollectionIcons,
} from "@/lib/saved/collection-icon-catalog";
import { SearchField } from "@/components/ui/search-field";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { StateNotice } from "@/components/ui/workspace-panel";
import { text, type Locale } from "@/lib/i18n";
import { safeImage } from "@/lib/lists/editor";
import type { ListContent } from "@/lib/lists/model";
import { Cover, RichText } from "./shared";

type Appearance = ListContent["cover"];
export const initialCover = {
  kind: "icon",
  icon: "lucide:book-open",
  background: "#ba0c2f",
  color: "#ffffff",
} as const;

const palettes = [
  ["#ba0c2f", "#ffffff", "Scarlet", "绯红"],
  ["#174d42", "#dbfc93", "Evergreen", "青松"],
  ["#244bc4", "#fff0c2", "Cobalt", "钴蓝"],
  ["#ffc972", "#673407", "Amber", "琥珀"],
  ["#e4cdfc", "#53205d", "Lilac", "丁香"],
  ["#272632", "#f5f1df", "Midnight", "午夜"],
] as const;

export function CoverPicker({
  locale,
  value,
  change,
  close,
}: {
  locale: Locale;
  value: Appearance;
  change: (cover: Appearance) => void;
  close: () => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const icons = findCollectionIcons(query, category);
  const [kind, setKind] = useState(value.kind);
  const [icon, setIcon] = useState(
    value.kind === "icon" ? value : initialCover,
  );
  const [url, setUrl] = useState(value.kind === "url" ? value.url : "");
  const isHex = (v: string) => /^#[a-f0-9]{6}$/i.test(v);
  const valid =
    kind === "icon"
      ? isHex(icon.background) && isHex(icon.color)
      : safeImage(url);
  const result: Appearance =
    kind === "icon" ? icon : { kind: "url", url: url.trim() };
  return (
    <WorkspaceDialog
      open
      onOpenChange={(next) => {
        if (!next) close();
      }}
      title={t("List cover", "课单封面")}
      description={t(
        "Choose a library icon or use an HTTPS image.",
        "选择图标或使用 HTTPS 图片。",
      )}
      closeLabel={t("Close", "关闭")}
      className="w-[min(692px,calc(100vw-32px))] rounded-lg bg-[#fffdf8] [&>div.relative]:py-4 [&>div.relative>p]:sr-only"
      dirty={JSON.stringify(value) !== JSON.stringify(result)}
      detectFormChanges={false}
    >
      <div className="grid min-w-0 grid-cols-[6rem_minmax(0,1fr)] items-center gap-x-4 gap-y-2 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-x-7 sm:[&>span]:row-span-2">
        <Cover value={result} size={224} fluid />
        <div className="flex min-w-0 flex-col justify-center gap-2">
          <ToggleGroup
            aria-label={t("Cover type", "封面类型")}
            type="single"
            value={kind}
            spacing={1}
            className="w-full flex-nowrap gap-2 rounded-none border-b border-[#d8d3cb] [&>button]:min-h-11 [&>button]:flex-auto [&>button]:rounded-none [&>button]:border-b-2 [&>button]:border-transparent [&>button]:px-0 max-sm:[&>button]:text-[0.875rem] [&>button[data-state=on]]:border-primary [&>button[data-state=on]]:bg-transparent"
            onValueChange={(next) => {
              if (next === "url" || next === "icon") setKind(next);
            }}
          >
            <ToggleGroupItem value="icon">
              <Iconify
                iconify="lucide:layout-grid"
                className="hidden sm:block"
              />
              Iconify
            </ToggleGroupItem>
            <ToggleGroupItem value="url">
              <Iconify iconify="lucide:link" className="hidden sm:block" />
              {t("Image URL", "图片链接")}
            </ToggleGroupItem>
          </ToggleGroup>
          {kind === "icon" && (
            <div className="grid grid-cols-6 items-center gap-x-0.5">
              {palettes.map(([background, color, en, zh]) => {
                const selected =
                  icon.background === background && icon.color === color;
                return (
                  <Button
                    key={background}
                    className="group h-11 w-full min-w-0 p-0! hover:bg-transparent"
                    variant="ghost"
                    type="button"
                    title={t(en, zh)}
                    aria-label={t(en, zh)}
                    aria-pressed={selected}
                    onClick={() => setIcon({ ...icon, background, color })}
                  >
                    <span
                      className="relative grid aspect-square w-[80%] max-w-7 place-items-center rounded-full transition-transform group-hover:scale-110 motion-reduce:transition-none"
                      style={{ backgroundColor: background, color }}
                    >
                      {selected ? (
                        <Iconify iconify="lucide:check" strokeWidth={2.5} />
                      ) : (
                        <span
                          className="absolute right-0 bottom-0 size-2.5 rounded-full border border-black/15"
                          style={{ backgroundColor: color }}
                        />
                      )}
                    </span>
                  </Button>
                );
              })}
            </div>
          )}
        </div>
        {kind === "icon" && (
          <div className="col-span-full grid grid-cols-2 gap-x-4 sm:col-auto sm:gap-x-5">
            {(["background", "color"] as const).map((key) => (
              <label
                key={key}
                className="grid min-w-0 gap-1 text-meta font-medium"
              >
                {key === "color"
                  ? t("Icon color", "图标颜色")
                  : t("Background", "背景颜色")}
                <span className="relative block">
                  <span
                    aria-hidden
                    className="pointer-events-none absolute top-1/2 left-2.5 size-5 -translate-y-1/2 rounded-full border border-black/20"
                    style={{
                      backgroundColor: isHex(icon[key])
                        ? icon[key]
                        : "transparent",
                    }}
                  />
                  <Input
                    className="pl-9! font-mono text-meta uppercase"
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={!isHex(icon[key])}
                    value={icon[key]}
                    onChange={(e) => {
                      const hex = e.currentTarget.value
                        .trim()
                        .replace(/^#/, "");
                      if (/^[0-9a-f]{0,6}$/i.test(hex))
                        setIcon({ ...icon, [key]: "#" + hex });
                    }}
                  />
                </span>
                {!isHex(icon[key]) && (
                  <span className="text-destructive">
                    {t(
                      "Use 6 digits, e.g. #BA0C2F",
                      "填写六位色值，如 #BA0C2F",
                    )}
                  </span>
                )}
              </label>
            ))}
          </div>
        )}
        {kind === "icon" ? (
          <div className="col-span-full min-w-0 sm:mt-2">
            <label className="flex w-full items-center gap-2 border-b border-[#22212a] text-muted-foreground focus-within:border-primary">
              <Iconify iconify="lucide:search" className="shrink-0" size={18} />
              <SearchField
                className="h-11 w-full min-w-0 bg-transparent text-foreground focus-visible:outline-none"
                value={query}
                onValueChange={setQuery}
                placeholder={t("Search icons", "搜索图标，如书、实验、音乐")}
                aria-label={t("Find icon", "查找图标")}
              />
            </label>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2">
              <ChoiceSelect
                value={category}
                onValueChange={setCategory}
                aria-label={t("Icon category", "图标类别")}
                className="min-h-11 border-0 bg-transparent px-0 text-primary"
              >
                <option value="all">{t("All categories", "全部类别")}</option>
                {collectionIconCategories.map((item) => (
                  <option value={item.id} key={item.id}>
                    {t(item.en, item.zh)}
                  </option>
                ))}
              </ChoiceSelect>
              <p
                className="text-meta text-muted-foreground tabular-nums"
                role="status"
              >
                {icons.length
                  ? t(
                      icons.length + " local icons",
                      icons.length + " 个本地图标",
                    )
                  : t(
                      "No matching icons. Try another word or category.",
                      "没有匹配的图标，请尝试其他关键词或类别。",
                    )}
              </p>
            </div>
            <ToggleGroup
              type="single"
              value={icon.icon}
              onValueChange={(next) => {
                if (next) setIcon({ ...icon, icon: next });
              }}
              aria-label={t("Choose icon", "选择图标")}
              spacing={1}
              className="grid max-h-[min(30dvh,15.5rem)] w-full grid-cols-5 content-start gap-1 overflow-y-auto overscroll-contain px-1 py-1 min-[440px]:grid-cols-[repeat(auto-fill,minmax(44px,1fr))] sm:max-h-[min(34dvh,16.5rem)] sm:grid-cols-[repeat(auto-fill,minmax(52px,1fr))]"
            >
              {icons.map((item) => (
                <ToggleGroupItem
                  key={item.id}
                  value={item.id}
                  title={t(item.label, item.zh)}
                  aria-label={t(item.label, item.zh)}
                  className="relative min-h-11 px-0 hover:bg-[#ece9e1] data-[state=on]:bg-[#22212a] data-[state=on]:text-white max-sm:min-h-11 sm:min-h-12"
                >
                  <CollectionIcon
                    className="size-[22px]"
                    icon={item.id}
                    size={22}
                  />
                  {item.id === icon.icon && (
                    <Iconify
                      className="absolute top-1 right-1 size-3"
                      iconify="lucide:check"
                    />
                  )}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        ) : (
          <div className="col-span-full min-w-0 sm:col-auto">
            <label className="grid gap-2 text-control font-medium">
              {t("Image URL", "图片链接")}
              <Input
                type="url"
                value={url}
                maxLength={2048}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://…"
                aria-invalid={!valid && !!url}
              />
            </label>
            <p className="mt-3 flex items-start gap-2 text-meta text-muted-foreground">
              <Iconify iconify="lucide:info" size={16} className="shrink-0" />
              {t(
                "The image host receives a request from each viewer.",
                "每位读者的浏览器会向图片网站发送请求。",
              )}
            </p>
            {!valid && url && (
              <StateNotice tone="error">
                {t(
                  "Use a public HTTPS URL without credentials.",
                  "请使用不含登录信息的公共 HTTPS 网址。",
                )}
              </StateNotice>
            )}
          </div>
        )}
      </div>
      <div className="sticky bottom-0 mt-3 flex justify-end border-t border-[#dedbd5] bg-[#fffdf8] pt-4">
        <Button
          className="min-h-11 min-w-32 max-sm:w-full max-sm:text-[0.9375rem]"
          disabled={!valid}
          onClick={() => {
            change(result);
            close();
          }}
        >
          <Iconify iconify="lucide:check" />
          {t("Use cover", "使用封面")}
        </Button>
      </div>
    </WorkspaceDialog>
  );
}

export function DescriptionField({
  locale,
  value,
  change,
}: {
  locale: Locale;
  value: string;
  change: (value: string) => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);
  function format(mark: string) {
    const input = field.current;
    if (!input) return;
    const start = input.selectionStart,
      end = input.selectionEnd;
    const prefix =
      mark === "-"
        ? start && value[start - 1] !== "\n"
          ? "\n- "
          : "- "
        : mark;
    const body = value.slice(start, end) || text(locale, "Text", "文字");
    const next =
      value.slice(0, start) +
      prefix +
      body +
      (mark === "-" ? "" : mark) +
      value.slice(end);
    if (next.length > 4000) return;
    change(next);
    input.focus();
    requestAnimationFrame(() =>
      input.setSelectionRange(
        start + prefix.length,
        start + prefix.length + body.length,
      ),
    );
  }
  return (
    <div
      data-preview={preview || undefined}
      className="group/intro flex min-w-0 flex-col items-stretch"
    >
      <div className="flex min-h-11 items-center justify-between gap-1 text-muted-foreground">
        <label
          htmlFor={preview ? undefined : "course-list-introduction"}
          className="inline-flex min-h-11 cursor-text items-center gap-1.5 text-control font-medium text-muted-foreground group-focus-within/intro:text-primary"
        >
          <Iconify iconify="lucide:pencil" size={15} />
          {text(locale, "Description", "简介")}
        </label>
        <div className="invisible flex items-center gap-0.5 text-muted-foreground group-focus-within/intro:visible group-hover/intro:visible group-data-[preview]/intro:visible">
          {[
            ["**", "lucide:bold", text(locale, "Bold", "粗体")],
            ["*", "lucide:italic", text(locale, "Italic", "斜体")],
            ["-", "lucide:list", text(locale, "Bullet", "项目符号")],
          ].map(([mark, icon, label]) => (
            <Button
              key={mark}
              type="button"
              variant="ghost"
              size="icon-lg"
              className="text-body max-sm:size-10 [&_svg]:size-[18px]!"
              disabled={preview || value.length >= 3995}
              title={label}
              aria-label={label}
              onClick={() => format(mark)}
            >
              {mark === "**" ? (
                <strong>B</strong>
              ) : mark === "*" ? (
                <em>I</em>
              ) : (
                <Iconify iconify={icon} />
              )}
            </Button>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-10 text-control max-[380px]:size-10 max-[380px]:px-0! max-sm:text-[0.875rem]"
            aria-label={
              preview
                ? text(locale, "Write", "编辑")
                : text(locale, "Preview", "预览")
            }
            aria-pressed={preview}
            onClick={() => {
              setPreview(!preview);
              if (preview) requestAnimationFrame(() => field.current?.focus());
            }}
          >
            <Iconify iconify={preview ? "lucide:pencil" : "lucide:eye"} />
            <span className="max-[380px]:hidden">
              {preview
                ? text(locale, "Write", "编辑")
                : text(locale, "Preview", "预览")}
            </span>
          </Button>
        </div>
      </div>
      {preview ? (
        <div id="course-list-introduction" className="min-h-16 py-2 text-body">
          {value ? (
            <RichText value={value} />
          ) : (
            <span className="text-meta text-muted-foreground">
              {text(locale, "No description yet", "还没有填写简介")}
            </span>
          )}
        </div>
      ) : (
        <textarea
          id="course-list-introduction"
          aria-label={text(locale, "Description", "简介")}
          className="block [field-sizing:content] max-h-80 min-h-16 w-full resize-none border-b border-dashed border-[#bfb4ad] bg-transparent pb-2 text-body leading-relaxed placeholder:text-[#716469] hover:border-[#827279] focus:border-solid focus:border-primary focus:outline-none"
          ref={field}
          rows={2}
          maxLength={4000}
          value={value}
          onChange={(e) => change(e.target.value)}
          placeholder={text(
            locale,
            "Who would you recommend these courses to?",
            "写下推荐理由，或提醒大家选课时要注意什么…",
          )}
        />
      )}
    </div>
  );
}
