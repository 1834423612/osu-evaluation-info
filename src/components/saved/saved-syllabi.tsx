"use client";
import { CampusLabel } from "@/components/ui/campus-label";
import { SavedCardFrame, useSavedWorkspace } from "./saved-workspace";
import { useRef, useState } from "react";
import { useSyllabusScroll } from "@/hooks/use-syllabus-scroll";
import { EmptyResult } from "@/components/brand/empty-result";
import Link from "next/link";
import { Iconify } from "@/components/ui/icons";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useSavedSyllabi } from "@/hooks/use-saved-syllabi";
import { SyllabusReader } from "@/components/syllabus/syllabus-reader";
import { SyllabusTeachers } from "@/components/syllabus/syllabus-teachers";
import { checkSavedSyllabi } from "@/lib/syllabus/update-check";
import { syllabusHasUpdate, type SavedSyllabus } from "@/lib/syllabus/saved";
import { formatSyllabusTime } from "@/lib/syllabus/time";
import { text, type Locale } from "@/lib/i18n";
function destination(item: SavedSyllabus, section = false) {
  return {
    pathname: "/",
    query: {
      q: `${item.entry.subject} ${item.entry.catalogNumber}`,
      term: item.course.termCode,
      campus: item.course.campusCode.toLowerCase(),
      course: item.course.id,
      detailTab: "sections",
      ...(section ? { focusSection: item.section.classNumber } : {}),
    },
  };
}
function RelatedLinks({
  item,
  locale,
}: {
  item: SavedSyllabus;
  locale: Locale;
}) {
  return (
    <div className="flex flex-wrap items-center gap-[8px_16px] [&_a]:inline-flex [&_a]:min-h-7.5 [&_a]:items-center [&_a]:gap-1 [&_a]:text-meta [&_a]:text-primary">
      <Link href={destination(item)}>
        <Iconify iconify="lucide:book-open" size={12} />
        {text(locale, "Course details", "课程详情")}
        <Iconify iconify="lucide:arrow-up-right" size={11} />
      </Link>
      <Link href={destination(item, true)}>
        {text(
          locale,
          `Section #${item.section.classNumber}`,
          `班次 #${item.section.classNumber}`,
        )}
        <Iconify iconify="lucide:arrow-up-right" size={11} />
      </Link>
    </div>
  );
}
export function SavedSyllabi({ locale }: { locale: Locale }) {
  const { savedSyllabi, toggle } = useSavedSyllabi();
  const { collections, active } = useSavedWorkspace();
  const collection = collections.find((x) => x.id === active);
  const scrollRef = useSyllabusScroll();
  const [selected, setSelected] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState("");
  const opener = useRef<HTMLButtonElement | null>(null);
  const chosen = savedSyllabi.find((item) => item.id === selected);
  const unread = savedSyllabi.filter(syllabusHasUpdate).length;
  const items = savedSyllabi
    .filter(
      (x) => !collection || collection.members.includes("syllabus:" + x.id),
    )
    .sort(
      (a, b) => Number(syllabusHasUpdate(b)) - Number(syllabusHasUpdate(a)),
    );
  return (
    <>
      <div className="filter-match-count mb-3 flex flex-wrap items-center justify-between gap-2 text-meta leading-[1.7] text-muted-foreground [&_button]:inline-flex [&_button]:min-h-8 [&_button]:cursor-pointer [&_button]:items-center [&_button]:gap-[5px] [&_button]:rounded-[6px] [&_button]:p-[4px_9px] [&_button]:text-foreground [&_button]:[border:1px_solid_var(--line)] [&_button:disabled]:cursor-default [&_button:disabled]:opacity-[0.5] [&_button:focus-visible]:[outline:2px_solid_var(--ring)] [&_button:focus-visible]:outline-offset-[2px]">
        <span>
          {text(
            locale,
            "Read saved syllabi directly. Update alerts stay until you mark them as read.",
            "直接阅读收藏的大纲；更新提醒需手动标为已读。",
          )}
        </span>
        <button
          type="button"
          disabled={checking || !items.length}
          onClick={async () => {
            setChecking(true);
            try {
              const result = await checkSavedSyllabi(true);
              setStatus(
                result
                  ? text(
                      locale,
                      `Checked ${result.checked} · ${result.failed + result.archived} could not be verified live`,
                      `已核验 ${result.checked} 份 · ${result.failed + result.archived} 份暂无法实时核验`,
                    )
                  : text(locale, "Already checked", "已完成核验"),
              );
            } catch {
              setStatus(
                text(
                  locale,
                  "Update check unavailable. Existing alerts are kept.",
                  "更新检查暂不可用，已有提醒已保留。",
                ),
              );
            } finally {
              setChecking(false);
            }
          }}
        >
          <Iconify
            iconify="lucide:refresh-cw"
            size={12}
            className={
              checking
                ? "[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
                : undefined
            }
          />
          {text(
            locale,
            checking ? "Checking…" : "Check updates",
            checking ? "正在检查…" : "检查更新",
          )}
        </button>
      </div>
      {status ? (
        <p
          className="filter-match-count m-[7px_0] text-meta leading-[1.6] text-muted-foreground"
          role="status"
        >
          {status}
        </p>
      ) : null}
      {unread ? (
        <p className="mb-2.5 text-meta text-primary" role="status">
          {text(
            locale,
            unread === 1
              ? "1 saved syllabus has a source update"
              : `${unread} saved syllabi have source updates`,
            `${unread} 份收藏大纲的来源版本有更新`,
          )}
        </p>
      ) : null}
      <div className="grid grid-cols-[repeat(2,_minmax(0,_1fr))] gap-2.5 max-[700px]:grid-cols-[minmax(0,_1fr)]">
        {items.map((item) => (
          <SavedCardFrame
            key={item.id}
            id={"syllabus:" + item.id}
            title={item.entry.subject + " " + item.entry.catalogNumber}
            locale={locale}
          >
            <article
              className="min-w-0 rounded-[8px] bg-card p-[12px_14px] [border:1px_solid_var(--line)]"
              data-saved-syllabus={item.id}
            >
              <div className="flex items-start gap-2">
                <button
                  type="button"
                  className="grid grid-cols-[auto_minmax(0,1fr)] min-w-0 [flex:1] cursor-pointer items-center gap-2 text-left [&_>_span]:grid [&_>_span]:min-w-0 [&_>_span]:gap-[3px] [&_>_span]:text-meta [&_>_span]:leading-[1.6] [&_>_span]:wrap-anywhere [&_>_span]:text-secondary-foreground [&_>_svg]:shrink-0 [&_>_svg]:text-muted-foreground [&_strong]:text-control [&_strong]:text-foreground [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover_strong]:text-primary"
                  data-open-syllabus={item.id}
                  onClick={(event) => {
                    opener.current = event.currentTarget;
                    setSelected(item.id);
                  }}
                >
                  <Iconify iconify="lucide:file-text" size={17} />
                  <span>
                    <strong>
                      {item.entry.subject} {item.entry.catalogNumber}
                    </strong>
                    <span>{item.entry.subtitle || item.course.title}</span>
                  </span>
                  {syllabusHasUpdate(item) ? (
                    <b className="col-start-2 w-fit shrink-0 rounded-[4px] bg-accent p-[2px_6px] text-meta text-primary [&::before]:mr-1 [&::before]:[display:inline-block] [&::before]:h-[5px] [&::before]:w-[5px] [&::before]:rounded-full [&::before]:bg-current [&::before]:[content:'']">
                      {text(locale, "Source updated", "来源版本更新")}
                    </b>
                  ) : null}
                </button>
                <button
                  type="button"
                  className="grid h-7.5 w-7.5 [flex:0_0_30px] cursor-pointer [place-items:center] rounded-[5px] text-muted-foreground [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px] [&:hover]:bg-secondary [&:hover]:text-primary"
                  aria-label={text(
                    locale,
                    `Unsave syllabus #${item.section.classNumber}`,
                    `取消收藏大纲 #${item.section.classNumber}`,
                  )}
                  onClick={() => toggle(item.course, item.section, item.entry)}
                >
                  <Iconify iconify="lucide:trash2" size={14} />
                </button>
              </div>
              <p className="filter-match-count m-[7px_0] text-meta leading-[1.6] text-muted-foreground">
                {item.entry.termName} ·{" "}
                <CampusLabel value={item.course.campus} locale={locale} /> ·{" "}
                {item.section.component} {item.section.section} · #
                {item.section.classNumber}
              </p>
              <SyllabusTeachers
                people={item.section.instructors}
                course={item.course}
                locale={locale}
              />
              <p className="filter-match-count m-[7px_0] text-meta leading-[1.6] text-muted-foreground">
                {text(locale, "Official update", "官方更新")}{" "}
                {formatSyllabusTime(item.latest?.modifiedAt, locale) ??
                  text(locale, "Not provided", "未提供")}
              </p>
              <RelatedLinks item={item} locale={locale} />
            </article>
          </SavedCardFrame>
        ))}
      </div>
      {!items.length ? (
        <EmptyResult>
          {text(
            locale,
            "No saved syllabi. Save one from a course's Syllabus tab.",
            "暂无收藏大纲，可在课程的「教学大纲」中收藏。",
          )}
        </EmptyResult>
      ) : null}
      <Sheet
        open={Boolean(chosen)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <SheetContent
          className="h-[100dvh] w-[min(1120px,_96vw)] max-w-none gap-0 max-[700px]:w-[100vw]"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus();
          }}
          onInteractOutside={(event) => {
            if (
              event.target instanceof Element &&
              event.target.closest("[data-debug-tools]")
            )
              event.preventDefault();
          }}
        >
          <SheetHeader className="shrink-0 p-[22px_52px_12px_24px] [border-bottom:1px_solid_var(--line)] max-[700px]:pl-4">
            <SheetTitle>
              {chosen
                ? `${chosen.entry.subject} ${chosen.entry.catalogNumber} · #${chosen.section.classNumber}`
                : text(locale, "Saved syllabus", "收藏大纲")}
            </SheetTitle>
            <SheetDescription>
              {chosen?.entry.subtitle} · {chosen?.entry.termName}
            </SheetDescription>
            {chosen ? <RelatedLinks item={chosen} locale={locale} /> : null}
          </SheetHeader>
          <div
            ref={scrollRef}
            className="min-h-0 [flex:1] overflow-y-auto [overscroll-behavior-y:contain] p-[16px_24px_32px] max-[700px]:p-[12px_12px_24px]"
            data-syllabus-reader
          >
            {chosen ? (
              <SyllabusReader
                key={chosen.id}
                entry={chosen.entry}
                locale={locale}
              />
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
