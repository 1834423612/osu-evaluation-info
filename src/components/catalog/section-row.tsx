"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { useId, useState } from "react";
import { Community } from "@/components/community/community";
import { nameDotNumberFromEmail } from "@/lib/evaluations/scoring";
import { InstructorDirectoryIdentity } from "@/components/people/people-directory-lookup";
import { ReferenceInfo } from "@/components/reference/reference-info";
import { TeacherMiniScores } from "@/components/syllabus/syllabus-teachers";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import type {
  CatalogInstructor,
  CatalogFee,
  CatalogSection,
} from "@/lib/catalog/types";
import { text, type Locale } from "@/lib/i18n";
import {
  syllabusTeacherKey,
  type SyllabusTeacherMap,
} from "@/lib/syllabus/teacher-data";
import { instructorKey } from "@/lib/catalog/saved-instructor";
import { FeePills } from "./course-facts";
import { SectionAvailabilityView } from "./section-availability";
import { SectionMeetings } from "./section-meetings";

export function SectionRow({
  section,
  termCode,
  locale,
  subject,
  matches,
  savedFocus,
  saved,
  savedInstructors,
  teachers,
  onSave,
  onSaveInstructor,
  watch,
  watched,
  onToggleWatch,
  onRefresh,
  commonFees,
}: {
  section: CatalogSection;
  termCode: string;
  locale: Locale;
  subject: string;
  matches: boolean;
  savedFocus: boolean;
  saved: boolean;
  savedInstructors: ReadonlySet<string>;
  teachers: SyllabusTeacherMap;
  onSave: () => void;
  onSaveInstructor: (instructor: CatalogInstructor) => void;
  watch: boolean;
  watched: boolean;
  onToggleWatch: () => void;
  onRefresh: () => void;
  commonFees: CatalogFee[];
}) {
  const [expanded, setExpanded] = useState(savedFocus);
  const detailId = useId();
  const component = section.component || text(locale, "Section", "班次");
  const saveLabel = text(
    locale,
    `${saved ? "Unsave" : "Save"} section ${section.section}`,
    `${saved ? "取消收藏" : "收藏"}班次 ${section.section}`,
  );
  const facts = [
    [
      text(locale, "Session", "学期时段"),
      section.session ||
        section.sessionCode ||
        text(locale, "Not posted", "未公布"),
    ],
    [text(locale, "Class number", "班次编号"), section.classNumber],
    [
      text(locale, "Delivery", "授课方式"),
      section.instructionMode || "—",
      "instruction-modes",
    ],
    [
      text(locale, "Waitlist / capacity", "候补／容量"),
      `${section.availability?.waitlistTotal ?? "—"} / ${section.availability?.waitlistCapacity ?? "—"}`,
    ],
    [text(locale, "Course code", "课程代码"), section.courseId || "—"],
  ] as const;
  return (
    <li
      className="dw-section min-w-0 border-t border-border data-[focused=true]:bg-[var(--dw-amber-soft)]"
      data-class-number={section.classNumber}
      data-matches={matches}
      data-focused={savedFocus}
      data-saved-focus={savedFocus || undefined}
    >
      <div className="dw-section-grid px-1! @min-[40rem]/details:px-2!">
        <div className="dw-section-left">
          <div className="dw-section-identity">
            {watch && (
              <label className="dw-row-check">
                <Checkbox
                  checked={watched}
                  onCheckedChange={onToggleWatch}
                  aria-label={text(
                    locale,
                    `Watch section ${section.section} (#${section.classNumber})`,
                    `监控班次 ${section.section}（#${section.classNumber}）`,
                  )}
                />
              </label>
            )}
            <button
              type="button"
              className="dw-section-expand rounded-sm hover:text-primary! [&_strong]:text-control!"
              aria-expanded={expanded}
              aria-controls={detailId}
              aria-label={text(
                locale,
                `${expanded ? "Collapse" : "Expand"} ${component} ${section.section} details`,
                `${expanded ? "收起" : "展开"}${component} ${section.section}详情`,
              )}
              onClick={() => setExpanded(!expanded)}
            >
              <Iconify
                iconify={
                  expanded ? "lucide:chevron-down" : "lucide:chevron-right"
                }
                size={15}
              />
              <span>
                <strong>
                  {component}{" "}
                  <span className="dw-tabular">{section.section}</span>
                </strong>
                <small>
                  #{section.classNumber}{" "}
                  {section.instructionMode && (
                    <span>· {section.instructionMode}</span>
                  )}
                </small>
              </span>
            </button>
          </div>
          <div className="dw-section-people">
            {section.instructors.length ? (
              section.instructors.map((person) => {
                const key = instructorKey(person.email || person.name);
                const saved = savedInstructors.has(key);
                const label = text(
                  locale,
                  `${saved ? "Unsave" : "Save"} ${person.name} with this course`,
                  `${saved ? "取消收藏" : "收藏"}教师与课程的关联：${person.name}`,
                );
                return (
                  <div key={key} className="grid min-w-0 content-start gap-2.5">
                    <div className="dw-person">
                      <div className="dw-person-main">
                        <InstructorDirectoryIdentity
                          name={person.name}
                          email={person.email}
                          subject={subject}
                          size={28}
                          locale={locale}
                          showUnknownLabel
                          triggerClassName="whitespace-normal wrap-anywhere"
                        />
                      </div>
                      <Button
                        variant="ghost"
                        type="button"
                        className="dw-icon-button dw-teacher-save"
                        aria-label={label}
                        aria-pressed={saved}
                        title={label}
                        data-analytics-action="instructor_course_favorite"
                        data-analytics-label="instructor_course"
                        onClick={() => onSaveInstructor(person)}
                      >
                        <Iconify
                          iconify="lucide:star"
                          size={15}
                          fill={saved ? "currentColor" : "none"}
                        />
                      </Button>
                    </div>
                    <TeacherMiniScores
                      person={person}
                      locale={locale}
                      data={teachers[syllabusTeacherKey(person)]}
                    />
                  </div>
                );
              })
            ) : (
              <span className="dw-pending-person">
                <Iconify iconify="lucide:user-round" size={17} />
                {text(locale, "Instructor to be announced", "教师待公布")}
              </span>
            )}
          </div>
          {!matches && (
            <span className="dw-not-match">
              {text(locale, "Outside current preferences", "不符合当前筛选")}
            </span>
          )}
        </div>
        <div
          className="dw-section-meetings"
          aria-label={text(locale, "Meeting schedule", "上课安排")}
        >
          <SectionMeetings locale={locale} section={section} />
          <div className="dw-section-fees">
            <FeePills
              fees={(section.fees ?? []).filter(
                (f) => !commonFees.some((c) => c.description === f.description),
              )}
              locale={locale}
            />
          </div>
        </div>
        <div className="dw-section-seats @max-[25rem]/details:grid-cols-1!">
          <SectionAvailabilityView
            locale={locale}
            section={section}
            onRefresh={onRefresh}
          />
          <Button
            type="button"
            variant="ghost"
            className="dw-text-button dw-save-section"
            data-analytics-action="section_favorite"
            data-analytics-label="section"
            data-analytics-value={section.section}
            aria-pressed={saved}
            aria-label={saveLabel}
            title={saveLabel}
            onClick={onSave}
          >
            <Iconify
              iconify="lucide:bookmark"
              size={14}
              fill={saved ? "currentColor" : "none"}
            />
            {text(
              locale,
              saved ? "Section saved" : "Save section",
              saved ? "已收藏班次" : "收藏班次",
            )}
          </Button>
        </div>
      </div>
      <div id={detailId} className="dw-section-detail" hidden={!expanded}>
        {expanded && (
          <>
            {Boolean(section.fees?.length) && (
              <ul className="dw-fee-descriptions">
                {section.fees?.map((fee, index) => (
                  <li key={index}>{fee.description}</li>
                ))}
              </ul>
            )}
            <dl className="dw-section-facts">
              {facts.map(([label, value, topic]) => (
                <div key={label}>
                  <dt>
                    {label}
                    {topic && <ReferenceInfo topic={topic} locale={locale} />}
                  </dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3 grid divide-y divide-[var(--dw-line)] border-t border-[var(--dw-line)]">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-2 pb-2 last:pb-0">
                <span className="text-meta font-semibold tabular-nums">
                  {text(locale, "Section", "班次")} #{section.classNumber}
                </span>
                <Community
                  compact
                  target={{
                    kind: "section",
                    id: termCode + ":" + section.classNumber,
                    label:
                      subject + " · " + termCode + " #" + section.classNumber,
                  }}
                />
              </div>
              {section.instructors.map((person) => {
                const id = nameDotNumberFromEmail(person.email);
                return id ? (
                  <div
                    key={id}
                    className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-meta last:pb-0"
                  >
                    <span>{person.name}</span>
                    <Community
                      compact
                      target={{ kind: "instructor", id, label: person.name }}
                    />
                  </div>
                ) : null;
              })}
            </div>
          </>
        )}
      </div>
    </li>
  );
}
