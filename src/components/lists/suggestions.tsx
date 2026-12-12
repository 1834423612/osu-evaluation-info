import { useEffect, useId, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import {
  normalized,
  suggestions,
  type AudienceField,
} from "@/lib/lists/suggestions";

type Props = {
  locale: Locale;
  label: string;
  hint: string;
  icon: string;
  value: string;
  field: AudienceField | "tags";
  change: (value: string) => void;
  selected?: string[];
  add?: (value: string) => void;
};

/** Values are editable even when no preset fits. Keep focus in the input while navigating the popup. */
export function SuggestionField({
  locale,
  label,
  hint,
  icon,
  value,
  field,
  change,
  selected = [],
  add,
}: Props) {
  const id = useId(),
    input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false),
    [filter, setFilter] = useState(false),
    [index, setIndex] = useState(-1),
    [above, setAbove] = useState(false);
  const t = (en: string, zh: string) => text(locale, en, zh);
  const topic = field === "tags";
  const has = (v: string) =>
    selected.some((tag) => normalized(tag) === normalized(v));
  const options = suggestions(
    field,
    filter || topic ? value : "",
    locale,
  ).filter((o) => !has(o.value));
  const custom = value.trim();
  const duplicate = has(custom);
  const entries = options.map((o) => ({ ...o, custom: false }));
  if (
    custom &&
    !duplicate &&
    !entries.some((o) => normalized(o.value) === normalized(custom))
  ) {
    entries.push({ value: custom, alt: "", custom: true });
  }
  const visible =
    open && entries.length > 0 && (!topic || !!custom || index >= 0);
  useEffect(() => {
    if (!visible) return;
    const viewport = window.visualViewport;
    function place() {
      const bounds = input.current?.getBoundingClientRect();
      if (!bounds) return;
      const top = bounds.top - (viewport?.offsetTop ?? 0);
      const below = (viewport?.height ?? innerHeight) - top - bounds.height;
      const sticky =
        document.querySelector("header.app-header")?.getBoundingClientRect()
          .bottom ?? 0;
      const aboveRoom = top - sticky - 64;
      setAbove(below < 225 && aboveRoom > below);
    }
    place();
    viewport?.addEventListener("resize", place);
    viewport?.addEventListener("scroll", place);
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      viewport?.removeEventListener("resize", place);
      viewport?.removeEventListener("scroll", place);
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [visible]);
  function reveal(search: boolean) {
    setFilter(search);
    setOpen(true);
    setIndex(-1);
  }
  function choose(v: string) {
    const next = v.trim();
    if (topic) {
      if (!next || has(next)) return;
      add?.(next);
      change("");
    } else change(v);
    setOpen(false);
    setIndex(-1);
  }
  function step(dir: 1 | -1) {
    if (!open) reveal(false);
    if (!entries.length) return;
    const current =
      index < 0
        ? dir === 1
          ? 0
          : entries.length - 1
        : (index + dir + entries.length) % entries.length;
    setIndex(current);
    requestAnimationFrame(() =>
      document
        .getElementById(id + "-" + current)
        ?.scrollIntoView({ block: "nearest" }),
    );
  }
  return (
    <div
      className="group/option relative min-w-0 border-b border-[#ded7ce] transition-colors focus-within:border-primary hover:border-[#a7958b] max-md:flex max-md:items-center max-md:gap-x-4 md:pt-2"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <label
        htmlFor={id}
        className={
          topic
            ? "sr-only"
            : "flex shrink-0 cursor-text items-center gap-2 text-control font-medium text-[#5c5159] group-focus-within/option:text-primary max-md:min-h-12 max-md:basis-[32%] md:text-meta"
        }
      >
        <Iconify iconify={icon} size={15} />
        {label}
      </label>
      <div className="flex min-w-0 flex-1 items-center text-control">
        {topic && (
          <Iconify
            iconify="lucide:search"
            className="mr-2 shrink-0 text-muted-foreground"
            size={17}
          />
        )}
        <input
          ref={input}
          id={id}
          className="h-11 w-full min-w-0 flex-1 truncate bg-transparent text-control font-medium text-foreground outline-none! placeholder:font-normal placeholder:text-[#796e71] focus:text-clip max-sm:text-body"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={visible}
          aria-controls={visible ? id + "-list" : undefined}
          aria-activedescendant={
            visible && index >= 0 ? id + "-" + index : undefined
          }
          title={value || undefined}
          placeholder={hint}
          value={value}
          maxLength={topic ? 24 : 80}
          onChange={(e) => {
            change(e.target.value);
            reveal(true);
          }}
          onFocus={() => reveal(false)}
          onClick={() => {
            if (!open) reveal(false);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === "Escape" && open) {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
            }
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              step(e.key === "ArrowDown" ? 1 : -1);
            }
            if (e.key === "Enter") {
              e.preventDefault();
              if (visible && entries[index]) choose(entries[index].value);
              else if (custom) choose(custom);
              else setOpen(false);
            }
          }}
        />
        {value && (
          <button
            onMouseDown={(e) => e.preventDefault()}
            type="button"
            className="grid size-11 shrink-0 cursor-pointer place-items-center text-muted-foreground hover:text-primary md:w-8"
            aria-label={t("Clear ", "清空") + label}
            onClick={() => {
              change("");
              input.current?.focus();
              reveal(false);
            }}
          >
            <Iconify iconify="lucide:x" size={16} />
          </button>
        )}
        <button
          type="button"
          tabIndex={topic ? 0 : -1}
          onMouseDown={(e) => e.preventDefault()}
          aria-label={
            topic
              ? t("Add topic", "添加标签")
              : t("Show options for ", "选择") + label
          }
          className="-mr-1 grid size-11 shrink-0 cursor-pointer place-items-center text-[#4b4052] hover:text-primary disabled:cursor-default disabled:text-[#938c91] md:w-9"
          aria-expanded={topic ? undefined : visible}
          aria-controls={visible && !topic ? id + "-list" : undefined}
          disabled={topic && (!custom || duplicate)}
          onClick={() => {
            if (topic) choose(custom);
            else if (open) setOpen(false);
            else {
              input.current?.focus();
              reveal(false);
            }
          }}
        >
          <Iconify
            iconify={
              topic
                ? "lucide:plus"
                : open
                  ? "lucide:chevron-up"
                  : "lucide:chevron-down"
            }
            size={17}
          />
        </button>
      </div>
      {duplicate && (
        <span role="status" className="text-meta text-primary max-sm:sr-only">
          {t("Already added", "已添加这个标签")}
        </span>
      )}
      {visible && (
        <div
          role="listbox"
          id={id + "-list"}
          aria-label={label}
          className={
            "absolute left-0 z-30 max-h-[min(16rem,35dvh)] w-full min-w-[min(17rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-lg border border-[#cfc3b8] bg-white p-1 shadow-popover " +
            (above ? "bottom-[calc(100%+4px)]" : "top-[calc(100%+4px)]")
          }
        >
          {entries.map((entry, i) => (
            <div
              key={entry.value}
              id={id + "-" + i}
              role="option"
              aria-selected={index === i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(entry.value)}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-control hover:bg-[#f7f2eb] aria-selected:bg-[#f8e8e4] aria-selected:text-primary"
            >
              <span className="min-w-0 flex-1 wrap-anywhere">
                {entry.custom ? (
                  <span className="flex items-center gap-2 font-medium text-primary">
                    <Iconify
                      iconify="lucide:plus"
                      size={15}
                      className="shrink-0"
                    />
                    {t("Use “", "自定义「") + entry.value + t("”", "」")}
                  </span>
                ) : (
                  entry.value
                )}
                {entry.alt && field === "major" && (
                  <span className="block text-meta text-muted-foreground">
                    {entry.alt}
                  </span>
                )}
              </span>
              {!entry.custom &&
                normalized(value) === normalized(entry.value) && (
                  <Iconify
                    iconify="lucide:check"
                    size={16}
                    className="text-primary"
                  />
                )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function TopicField({
  locale,
  tags,
  change,
  draft,
  setDraft,
}: {
  locale: Locale;
  tags: string[];
  change: (values: string[]) => void;
  draft: string;
  setDraft: (value: string) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [more, setMore] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const choices = suggestions("tags", "", locale).filter(
    (o) => !tags.some((v) => normalized(o.value) === normalized(v)),
  );
  function add(v: string) {
    if (
      tags.length < 8 &&
      !tags.some((tag) => normalized(tag) === normalized(v))
    )
      change([...tags, v]);
  }
  const inputId = useId();
  const active = tags.length > 0;
  return (
    <section
      aria-label={t("Topics", "主题标签")}
      className="border-b border-[#c9beb4] py-1.5"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-0.5">
        <button
          type="button"
          className="flex min-h-11 shrink-0 items-center gap-2 text-control font-semibold text-[#4d404c] transition-colors hover:text-primary aria-expanded:text-primary"
          aria-expanded={more}
          aria-controls={inputId}
          aria-label={
            more
              ? t("Done with topics", "选好了")
              : t("Edit topics", "选择标签")
          }
          onClick={() => {
            if (more && draft.trim()) {
              add(draft.trim());
              setDraft("");
            }
            if (more) setShowAll(false);
            setMore(!more);
          }}
        >
          <Iconify iconify={more ? "lucide:check" : "lucide:tags"} size={17} />
          {more
            ? t("Done", "选好了")
            : active
              ? t("Edit topics", "选择标签")
              : t("Add topics", "添加标签")}
          {!more && <Iconify iconify="lucide:chevron-down" size={14} />}
        </button>
        {tags.map((tag) => (
          <button
            type="button"
            key={tag}
            className="group inline-flex min-h-11 max-w-full cursor-pointer items-center gap-1.5 text-control font-medium wrap-anywhere text-[#703046] hover:text-primary"
            aria-label={t("Remove ", "移除") + tag}
            onClick={() => change(tags.filter((v) => v !== tag))}
          >
            <span aria-hidden className="text-[#b46878]">
              #
            </span>
            {tag}
            <Iconify
              iconify="lucide:x"
              size={14}
              className="shrink-0 text-[#8d7678] group-hover:text-primary"
            />
          </button>
        ))}
        {!active &&
          !more &&
          choices.slice(0, 4).map(({ value }, index) => (
            <button
              type="button"
              key={value}
              className={
                "inline-flex min-h-11 min-w-0 items-center gap-1 text-control text-[#736667] hover:text-primary " +
                (index > 1
                  ? "max-lg:hidden"
                  : index === 1
                    ? "max-[440px]:hidden"
                    : "")
              }
              onClick={() => add(value)}
            >
              <Iconify iconify="lucide:plus" size={14} />
              {value}
            </button>
          ))}
        {(active || more) && (
          <span
            className="ml-auto text-meta text-muted-foreground tabular-nums"
            aria-live="polite"
          >
            {tags.length}/8
          </span>
        )}
      </div>
      <div id={inputId} hidden={!more} className="pb-3">
        {tags.length < 8 ? (
          <>
            <SuggestionField
              field="tags"
              label={t("Topic", "主题标签")}
              hint={t(
                "Find a topic or type your own",
                "搜索标签，或输入自定义标签",
              )}
              icon="lucide:tags"
              locale={locale}
              value={draft}
              change={setDraft}
              selected={tags}
              add={add}
            />
            <div className="mt-1.5 flex flex-wrap gap-x-2">
              {(showAll ? choices : choices.slice(0, 12)).map(({ value }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => add(value)}
                  className="group inline-flex min-h-11 max-w-full cursor-pointer items-center text-control"
                >
                  <span className="flex items-center gap-1 rounded-sm bg-[#f4efe6] px-2 py-1 text-[#514449] transition-colors group-hover:bg-[#fbe2df] group-hover:text-primary">
                    <Iconify iconify="lucide:plus" size={14} />
                    {value}
                  </span>
                </button>
              ))}
              {choices.length > 12 && (
                <button
                  type="button"
                  aria-expanded={showAll}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-control font-medium text-primary underline-offset-4 hover:underline"
                  onClick={() => setShowAll(!showAll)}
                >
                  {showAll
                    ? t("Show fewer", "收起更多标签")
                    : t(
                        `Show ${choices.length - 12} more`,
                        `更多标签（${choices.length - 12}）`,
                      )}
                  <Iconify
                    iconify={
                      showAll ? "lucide:chevron-up" : "lucide:chevron-down"
                    }
                    size={15}
                  />
                </button>
              )}
            </div>
          </>
        ) : (
          <p className="text-control text-muted-foreground">
            {t(
              "Remove a topic to choose another.",
              "移除一个标签后可以继续选择。",
            )}
          </p>
        )}
      </div>
    </section>
  );
}
