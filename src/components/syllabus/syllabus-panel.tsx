"use client";
import { FeedbackButton } from "@/components/feedback/feedback";
import { useEffect, useState } from "react";
import { useSyllabusDocuments } from "@/hooks/use-syllabus-documents";
import { selectReadableSyllabus } from "@/lib/syllabus/selection";
import { useSyllabusScroll } from "@/hooks/use-syllabus-scroll";
import { HistoricalSyllabi } from "./historical-syllabi";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import type { CatalogCourse } from "@/lib/catalog/types";
import { text, type Locale } from "@/lib/i18n";
import { syllabusClient } from "@/lib/syllabus/client";
import {
  entryMatches,
  matchedCatalogClassNumber,
  officialSyllabusUrl,
} from "@/lib/syllabus/normalize";
import type { SyllabusEntry, SyllabusResult } from "@/lib/syllabus/types";
import { SyllabusReader } from "./syllabus-reader";
import { SyllabusSectionPicker } from "./syllabus-section-picker";
export default function SyllabusPanel({
  course,
  locale,
  focusClassNumber,
}: {
  course: CatalogCourse;
  locale: Locale;
  focusClassNumber?: string | null;
}) {
  const { subject, catalogNumber, termCode } = course;
  const scrollRef = useSyllabusScroll();
  const [result, setResult] = useState<SyllabusResult<SyllabusEntry[]> | null>(
    null,
  );
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    syllabusClient
      .entries({ subject, catalogNumber, termCode }, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setResult(value);
          setError(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [subject, catalogNumber, termCode, retry]);
  const classNumbers = course.sections.map((section) => section.classNumber);
  const matchedClass = (entry: SyllabusEntry) =>
    matchedCatalogClassNumber(
      entry,
      { subject, catalogNumber, termCode },
      classNumbers,
    );
  // Campus identity comes from the catalog's exact section, never a guessed title.
  const entries =
    result?.data.filter((entry) =>
      entryMatches(entry, { subject, catalogNumber, termCode }, classNumbers),
    ) ?? [];
  const documentState = useSyllabusDocuments(entries);
  const chosen = selectReadableSyllabus(
    entries,
    documentState.documents,
    selected,
    entries.find((entry) => matchedClass(entry) === focusClassNumber)
      ?.classNumber,
  );
  const checking = entries.some(
    (entry) => documentState.documents[entry.code] === undefined,
  );
  const choices = entries.flatMap((entry) => {
    const section = course.sections.find(
      (section) => section.classNumber === matchedClass(entry),
    );
    return section ? [{ entry, section }] : [];
  });
  return (
    <div
      ref={scrollRef}
      className="ui-components-syllabus-syllabus-panel min-w-0 p-[6px_0_20px]"
      data-syllabus-reader
    >
      {error ? (
        <div
          className="m-[12px_0] rounded-[8px] p-[12px_14px] text-meta leading-[1.7] text-secondary-foreground [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [&_p]:m-[0_0_10px]"
          role="status"
        >
          <p>
            {text(
              locale,
              "Official syllabus search is unavailable and no usable backup was found.",
              "官方大纲查询暂不可用，且未找到可用备份。",
            )}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setError(false);
              setRetry((value) => value + 1);
            }}
          >
            {text(locale, "Retry", "重试")}
          </Button>
        </div>
      ) : !result ? (
        <p
          className="flex items-center gap-2 p-[20px_0] text-control text-muted-foreground"
          role="status"
        >
          <Iconify
            iconify="lucide:loader-circle"
            size={16}
            className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
          />
          {text(
            locale,
            "Finding syllabi for this term…",
            "正在查找本学期大纲…",
          )}
        </p>
      ) : (
        <>
          <SyllabusSectionPicker
            course={course}
            documentState={documentState}
            items={choices}
            value={chosen?.code ?? ""}
            onChange={setSelected}
            locale={locale}
          />
          {chosen ? (
            <>
              <div className="flex justify-end">
                <FeedbackButton
                  target={{
                    kind: "syllabus",
                    id: chosen.code,
                    label:
                      subject +
                      " " +
                      catalogNumber +
                      " · " +
                      termCode +
                      " #" +
                      chosen.classNumber,
                  }}
                />
              </div>
              <SyllabusReader
                key={chosen.code}
                entry={chosen}
                locale={locale}
                listedSnapshotId={
                  documentState.documents[chosen.code]?.data.snapshotId
                }
              />
            </>
          ) : checking ? (
            <p
              className="flex items-center gap-2 p-[20px_0] text-control text-muted-foreground"
              role="status"
            >
              <Iconify
                iconify="lucide:loader-circle"
                size={16}
                className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
              />
              {text(locale, "Checking published syllabi…", "正在核验可用大纲…")}
            </p>
          ) : null}
          {!chosen && !checking ? (
            <HistoricalSyllabi
              key={[
                subject,
                catalogNumber,
                termCode,
                course.campusCode,
                focusClassNumber,
              ].join(":")}
              query={{
                subject,
                catalogNumber,
                termCode,
                campusCode: course.campusCode,
                classNumber: focusClassNumber ?? undefined,
              }}
              locale={locale}
            />
          ) : null}
        </>
      )}
      {course.sectionsPartial ? (
        <p className="filter-match-count m-[10px_0] text-meta leading-[1.65] text-muted-foreground">
          {text(
            locale,
            "Only currently loaded class sections are matched. Refresh class sections to check the complete course.",
            "当前仅匹配已加载的班次；可在开课班次页刷新完整课程后再查看。",
          )}
        </p>
      ) : null}
      <a
        className="mt-3 inline-flex min-h-10 items-center gap-1.5 text-meta text-primary"
        href={officialSyllabusUrl()}
        target="_blank"
        rel="noopener noreferrer"
      >
        {text(locale, "Browse the official syllabus library", "浏览官方大纲库")}{" "}
        <Iconify iconify="lucide:external-link" size={13} />
      </a>
      {result?.source === "backup" ? (
        <p className="filter-match-count m-[10px_0] text-meta leading-[1.65] text-muted-foreground">
          {text(
            locale,
            "Section matches come from an archived index.",
            "班次匹配使用的是已归档的索引。",
          )}
        </p>
      ) : null}
    </div>
  );
}
