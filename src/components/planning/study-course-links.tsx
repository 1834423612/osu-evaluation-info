"use client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import type { RefNode } from "@/lib/planning/reference-model";
import type { ExistingMatch } from "@/lib/planning/reference-solver";
import { semesterLabel } from "@/lib/planning/workspace";

export function StudyCourseLinks({
  locale,
  matches,
  selected,
  copy,
  disabled,
  nodes,
  onChange,
}: {
  locale: Locale;
  matches: ExistingMatch[];
  selected: string[];
  copy: boolean;
  disabled: boolean;
  nodes: RefNode[];
  onChange: (ids: string[]) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const byPath = new Map(nodes.map((node) => [node.path, node]));
  const count = matches.filter((m) => selected.includes(m.courseId)).length;
  const dest = copy ? t("new plan", "新方案") : t("current plan", "当前方案");
  return (
    <fieldset
      data-match-options
      disabled={disabled}
      className="m-0 grid min-w-0 gap-2 border-0 p-0"
    >
      <legend className="font-semibold">
        {t("Link existing courses", "关联已有课程")}
      </legend>
      <p className="m-0 text-meta leading-relaxed text-muted-foreground">
        {t(
          "The preview already uses these courses. On save, checked courses count toward the requirements shown below, without moving them or changing their status.",
          "预览已考虑这些课。保存时，勾选的课程会计入对应的专业要求，不改变学期或修读状态。",
        )}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-x-2 text-meta">
        <span className="tabular-nums">
          {t("Selected", "已选")} {count} / {matches.length}
        </span>
        <div className="flex gap-1">
          <Button
            type="button"
            size="sm"
            variant="link"
            className="px-1 text-meta"
            disabled={disabled || count === matches.length}
            onClick={() => onChange(matches.map((m) => m.courseId))}
          >
            {t("Select all", "全部勾选")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="link"
            className="px-1 text-meta"
            disabled={disabled || count === 0}
            onClick={() => onChange([])}
          >
            {t("Clear selection", "清空勾选")}
          </Button>
        </div>
      </div>
      <div className="grid max-h-72 divide-y divide-border overflow-y-auto overscroll-contain rounded-lg border border-border">
        {matches.map((match) => {
          const checked = selected.includes(match.courseId);
          const node = byPath.get(match.path);
          // A leaf often repeats the course code. Show the requirement it belongs to.
          const requirement =
            node?.title === match.code
              ? (node.parent && byPath.get(node.parent)?.title) ||
                t("Required course", "指定课程")
              : node?.title || t("Program requirement", "专业要求");
          return (
            <label
              key={match.courseId}
              className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-start gap-2 p-3 hover:bg-muted/60 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-inset has-[[data-state=checked]]:bg-teal-50"
            >
              <Checkbox
                checked={checked}
                disabled={disabled}
                className="mt-0.5"
                onCheckedChange={(next) =>
                  onChange(
                    next
                      ? [...selected, match.courseId]
                      : selected.filter((id) => id !== match.courseId),
                  )
                }
              />
              <span className="grid min-w-0 items-center gap-1 wrap-anywhere @min-[660px]/ref:grid-cols-[minmax(10rem,1fr)_1.2fr]">
                <span className="grid min-w-0">
                  <strong className="font-semibold">{match.code}</strong>
                  <span className="text-meta text-muted-foreground">
                    {match.status === "completed"
                      ? t("Completed", "已修")
                      : match.status === "in-progress"
                        ? t("In progress", "在修")
                        : t("Planned", "计划中")}{" "}
                    · {semesterLabel(match.term, locale)}
                  </span>
                </span>
                <span className="flex min-w-0 items-start gap-1.5 text-meta">
                  <Iconify
                    iconify="lucide:arrow-right"
                    size={16}
                    className="mt-0.5 shrink-0 text-muted-foreground"
                  />
                  <span>
                    <span className="sr-only">
                      {t("Requirement ", "对应要求 ")}
                    </span>
                    {requirement}
                  </span>
                </span>
              </span>
            </label>
          );
        })}
      </div>
      <p
        role="status"
        data-study-link-impact
        className="m-0 flex items-start gap-2 rounded-md bg-muted px-3 py-2 text-meta"
      >
        <Iconify iconify="lucide:link" size={16} className="mt-px shrink-0" />
        {count
          ? t(
              "Saving adds " +
                count +
                (count === 1 ? " link" : " links") +
                " to the " +
                dest +
                ". No duplicate courses or extra credits.",
              "保存后将在" +
                dest +
                "新增 " +
                count +
                " 条关联，课程和学分不会重复添加。",
            )
          : t(
              "No links selected. Existing courses stay in place.",
              "不新增关联，保留原有课程。",
            )}
      </p>
    </fieldset>
  );
}
