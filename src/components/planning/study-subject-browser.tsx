"use client";

import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { SearchField } from "@/components/ui/search-field";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { text, type Locale } from "@/lib/i18n";
import { preferenceOptions, subjectName } from "@/lib/planning/study-subjects";
import { SubjectMark } from "./semester-visuals";

// The browser's filter must never become a workload preference. Changes to
// individual rows take effect immediately, including when dismissed by Escape.
export function StudySubjectBrowser({
  locale,
  subjectsOnly,
  courses,
  selection,
  blocked,
  label,
  id,
  toggle,
  shortcuts,
}: {
  locale: Locale;
  subjectsOnly: boolean;
  courses: string[];
  selection: string[];
  blocked: Set<string>;
  label: string;
  id: string;
  toggle: (code: string) => void;
  shortcuts: string[];
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [focused, setFocused] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const all = useMemo(() => preferenceOptions("", courses, true), [courses]);
  const options = !open
    ? []
    : filter
      ? preferenceOptions(filter, courses, true)
      : all;
  const selected = new Set(selection);
  const cursor = options.includes(focused) ? focused : options[0];
  const full = selected.size >= 40;
  const more = all.filter(
    (code) =>
      !selected.has(code) && !blocked.has(code) && !shortcuts.includes(code),
  ).length;
  function focusRow(i: number) {
    const row = list.current?.children[i] as HTMLButtonElement | undefined;
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  }
  return (
    <>
      <Button
        type="button"
        data-study-browse={subjectsOnly ? "interests" : "challenge"}
        variant="outline"
        aria-haspopup="dialog"
        aria-expanded={open}
        className="h-auto min-h-11 max-w-full gap-1.5 border-[#89bcb4] bg-[#eaf6f2] px-2.5 py-1 text-meta font-semibold text-[#125951] hover:border-[#165c59] hover:bg-[#d5eee7] hover:text-[#114b49]"
        onClick={() => {
          setFilter("");
          setFocused("");
          setOpen(true);
        }}
      >
        <Iconify iconify="lucide:plus" size={18} />
        {full
          ? t("Manage subjects", "管理学科")
          : t(more + " more subjects", more + " 更多学科")}
      </Button>
      <WorkspaceDialog
        open={open}
        onOpenChange={setOpen}
        title={label}
        description={t(
          "Choose any subjects. Select again to remove.",
          "可多选，再点一次即可移除。",
        )}
        closeLabel={t("Close", "关闭")}
        guard={false}
        detectFormChanges={false}
      >
        <div className="grid min-w-0 gap-3">
          <div className="relative">
            <Iconify
              iconify="lucide:search"
              size={17}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <SearchField
              ref={input}
              appearance="field"
              data-study-subject-filter=""
              aria-label={t("Filter subjects", "筛选学科")}
              aria-controls={id + "-subjects"}
              placeholder={t(
                "Subject code or name",
                "输入学科代码或中英文名称",
              )}
              className="min-h-11 bg-card ps-9 max-sm:ps-9"
              value={filter}
              maxLength={128}
              autoComplete="off"
              onValueChange={(next) => {
                setFilter(next);
                setFocused("");
                list.current?.scrollTo(0, 0);
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (
                  e.key === "ArrowDown" ||
                  e.key === "ArrowUp" ||
                  e.key === "Enter"
                ) {
                  e.preventDefault();
                  focusRow(e.key === "ArrowUp" ? options.length - 1 : 0);
                }
              }}
            />
          </div>
          <div
            className="flex flex-wrap justify-between gap-1 text-meta text-muted-foreground tabular-nums"
            role="status"
          >
            <span>
              {t(
                options.length === 1
                  ? "1 subject"
                  : options.length + " subjects",
                options.length + " 个学科",
              )}
            </span>
            <span
              className={
                full
                  ? "font-medium text-warning"
                  : "font-medium text-foreground"
              }
            >
              {t("Selected ", "已选 ")}
              {selected.size} / 40
            </span>
          </div>
          <div
            ref={list}
            role="group"
            aria-label={label}
            id={id + "-subjects"}
            className="h-[min(45dvh,24rem)] min-w-0 divide-y divide-border overflow-y-auto overscroll-contain rounded-lg border border-border bg-card"
          >
            {options.map((code, i) => {
              const chosen = selected.has(code);
              const occupied = blocked.has(code) && !chosen;
              const unavailable = occupied || (full && !chosen);
              const name = subjectName(code, locale);
              return (
                <button
                  key={code}
                  type="button"
                  data-study-subject={code}
                  aria-pressed={chosen}
                  aria-disabled={unavailable}
                  tabIndex={code === cursor ? 0 : -1}
                  className={
                    "grid min-h-12 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-0.5 px-3 py-2 text-start text-control hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary enabled:cursor-pointer aria-disabled:cursor-not-allowed aria-disabled:text-muted-foreground sm:grid-cols-[auto_7rem_minmax(0,1fr)_auto] " +
                    (subjectsOnly
                      ? "aria-pressed:bg-success-soft aria-pressed:text-success"
                      : "aria-pressed:bg-warning-soft aria-pressed:text-warning")
                  }
                  onFocus={() => setFocused(code)}
                  onClick={() => {
                    if (!unavailable) toggle(code);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowUp" && i === 0) {
                      e.preventDefault();
                      input.current?.focus();
                      return;
                    }
                    const next = (
                      {
                        ArrowUp: i - 1,
                        ArrowDown: i + 1,
                        Home: 0,
                        End: options.length - 1,
                      } as Record<string, number>
                    )[e.key];
                    if (next !== undefined) {
                      e.preventDefault();
                      focusRow(next);
                    }
                  }}
                >
                  <span className="grid max-sm:row-span-2">
                    <SubjectMark subject={code} size={30} />
                  </span>
                  <strong className="font-semibold wrap-anywhere">
                    {code}
                  </strong>
                  <span className="min-w-0 wrap-anywhere max-sm:col-start-2 max-sm:row-start-2 max-sm:text-meta">
                    {name === code
                      ? t("From this program", "来自当前项目")
                      : name}
                    {occupied && (
                      <span className="block text-meta">
                        {subjectsOnly
                          ? t("Marked challenging", "已标为吃力")
                          : t("Already in interests", "已选为兴趣")}
                      </span>
                    )}
                  </span>
                  <Iconify
                    iconify={chosen ? "lucide:check-circle2" : "lucide:plus"}
                    size={19}
                    className={
                      "max-sm:col-start-3 max-sm:row-span-2 max-sm:row-start-1 " +
                      (chosen
                        ? subjectsOnly
                          ? "text-success"
                          : "text-warning"
                        : unavailable
                          ? "invisible"
                          : "text-muted-foreground")
                    }
                  />
                </button>
              );
            })}
            {!options.length && (
              <p className="m-0 p-5 text-center text-control text-muted-foreground">
                {t(
                  "No match. Try a shorter name or code.",
                  "未找到匹配学科，请换用名称片段或代码。",
                )}
              </p>
            )}
          </div>
          <Button
            type="button"
            className="min-h-11"
            data-study-browse-done=""
            onClick={() => setOpen(false)}
          >
            {t("Done", "完成")}
          </Button>
        </div>
      </WorkspaceDialog>
    </>
  );
}
