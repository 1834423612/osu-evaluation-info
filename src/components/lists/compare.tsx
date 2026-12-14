import { useEffect, useState } from "react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Button } from "@/components/ui/button";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { StateNotice } from "@/components/ui/workspace-panel";
import { text, type Locale } from "@/lib/i18n";
import { resolveChanges, type Picks } from "@/lib/lists/editor";
import type { ListDetail, ListSummary, MergePreview } from "@/lib/lists/model";
import { failure, postList } from "./client";
import { Iconify } from "@/components/ui/icons";
import { Cover, Problem } from "./shared";

type ComparedField = MergePreview["changes"][number];
export function comparisonValue(
  change: ComparedField,
  side: "ours" | "theirs",
  locale: Locale,
) {
  if (change.absent === side)
    return text(locale, "Not in this version", "此版本中不存在");
  return change[side] || "—";
}
export function changeHeading(
  row: ListDetail,
  change: ComparedField,
  locale: Locale,
) {
  const { key, context } = change;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const fieldNames: Record<string, string> = {
    groups: t("Group layout and courses", "分区与课程整体布局"),
    title: t("Title", "标题"),
    description: t("Description", "简介"),
    major: t("Major", "专业"),
    career: t("Level", "学历层次"),
    year: t("Year", "年级"),
    term: t("Semester", "学期"),
    session: t("Session", "学期时段"),
    tags: t("Topics", "主题标签"),
    cover: t("Cover", "封面"),
    move: t("Move course", "移动课程"),
    note: t("Note", "批注"),
    score: t("Rating", "评分"),
    course: t("Course", "课程"),
  };
  // Only use IDs for lookups. An incoming addition may have no matching local row.
  const parts = key.split(" / ");
  const [, groupId, slot, itemId] = parts;
  const group = row.content.groups.find((g) => g.id === groupId);
  const item = group?.items.find((i) => i.id === itemId);
  const course = item ? item.subject + " " + item.catalogNumber : "";
  const section = item?.classNumber ? "#" + item.classNumber : "";
  const last = parts.at(-1)!;
  let field = Object.hasOwn(fieldNames, last) ? fieldNames[last] : "";
  if (groupId === "order") field = t("Group order", "分区顺序");
  else if (itemId === "order") field = t("Course order", "课程顺序");
  else if (slot === "items" && parts.length === 4) field = fieldNames.course;
  else if (groupId && !slot) field = t("Group", "分区");
  else if (slot === "title") field = t("Group title", "分区名称");
  return {
    group: context?.group ?? group?.title,
    course: context?.course ?? course,
    section: context?.section ?? section,
    field: field || t("List", "课单"),
  };
}

