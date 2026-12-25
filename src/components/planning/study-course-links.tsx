"use client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import type { RefNode } from "@/lib/planning/reference-model";
import type { ExistingMatch } from "@/lib/planning/reference-solver";
import { semesterLabel } from "@/lib/planning/workspace";

export function StudyCourseLinks({
  automatic,
  locale,
  matches,
  selected,
  copy,
  disabled,
  nodes,
  onChange,
}: {
  automatic: string[];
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
    <details
      data-match-options=""
      className="group/matches min-w-0 rounded-xl border border-border bg-card"
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-xl p-3 hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <Iconify
          iconify="lucide:list-checks"
          size={20}
          className="shrink-0 text-[#17604f]"
        />
        <span className="grid min-w-0 flex-1 gap-1">
          <strong className="font-semibold">
            {t("Course matches", "已有课程归类")} · {count}/{matches.length}
          </strong>
          <span className="text-meta leading-relaxed text-muted-foreground">
            {count === automatic.length &&
            automatic.every((id) => selected.includes(id))
              ? t(
                  "Automatically matched " +
                    count +
                    " courses. " +
                    (count === matches.length
                      ? "No action needed."
                      : "Optional review for planned courses or multiple matches."),
                  "已自动归类 " +
                    count +
                    " 门。" +
                    (count === matches.length
                      ? "无需操作，可展开查看。"
                      : "可展开核对计划中的课程或有多种归属的课程。"),
                )
              : count
                ? t(
                    count +
                      " of " +
                      matches.length +
                      " selected for the " +
                      dest +
                      ". Review or change categories.",
                    "已选 " +
                      count +
                      " / " +
                      matches.length +
                      " 门计入" +
                      dest +
                      "的专业要求，点开可调整。",
                  )
                : t(
                    "Optional. These courses are already in the schedule.",
                    "可选。课表已包含这些课，无需重复添加。",
                  )}
          </span>
        </span>
        <Iconify
          iconify="lucide:chevron-down"
          size={17}
          className="shrink-0 group-open/matches:rotate-180"
        />
      </summary>
      <fieldset
        disabled={disabled}
        className="m-0 grid min-w-0 gap-2 border-0 px-3 pb-3"
      >
        <legend className="sr-only">
          {t(
            "Choose courses for the degree checklist",
            "选择计入毕业清单的课程",
          )}
        </legend>
        <p className="m-0 text-meta leading-relaxed text-muted-foreground">
          {t(
            "Each row shows a course and the requirement it can meet. A new plan preselects clear matches for completed or ongoing courses. Saving records the category without moving a course, changing its status or adding credits twice.",
            "每门课下方或右侧列出它能满足的要求。新方案会预选归类明确的已修、在修课程。保存后，毕业清单会记下这项对应关系，不改变学期和修读状态，也不会重复算学分。",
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
          <Iconify iconify="lucide:info" size={16} className="mt-px shrink-0" />
          {count
            ? t(
                "The " +
                  dest +
                  " will count " +
                  count +
                  " selected courses toward these requirements. Your official audit stays unchanged.",
                dest +
                  "的专业要求将计入所选的 " +
                  count +
                  " 门课，不影响学校的正式审核。",
              )
            : t(
                "No categories selected. These courses stay in place.",
                "不记录课程归类，已有课程仍会保留。",
              )}
        </p>
      </fieldset>
    </details>
  );
}
