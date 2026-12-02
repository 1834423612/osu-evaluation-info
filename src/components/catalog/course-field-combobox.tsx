"use client";

import { useEffect, useId, useRef, useState } from "react";
import { SearchField } from "@/components/ui/search-field";
import { text, type Locale } from "@/lib/i18n";
import type { CourseQueryField } from "@/lib/catalog/course-query";
import type { FieldOption } from "@/lib/search/field-suggestions";

export function CourseFieldCombobox({
  locale,
  field,
  label,
  placeholder,
  value,
  onChange,
  scope,
}: {
  locale: Locale;
  field: CourseQueryField;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  scope: string | null;
}) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [active, setActive] = useState(-1);
  const [result, setResult] = useState<{
    url: string;
    options: FieldOption[];
    unavailable?: boolean;
  }>();
  const params = new URLSearchParams(scope ?? "");
  params.set("field", field);
  params.set("prefix", value.trim());
  const url =
    editing && scope !== null && value.trim().length >= 2
      ? "/api/catalog/search/suggestions?" + params
      : "";
  const options = url && result?.url === url ? result.options : [];
  const open = options.length > 0;
  const activeOption = options[active];
  const listId = id + "-options";
  const optionRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error("Unavailable");
        const { suggestions } = (await response.json()) as {
          suggestions: FieldOption[];
        };
        if (!controller.signal.aborted) {
          setResult({ url, options: suggestions });
          setActive(-1);
        }
      } catch {
        if (!controller.signal.aborted)
          setResult({ url, options: [], unavailable: true });
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [url]);
  useEffect(() => {
    if (open && active >= 0)
      optionRef.current?.scrollIntoView({ block: "nearest" });
  }, [active, open]);
  function dismiss() {
    setEditing(false);
    setActive(-1);
  }
  function choose(option: FieldOption) {
    onChange(option.value);
    dismiss();
  }
  return (
    <div className="relative grid min-w-0 gap-1 first:col-span-2 @min-[50rem]/query:first:col-span-1">
      <label htmlFor={id} className="text-meta font-semibold text-foreground">
        {label}
      </label>
      <SearchField
        id={id}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={activeOption ? listId + "-" + active : undefined}
        autoComplete="off"
        appearance="field"
        name={field}
        value={value}
        maxLength={160}
        placeholder={placeholder}
        className="min-h-10 rounded-md border-muted-foreground/45 px-2.5 py-1.5 font-normal placeholder:text-muted-foreground"
        onFocus={() => setEditing(true)}
        onBlur={dismiss}
        onValueChange={(next) => {
          onChange(next);
          setEditing(true);
          setActive(-1);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            setActive(
              event.key === "ArrowDown"
                ? (active + 1) % options.length
                : active <= 0
                  ? options.length - 1
                  : active - 1,
            );
          } else if (event.key === "Enter" && activeOption) {
            event.preventDefault();
            choose(activeOption);
          } else if (open && event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            dismiss();
          } else if (!editing && event.key === "ArrowDown") {
            event.preventDefault();
            setEditing(true);
          }
        }}
      />
      {open && (
        <ul
          role="listbox"
          id={listId}
          aria-label={label}
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-56 overflow-y-auto overscroll-contain rounded-md border border-border bg-popover p-1 text-control text-popover-foreground shadow-md"
        >
          {options.map((option, index) => (
            <li
              key={option.value}
              role="option"
              id={listId + "-" + index}
              aria-selected={active === index}
              ref={active === index ? optionRef : undefined}
              className="flex min-h-10 cursor-pointer items-center rounded-sm px-2 py-1.5 break-words hover:bg-accent aria-selected:bg-accent"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(option)}
            >
              {option.label}
            </li>
          ))}
        </ul>
      )}
      {url && result?.url === url && (
        <span className="sr-only" role="status">
          {result.unavailable
            ? text(locale, "Suggestions unavailable", "联想暂不可用")
            : text(
                locale,
                options.length + " suggestions",
                options.length + " 个候选项",
              )}
        </span>
      )}
    </div>
  );
}