export function Compare({
  row,
  source,
  locale,
  close,
  merged,
}: {
  row: ListDetail;
  source: ListSummary;
  locale: Locale;
  close: () => void;
  merged: () => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [preview, setPreview] = useState<MergePreview>();
  const [error, setError] = useState("");
  const [conflictsOnly, setConflictsOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [picks, setPicks] = useState<Picks>({});
  const id = row.id,
    sourceId = source.id;
  useEffect(() => {
    let active = true;
    postList({ action: "preview", id, sourceId })
      .then((result) => {
        if (!active) return;
        if (
          result.version !== row.version ||
          result.sourceVersion !== source.version
        )
          setError("conflict");
        else setPreview(result);
      })
      .catch((e) => {
        if (active) setError(failure(e));
      });
    return () => {
      active = false;
    };
  }, [id, sourceId, row.version, source.version]);
  const stale = error === "conflict" || error === "not_found";
  const choices = preview && resolveChanges(preview.changes, picks);
  const conflicts = preview?.changes.filter((change) => change.conflict) ?? [];
  const pending =
    preview?.changes.filter(
      (change) => change.conflict && !Object.hasOwn(picks, change.key),
    ).length ?? 0;
  async function apply() {
    if (!preview || !choices || busy || stale) return;
    setBusy(true);
    setError("");
    try {
      await postList({
        action: "merge",
        id,
        sourceId,
        version: preview.version,
        sourceVersion: preview.sourceVersion,
        choices,
      });
      merged();
    } catch (e) {
      setError(failure(e));
      setBusy(false);
    }
  }
  return (
    <WorkspaceDialog
      open
      onOpenChange={(value) => {
        if (!value && !busy) close();
      }}
      wide
      className="rounded-xl bg-[#fffdf8] sm:max-w-[896px] [&_h2+p]:line-clamp-2 [&>div:has(>[data-merge-options])]:flex-col [@media(min-height:520px)]:[&>div:has(>[data-merge-options])]:flex"
      title={t("Review changes", "比较改动")}
      description={t(
        "Compare the two versions and choose which changes to keep.",
        "逐项比较两个版本，选择要保留的内容。",
      )}
      closeLabel={t("Close", "关闭")}
      dirty={Object.keys(picks).length > 0}
      detectFormChanges={false}
    >
      {!preview && !error && (
        <StateNotice>{t("Comparing versions…", "正在比较版本…")}</StateNotice>
      )}
      {preview && (
        <div
          data-merge-options
          className="min-h-0 scroll-py-16 overscroll-contain pt-1 pb-5 [@media(min-height:520px)]:overflow-y-auto"
        >
          {!preview.changes.length && (
            <StateNotice>
              {t(
                "The content already matches. Merge to mark this version as reviewed.",
                "内容已一致。合并后将标记此版本已处理。",
              )}
            </StateNotice>
          )}
          <div className="relative mb-5 grid grid-cols-2 items-start gap-10 border-b-2 border-[#342a39] pb-5">
            <div className="absolute top-[22px] left-1/2 -translate-x-1/2 -translate-y-1/2 text-[#675570]">
              <Iconify iconify="lucide:git-compare-arrows" />
            </div>
            {[row, source].map((list, i) => (
              <div
                key={list.id}
                className="flex min-w-0 flex-col gap-2 max-sm:items-center max-sm:text-center sm:flex-row sm:items-center sm:gap-3"
              >
                <Cover value={list.cover} size={44} />
                <div className="min-w-0 text-control">
                  <span className="flex flex-wrap items-baseline gap-x-2 text-meta text-muted-foreground max-sm:justify-center">
                    {i ? t("Incoming", "待引入") : t("Current", "当前课单")}{" "}
                    <b className="tabular-nums">
                      v{i ? preview.sourceVersion : preview.version}
                    </b>
                  </span>
                  <p className="mt-0.5 line-clamp-2 font-semibold wrap-anywhere break-keep">
                    {list.title}
                  </p>
                </div>
              </div>
            ))}
          </div>
          {row.proposed && (
            <StateNotice>
              {t(
                "Merging withdraws your current proposal.",
                "合并会撤回你的当前提议。",
              )}
            </StateNotice>
          )}
          {!!preview.changes.length && (
            <div className="mb-4 flex flex-wrap items-center gap-2 text-control">
              <Button
                size="sm"
                variant={!conflictsOnly ? "secondary" : "ghost"}
                aria-pressed={!conflictsOnly}
                onClick={() => setConflictsOnly(false)}
              >
                {t("All changes", "全部改动")} {preview.changes.length}
              </Button>
              {!!conflicts.length && (
                <Button
                  size="sm"
                  variant={conflictsOnly ? "secondary" : "ghost"}
                  aria-pressed={conflictsOnly}
                  onClick={() => setConflictsOnly(true)}
                >
                  {t("Conflicts", "冲突")} {conflicts.length}
                </Button>
              )}
              {conflicts.length > 1 && pending > 0 && (
                <details className="ml-auto">
                  <summary className="cursor-pointer py-2 font-semibold text-primary">
                    {t("Resolve remaining", "批量处理剩余冲突")} ({pending})
                  </summary>
                  <div className="flex flex-wrap gap-1">
                    {(["ours", "theirs"] as const).map((key) => (
                      <Button
                        size="sm"
                        key={key}
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          setPicks({
                            ...Object.fromEntries(
                              conflicts.map((c) => [c.key, key]),
                            ),
                            ...picks,
                          })
                        }
                      >
                        {key === "ours"
                          ? t("Keep current", "保留当前")
                          : t("Use incoming", "采用改动")}
                      </Button>
                    ))}
                  </div>
                </details>
              )}
              {Object.keys(picks).length > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setPicks({})}
                >
                  {t("Reset choices", "重置选择")}
                </Button>
              )}
            </div>
          )}
          <div className="space-y-5">
            {preview.changes
              .filter((c) => !conflictsOnly || c.conflict)
              .map((change) => {
                const chosen = Object.hasOwn(picks, change.key)
                  ? picks[change.key]
                  : change.conflict
                    ? ""
                    : "theirs";
                const { group, course, section, field } = changeHeading(
                  row,
                  change,
                  locale,
                );
                const label = [group, course, section, field]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <div key={change.key}>
                    <h3 className="mb-2 flex items-end justify-between gap-2 text-control font-semibold wrap-anywhere">
                      <span className="grid min-w-0 gap-0.5">
                        {group && (
                          <span className="text-meta font-medium text-muted-foreground">
                            {group}
                          </span>
                        )}
                        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          {course && <b>{course}</b>}
                          {section && (
                            <span className="text-meta font-medium text-muted-foreground tabular-nums">
                              {section}
                            </span>
                          )}
                          <span className="break-keep">{field}</span>
                        </span>
                      </span>
                      {change.conflict && (
                        <span
                          className={
                            chosen
                              ? "inline-flex shrink-0 items-center gap-1.5 text-meta text-[#136546]"
                              : "inline-flex shrink-0 items-center gap-1.5 text-meta text-[#914c12]"
                          }
                        >
                          <Iconify
                            iconify={
                              chosen
                                ? "lucide:circle-check"
                                : "lucide:triangle-alert"
                            }
                            size={16}
                          />
                          {chosen
                            ? t("Resolved", "已选择")
                            : t("Conflict", "冲突")}
                        </span>
                      )}
                    </h3>
                    {change.conflict && change.base !== undefined && (
                      <details className="mb-1 text-meta text-muted-foreground">
                        <summary className="cursor-pointer py-1">
                          {t("Common original", "共同原文")}
                        </summary>
                        <p className="max-h-36 overflow-auto border-l-2 border-[#cbbec9] px-3 py-1 wrap-anywhere whitespace-pre-wrap">
                          {change.base || "—"}
                        </p>
                      </details>
                    )}
                    <RadioGroup
                      aria-label={label}
                      value={chosen}
                      disabled={busy}
                      onValueChange={(value) => {
                        if (value === "ours" || value === "theirs")
                          setPicks({ ...picks, [change.key]: value });
                      }}
                      className="gap-px overflow-hidden rounded-sm border border-[#dcd5d0] bg-[#dcd5d0] sm:grid-cols-2"
                    >
                      {(["ours", "theirs"] as const).map((key) => (
                        <label
                          key={key}
                          className={
                            key === "ours"
                              ? "flex min-w-0 cursor-pointer items-start gap-3 bg-white p-3 text-control hover:bg-[#f3f1fa] has-[[data-state=checked]]:bg-[#edeafa] has-[[data-state=checked]]:text-[#39276e]"
                              : "flex min-w-0 cursor-pointer items-start gap-3 bg-white p-3 text-control hover:bg-[#eaf6ee] has-[[data-state=checked]]:bg-[#def3e8] has-[[data-state=checked]]:text-[#154832]"
                          }
                        >
                          <RadioGroupItem
                            value={key}
                            className="mt-0.5 border-current text-inherit shadow-none [&_[data-slot=radio-group-indicator]>span]:bg-current"
                          />
                          <span className="grid min-w-0 gap-1">
                            <span className="text-meta font-semibold">
                              {key === "ours"
                                ? t("Keep current", "保留当前") +
                                  " · v" +
                                  preview.version
                                : t("Use incoming", "采用改动") +
                                  " · v" +
                                  preview.sourceVersion}
                            </span>
                            <span className="max-h-44 overflow-y-auto leading-relaxed wrap-anywhere whitespace-pre-wrap">
                              {comparisonValue(change, key, locale)}
                            </span>
                          </span>
                        </label>
                      ))}
                    </RadioGroup>
                  </div>
                );
              })}
          </div>
        </div>
      )}
      {error && <Problem code={error} locale={locale} />}
      {stale && (
        <Button onClick={close} className="mt-2 min-h-11">
          {t("Return to latest list", "返回最新课单")}
        </Button>
      )}
      {preview && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#dcd5d0] bg-[#fffdf8] pt-3">
          <span
            role="status"
            className="inline-flex items-center gap-2 text-meta font-medium tabular-nums max-[360px]:mx-auto"
          >
            <Iconify
              iconify={
                pending || stale
                  ? "lucide:triangle-alert"
                  : "lucide:check-circle2"
              }
              className={pending || stale ? "text-[#914c12]" : "text-[#136546]"}
              size={16}
            />
            {pending
              ? t(`${pending} unresolved`, `还有 ${pending} 处冲突`)
              : stale
                ? t("Review again", "需重新审核")
                : t("Ready to merge", "可合并")}
          </span>
          <Button
            className="min-h-11 max-[360px]:w-full"
            disabled={!choices || busy || stale}
            onClick={() => void apply()}
          >
            <Iconify iconify="lucide:git-branch" />
            {t("Merge changes", "合并改动")}
          </Button>
        </div>
      )}
    </WorkspaceDialog>
  );
}
