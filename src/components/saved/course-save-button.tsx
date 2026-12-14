"use client";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { savedScope } from "@/lib/saved/scope";
import type { CatalogCourse } from "@/lib/catalog/types";
import { text, type Locale } from "@/lib/i18n";
export function CourseSaveButton({
  course,
  saved,
  locale,
  onSave,
  compact = false,
}: {
  course: CatalogCourse;
  saved: boolean;
  locale: Locale;
  onSave: (course: CatalogCourse) => void;
  compact?: boolean;
}) {
  const label = saved
    ? text(locale, "Edit saved folders", "修改收藏夹")
    : text(locale, "Save course", "收藏课程");
  return (
    <Button
      type="button"
      className={
        saved
          ? "border-primary/25 bg-accent text-primary hover:bg-primary/10"
          : undefined
      }
      variant={saved ? "outline" : "ghost"}
      size={compact ? "icon-sm" : "sm"}
      aria-label={`${label} · ${course.subject} ${course.catalogNumber}`}
      aria-pressed={saved}
      title={label}
      data-analytics-action={
        saved ? "course_favorite_folders" : "course_favorite"
      }
      onClick={(event) => {
        event.stopPropagation();
        event.currentTarget.focus({ preventScroll: true });
        if (saved)
          window.dispatchEvent(
            new CustomEvent("course-atlas:favorite-added", {
              detail: {
                key: "course:" + course.id,
                title: course.subject + " " + course.catalogNumber,
                scope: savedScope(),
              },
            }),
          );
        else onSave(course);
      }}
    >
      {saved ? (
        <Iconify
          iconify="lucide:bookmark"
          className="[&_path]:fill-current"
          size={15}
        />
      ) : (
        <Iconify iconify="lucide:bookmark" size={15} />
      )}
      {compact ? null : label}
    </Button>
  );
}
