"use client";
import { useMemo, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { extractSyllabusSections } from "@/lib/syllabus/content";
import { extractSyllabusSchedule } from "@/lib/syllabus/insights";
import type { SyllabusDocument } from "@/lib/syllabus/types";
import { text, type Locale } from "@/lib/i18n";
import { useTranslationPreferences } from "@/components/translation/translate-text";
import { HighlightTranslation } from "./highlight-translation";
export function SyllabusHighlights({
  document,
  locale,
  onNavigate,
}: {
  document: SyllabusDocument;
  locale: Locale;
  onNavigate?: (id: string) => void;
}) {
  const { model } = useTranslationPreferences();
  const [actionSlot, setActionSlot] = useState<HTMLDivElement | null>(null);
  const highlights = useMemo(
    () =>
      extractSyllabusSections(document)
        .filter((section) =>
          ["grading", "materials", "schedule"].includes(section.category),
        )
        .map((section) => ({
          ...section,
          schedule:
            section.category === "schedule"
              ? extractSyllabusSchedule(section)
              : null,
        })),
    [document],
  );
  if (!highlights.length) return null;
  return (
    <section
      className="m-[16px_0] min-w-0 overflow-hidden rounded-[10px] [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
      aria-label={text(locale, "Syllabus quick reference", "大纲速览")}
    >
      <Tabs defaultValue={highlights[0].id} className="gap-0">
        <div className="flex items-center justify-between gap-2 px-3 pt-2.5">
          <h3 className="min-w-0 text-control font-semibold text-foreground">
            {text(locale, "Syllabus quick reference", "大纲速览")}
          </h3>
          <div ref={setActionSlot} className="shrink-0" />
        </div>
        <TabsList
          variant="navigation"
          className="mx-3 my-2 max-w-[calc(100%-1.5rem)] justify-start gap-1 self-start border border-border bg-secondary"
          aria-label={text(locale, "Syllabus highlights", "大纲重点")}
        >
          {highlights.map((section) => (
            <TabsTrigger
              key={section.id}
              value={section.id}
              title={section.title}
              className="min-h-8 border-border bg-card text-secondary-foreground hover:border-primary/40 hover:text-primary data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:font-semibold data-[state=active]:text-primary-foreground"
            >
              {section.category === "schedule" ? (
                <Iconify iconify="lucide:calendar-days" size={14} />
              ) : section.category === "grading" ? (
                <Iconify iconify="lucide:list-checks" size={14} />
              ) : (
                <Iconify iconify="lucide:book-open" size={14} />
              )}{" "}
              {section.category === "schedule"
                ? text(locale, "Weekly plan", "课程安排")
                : section.category === "grading"
                  ? text(locale, "Assessment", "考核方式")
                  : /reading/i.test(section.title)
                    ? text(locale, "Readings", "阅读")
                    : text(locale, "Materials", "教材")}
            </TabsTrigger>
          ))}
        </TabsList>
        {highlights.map((section) => (
          <TabsContent key={section.id} value={section.id} className="min-w-0">
            <div className="max-h-48 [scrollbar-width:thin] overflow-y-auto border-t border-border p-3.5 sm:max-h-59 sm:p-4">
              <HighlightTranslation
                key={document.snapshotId + section.id + model}
                document={document}
                model={model}
                section={section}
                locale={locale}
                schedule={section.schedule}
                actionSlot={actionSlot}
              />
            </div>
            {onNavigate ? (
              <button
                className="flex min-h-8.5 w-full items-center gap-[5px] border-t border-border bg-card p-[8px_16px] text-left text-meta text-primary"
                type="button"
                onClick={() => onNavigate(section.id)}
              >
                {text(
                  locale,
                  "View this section in the document",
                  "在正文中查看此章节",
                )}
                <Iconify iconify="lucide:arrow-down-right" size={14} />
              </button>
            ) : null}
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}
