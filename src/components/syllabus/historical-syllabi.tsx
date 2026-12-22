"use client";
import { useEffect, useState, useId } from "react";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { EmptyResult } from "@/components/brand/empty-result";
import { confirmDiscard } from "@/components/forms/draft-guard";
import { syllabusClient } from "@/lib/syllabus/client";
import type {
  SyllabusReference,
  SyllabusReferenceQuery,
} from "@/lib/syllabus/types";
import { text, type Locale } from "@/lib/i18n";
import { SyllabusReader } from "./syllabus-reader";
export function HistoricalSyllabi({
  query,
  locale,
}: {
  query: SyllabusReferenceQuery;
  locale: Locale;
}) {
  const { subject, catalogNumber, termCode, campusCode, classNumber } = query;
  const documentId = useId();
  const [rows, setRows] = useState<SyllabusReference[] | null>(null),
    [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0),
    [selected, setSelected] = useState(""),
    [reading, setReading] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    syllabusClient
      .references(
        { subject, catalogNumber, termCode, campusCode, classNumber },
        controller.signal,
      )
      .then((result) => {
        if (!controller.signal.aborted) setRows(result.data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [subject, catalogNumber, termCode, campusCode, classNumber, retry]);
  const chosen = rows?.find((row) => row.entry.code === selected) ?? rows?.[0];
  if (failed)
    return (
      <div
        className="m-[12px_0] rounded-[8px] p-[12px_14px] text-meta leading-[1.7] text-secondary-foreground [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [&_p]:m-[0_0_10px]"
        role="status"
      >
        <p>
          {text(
            locale,
            "No current syllabus is available. Historical references are temporarily unavailable.",
            "本学期暂无可用大纲，往年参考暂时无法查询。",
          )}
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setFailed(false);
            setRows(null);
            setRetry((value) => value + 1);
          }}
        >
          {text(locale, "Retry historical references", "重试往年参考")}
        </Button>
      </div>
    );
  if (!rows)
    return (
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
          "Finding historical syllabus references…",
          "正在查找往年大纲参考…",
        )}
      </p>
    );
  if (!chosen)
    return (
      <EmptyResult layout="stack" size={64}>
        {text(
          locale,
          "No current published syllabus or matching historical reference was found.",
          "暂未找到本学期已发布大纲，也没有匹配的往年参考。",
        )}
      </EmptyResult>
    );
  return (
    <section
      className="mt-3.5 min-w-0 rounded-[12px] bg-card p-4 [border:1px_solid_var(--accent-border)] max-[600px]:p-3"
      aria-label={text(
        locale,
        "Historical syllabus references",
        "往年大纲参考",
      )}
    >
      <div className="flex flex-wrap items-center gap-2 text-control text-primary [&_span]:rounded-[5px] [&_span]:bg-accent [&_span]:p-[3px_7px] [&_span]:text-meta">
        <Iconify iconify="lucide:history" size={16} />
        <strong>
          {text(locale, "Historical syllabus reference", "往年大纲参考")}
        </strong>
        <span>
          {chosen.sameInstructor
            ? text(locale, "Same instructor", "同一教师")
            : text(locale, "Same course", "同课程参考")}
        </span>
      </div>
      <p className="filter-match-count m-[10px_0] text-meta leading-[1.65] text-muted-foreground">
        {text(
          locale,
          "No current published syllabus was found. Past syllabi are for reference; follow this term’s instructor.",
          "本学期暂未找到已发布大纲。往年资料仅供参考，本学期以教师发布内容为准。",
        )}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2 [&_>_[role='combobox']]:min-w-[min(100%,_220px)] [&_>_[role='combobox']]:[flex:1]">
        <Select
          value={chosen.entry.code}
          onValueChange={async (value) => {
            if (!(await confirmDiscard())) return;
            setSelected(value);
            setReading(false);
          }}
        >
          <SelectTrigger
            aria-label={text(
              locale,
              "Historical class section",
              "往年参考班次",
            )}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {rows.map((row) => (
              <SelectItem key={row.entry.code} value={row.entry.code}>
                {row.entry.termName} ·{" "}
                {row.instructors.join(", ") ||
                  text(locale, "Instructor unspecified", "未注明教师")}{" "}
                · #{row.entry.classNumber || row.entry.sectionIdentifier}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant={reading ? "outline" : "default"}
          size="sm"
          aria-expanded={reading}
          aria-controls={documentId}
          onClick={async () => {
            if (reading && !(await confirmDiscard())) return;
            setReading((value) => !value);
          }}
        >
          {reading ? (
            <Iconify iconify="lucide:chevron-up" size={15} />
          ) : (
            <Iconify iconify="lucide:book-open" size={15} />
          )}
          {text(
            locale,
            reading ? "Hide reference" : "Open selected syllabus",
            reading ? "收起参考" : "打开所选大纲",
          )}
        </Button>
      </div>
      {reading ? (
        <div
          className="mt-4 min-w-0 pt-3 [border-top:1px_solid_var(--line)] max-[600px]:mx-0"
          id={documentId}
        >
          <p className="text-meta font-semibold wrap-anywhere text-primary max-[600px]:px-3">
            {chosen.entry.termName} · {chosen.entry.title}
          </p>
          <SyllabusReader
            key={chosen.entry.code}
            entry={chosen.entry}
            locale={locale}
          />
        </div>
      ) : null}
    </section>
  );
}
