"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { SearchField } from "@/components/ui/search-field";
import { StudySubjectBrowser } from "./study-subject-browser";
import { SubjectMark } from "./semester-visuals";
import { text, type Locale } from "@/lib/i18n";
import {
  paceCodes,
  paceParts,
  preferenceOptions,
  subjectName,
  suggestedSubjects,
} from "@/lib/planning/study-subjects";

export function StudySubjectPicker({
  locale,
  subjectsOnly,
  label,
  id,
  value,
  other,
  courses,
  onChange,
}: {
  locale: Locale;
  subjectsOnly: boolean;
  label: string;
  id: string;
  value: string;
  other: string;
  courses: string[];
  onChange: (next: string) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [draft, setDraft] = useState<{
    value: string;
    tags: string[];
    query: string;
  }>();
  const [editing, setEditing] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const highlighted = useRef<HTMLLIElement>(null);
  const parsed = paceCodes(value, subjectsOnly);
  const opposite = paceCodes(other, !subjectsOnly);
  const blocked = new Set(Array.isArray(opposite) ? opposite : []);
  const overlap =
    Array.isArray(parsed) && parsed.find((code) => blocked.has(code));
  const invalid = !Array.isArray(parsed) || !!overlap;
  // Keep uncommitted text in the controlled form so validation and a restored
  // draft both see the same input. Invalid pasted lists remain editable.
  const pending = draft?.value === value ? draft : undefined;
  const selected = pending?.tags ?? (Array.isArray(parsed) ? parsed : []);
  const query = pending?.query ?? (Array.isArray(parsed) ? "" : value);
  const parts = paceParts(query);
  const term = parts.pop() ?? "";
  const prefix = paceCodes(parts.join(","), subjectsOnly);
  const previous = Array.isArray(prefix) ? [...selected, ...prefix] : selected;
  const atLimit = new Set(previous).size >= 40;
  const typed = paceCodes(term, subjectsOnly);
  const duplicate = Array.isArray(typed) && previous.includes(typed[0]);
  function edit(tags: string[], q: string) {
    const next = q ? [...tags, q].join(", ") : tags.join(", ");
    setDraft(q ? { value: next, tags, query: q } : undefined);
    setActive(-1);
    onChange(next);
  }
  const shortcuts = suggestedSubjects(courses, subjectsOnly)
    .filter((code) => !selected.includes(code) && !blocked.has(code))
    .slice(0, 4);
  function lookup() {
    return !atLimit && Array.isArray(prefix)
      ? preferenceOptions(term, courses, subjectsOnly).filter(
          (code) => !blocked.has(code) && !previous.includes(code),
        )
      : [];
  }
  const options = editing && (term || active >= 0) ? lookup() : [];
  const open = options.length > 0;
  const listId = id + "-list";
  const current = options[active];
  const subjectLabel = (code: string) =>
    code.includes(" ") ? code : subjectName(code, locale);

  useEffect(() => {
    highlighted.current?.scrollIntoView({ block: "nearest" });
  }, [current]);
  function dismiss() {
    setEditing(false);
    setActive(-1);
  }
  function commit(values: string[]) {
    setDraft(undefined);
    dismiss();
    onChange([...new Set(values)].join(", "));
  }
  function choose(code: string) {
    commit([...previous, code]);
    input.current?.focus({ preventScroll: true });
  }
  const browseSelection = Array.isArray(parsed) ? parsed : selected;
  function toggle(code: string) {
    const next = browseSelection.includes(code)
      ? browseSelection.filter((item) => item !== code)
      : [...browseSelection, code];
    if (Array.isArray(parsed)) commit(next);
    else edit(next, query);
  }
  const help = overlap
    ? t(
        overlap + " is in both lists. Remove it from one.",
        overlap + " 同时出现在两栏，请从其中一栏移除。",
      )
    : parsed === "many" || atLimit
      ? t("Limit of 40 distinct codes.", "最多可选 40 项。")
      : parsed === "long"
        ? t(
            "Shorten the list to 2,048 characters or fewer.",
            "内容过长，请缩短到 2,048 个字符以内。",
          )
        : parsed === "invalid" && !open
          ? subjectsOnly
            ? t(
                "Choose a subject or type its code without a course number.",
                "请选择学科或填写学科代码，去掉课号。",
              )
            : t(
                "Choose a match or enter a full code like MATH 1151.",
                "请选择匹配项或填写完整代码，如 MATH 1151。",
              )
          : subjectsOnly
            ? t(
                "Search by name or code to prioritize related electives.",
                "输入学科名称或代码，优先推荐相关选修课。",
              )
            : t(
                "Search by subject or course number to spread out harder classes.",
                "可搜学科、代码或课号，尽量错开这些课。",
              );
  return (
    <div className="grid min-w-0 gap-2 border-b border-border pb-4 last:border-0 last:pb-0">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-1">
        <label
          htmlFor={id}
          className="flex min-h-11 min-w-0 items-center gap-2 font-semibold"
        >
          <Iconify
            iconify={subjectsOnly ? "lucide:compass" : "lucide:layers"}
            size={18}
            className={
              subjectsOnly ? "shrink-0 text-success" : "shrink-0 text-warning"
            }
          />
          {label}
        </label>
      </div>
      <span
        id={id + "-hint"}
        aria-live="polite"
        className={
          invalid && !open
            ? "text-meta text-destructive"
            : "text-meta text-muted-foreground"
        }
      >
        {help}
      </span>
      {selected.length > 0 && (
        <div className="flex min-w-0 flex-wrap gap-1.5">
          {selected.map((code) => (
            <Button
              key={code}
              data-study-chip={code}
              type="button"
              size="sm"
              variant="secondary"
              className={
                subjectsOnly
                  ? "h-auto min-h-11 max-w-full gap-1.5 border border-success/25 bg-success-soft py-1 text-success hover:border-success hover:bg-success-soft"
                  : "h-auto min-h-11 max-w-full gap-1.5 border border-warning/25 bg-warning-soft py-1 text-warning hover:border-warning hover:bg-warning-soft"
              }
              aria-label={
                t("Remove ", "移除 ") + code + " · " + subjectLabel(code)
              }
              onClick={() => {
                edit(
                  selected.filter((v) => v !== code),
                  query,
                );
                input.current?.focus({ preventScroll: true });
              }}
            >
              <span className="font-semibold tabular-nums">{code}</span>
              {subjectLabel(code) !== code && (
                <span className="min-w-0 truncate text-meta">
                  {subjectLabel(code)}
                </span>
              )}
              <Iconify iconify="lucide:x" size={14} />
            </Button>
          ))}
        </div>
      )}
      <div className="relative min-w-0">
        <Iconify
          iconify="lucide:search"
          size={16}
          className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
        <SearchField
          ref={input}
          id={id}
          role="combobox"
          appearance="field"
          className="min-h-11 bg-card ps-9 max-sm:ps-9"
          autoComplete="off"
          maxLength={2049}
          value={query}
          data-subject-search={subjectsOnly ? "interest" : "challenge"}
          placeholder={
            subjectsOnly
              ? t("Subject name or code", "学科名称或代码")
              : t("Subject or course code", "学科或课程代码")
          }
          aria-invalid={invalid}
          aria-describedby={id + "-hint"}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={current ? listId + "-" + active : undefined}
          onFocus={() => setEditing(true)}
          onBlur={dismiss}
          onValueChange={(next) => {
            setEditing(true);
            edit(selected, next);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape" && open) {
              event.preventDefault();
              event.stopPropagation();
              dismiss();
            }
            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              setEditing(true);
              const count = open ? options.length : lookup().length;
              if (count)
                setActive(
                  event.key === "ArrowUp"
                    ? active <= 0
                      ? count - 1
                      : active - 1
                    : (active + 1) % count,
                );
            }
            if (event.key === "Enter") {
              event.preventDefault();
              if (current) choose(current);
              else if (open && !duplicate && !overlap) choose(options[0]);
              else if (Array.isArray(parsed) && !overlap) commit(parsed);
            }
          }}
        />
        {open && (
          <ul
            role="listbox"
            id={listId}
            aria-label={label}
            className="absolute inset-x-0 top-full z-30 mt-1 max-h-[min(40dvh,18rem)] divide-y divide-border overflow-y-auto overscroll-contain rounded-lg border border-border bg-card shadow-popover"
          >
            {options.map((code, i) => (
              <li
                key={code}
                id={listId + "-" + i}
                role="option"
                aria-selected={i === active}
                ref={i === active ? highlighted : undefined}
                className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-2 px-3 py-2 text-control hover:bg-muted aria-selected:bg-[#e8f4f0]"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(code)}
              >
                <SubjectMark subject={code} size={26} />
                <strong className="font-semibold tabular-nums">{code}</strong>
                <span className="min-w-0 flex-auto text-meta wrap-anywhere text-muted-foreground">
                  {subjectName(code.split(" ")[0], locale)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex min-w-0 flex-wrap gap-1.5">
        {!atLimit &&
          shortcuts.map((code) => (
            <Button
              key={code}
              type="button"
              size="sm"
              variant="outline"
              data-study-quick={code}
              aria-label={
                t("Add ", "添加 ") + subjectLabel(code) + " · " + code
              }
              className="h-auto min-h-11 max-w-full gap-1.5 bg-card px-2 py-1 text-meta font-normal hover:border-[#165c59]"
              onClick={() =>
                Array.isArray(parsed)
                  ? commit([...parsed, code])
                  : edit([...selected, code], query)
              }
            >
              <SubjectMark subject={code} size={24} />
              <span className="truncate">{subjectLabel(code)}</span>
              <Iconify
                iconify="lucide:plus"
                size={14}
                className="text-muted-foreground"
              />
            </Button>
          ))}
        <StudySubjectBrowser
          id={id}
          locale={locale}
          label={label}
          subjectsOnly={subjectsOnly}
          courses={courses}
          selection={browseSelection}
          blocked={blocked}
          toggle={toggle}
          shortcuts={atLimit ? [] : shortcuts}
        />
      </div>
    </div>
  );
}
