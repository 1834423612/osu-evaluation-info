"use client";
import { useState } from "react";
import { useSavedSyllabi } from "@/hooks/use-saved-syllabi";
import { sameRevision, syllabusHasUpdate } from "@/lib/syllabus/saved";
import type { SyllabusDocument, SyllabusResult } from "@/lib/syllabus/types";
import { text, type Locale } from "@/lib/i18n";
export function SyllabusUpdateNotice({
  result,
  locale,
}: {
  result: SyllabusResult<SyllabusDocument>;
  locale: Locale;
}) {
  const { savedSyllabi, acknowledge } = useSavedSyllabi();
  const [kept, setKept] = useState(false);
  const item = savedSyllabi.find((item) => item.id === result.data.entry.code);
  if (!item || !syllabusHasUpdate(item)) return null;
  const current =
    result.source !== "backup" && sameRevision(item.latest, result.data);
  return (
    <div
      className="my-3 rounded-[8px] bg-accent p-[10px_12px] text-meta leading-[1.6] text-accent-foreground [border:1px_solid_var(--accent-border)] [&_button]:min-h-8 [&_button]:cursor-pointer [&_button]:rounded-[5px] [&_button]:bg-card [&_button]:p-[4px_10px] [&_button]:[border:1px_solid_var(--accent-border)] [&_button:disabled]:cursor-default [&_button:disabled]:opacity-[0.5] [&_p]:my-[4px_8px]"
      role="status"
      data-syllabus-update
    >
      <strong>
        {text(
          locale,
          "Source updated since you saved it",
          "收藏后来源版本有更新",
        )}
      </strong>
      <p>
        {kept
          ? text(
              locale,
              "Notification kept. You can mark it as read later.",
              "提醒已保留，可稍后标为已读。",
            )
          : text(
              locale,
              "Opening this syllabus keeps the notification. Clear it when you have reviewed the update.",
              "打开大纲不会清除提醒。确认查看更新后，可手动标为已读。",
            )}
      </p>
      {!current ? (
        <p>
          {text(
            locale,
            "Load the latest official version to mark this update as read.",
            "需载入最新官方版本后才能消除本次提醒。",
          )}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 [&_a]:inline-flex [&_a]:items-center [&_a]:gap-1 [&_a]:text-primary">
        <button
          type="button"
          disabled={!current}
          onClick={() =>
            acknowledge(item.id, {
              snapshotId: result.data.snapshotId,
              modifiedAt: result.data.modifiedAt,
            })
          }
        >
          {text(locale, "Mark as read", "标为已读")}
        </button>
        <button type="button" onClick={() => setKept(true)}>
          {text(locale, "Keep unread", "暂时保留提醒")}
        </button>
      </div>
    </div>
  );
}
