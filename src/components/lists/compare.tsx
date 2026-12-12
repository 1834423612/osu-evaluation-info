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

function readablePath(row: ListDetail, key: string, locale: Locale) {
  const fields: Record<string, [string, string]> = {
    title: ["Title", "标题"],
    description: ["Description", "简介"],
    major: ["Major", "专业"],
    career: ["Level", "学历层次"],
    year: ["Year", "年级"],
    term: ["Semester", "学期"],
    session: ["Session", "学期时段"],
    tags: ["Topics", "主题标签"],
    cover: ["Cover", "封面"],
    groups: ["Group", "分区"],
    items: ["Item", "条目"],
    order: ["Order", "排序"],
    note: ["Note", "批注"],
    score: ["Rating", "评分"],
    course: ["Course", "课程"],
  };
  const parts = key.split(" / ");
  return parts
    .map((part, index) => {
      if (Object.hasOwn(fields, part)) return text(locale, ...fields[part]);
      if (!/^[\da-f-]{36}$/i.test(part)) return part;
      if (index === 1)
        return (
          row.content.groups.find((group) => group.id === part)?.title ||
          part.slice(0, 6)
        );
      const item = row.content.groups
        .find((group) => group.id === parts[1])
        ?.items.find((item) => item.id === part);
      if (!item) return part.slice(0, 6);
      const code = item.subject + " " + item.catalogNumber;
      return [
        parts[index + 1] === code ? "" : code,
        item.classNumber && "#" + item.classNumber,
      ]
        .filter(Boolean)
        .join(" ");
    })
    .filter(Boolean)
    .join(" / ");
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
  const [busy, setBusy] = useState(false);
  const [picks, setPicks] = useState<Picks>({});
  const id = row.id,
    sourceId = source.id;
  useEffect(() => {
    let active = true;
    postList({ action: "preview", id, sourceId })
      .then((result) => {
        if (active) setPreview(result);
      })
      .catch((e) => {
        if (active) setError(failure(e));
      });
    return () => {
      active = false;
    };
  }, [id, sourceId]);
  const choices = preview && resolveChanges(preview.changes, picks);
  const pending =
    preview?.changes.filter(
      (change) => change.conflict && !Object.hasOwn(picks, change.key),
    ).length ?? 0;
  async function apply() {
    if (!preview || !choices || busy) return;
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
          <div className="space-y-5">
            {preview.changes.map((change) => {
              const chosen = Object.hasOwn(picks, change.key)
                ? picks[change.key]
                : change.conflict
                  ? ""
                  : "theirs";
              const label = readablePath(row, change.key, locale);
              return (
                <div key={change.key}>
                  <h3 className="mb-2 flex flex-wrap items-center justify-between gap-2 text-control font-semibold wrap-anywhere">
                    {label}
                    {change.conflict && (
                      <span
                        className={
                          chosen
                            ? "inline-flex items-center gap-1.5 text-meta text-[#136546]"
                            : "inline-flex items-center gap-1.5 text-meta text-[#914c12]"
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
                            {change[key] || "—"}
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
      {preview && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#dcd5d0] bg-[#fffdf8] pt-3">
          <span
            role="status"
            className="inline-flex items-center gap-2 text-meta font-medium tabular-nums max-[360px]:mx-auto"
          >
            <Iconify
              iconify={
                pending ? "lucide:triangle-alert" : "lucide:check-circle2"
              }
              className={pending ? "text-[#914c12]" : "text-[#136546]"}
              size={16}
            />
            {pending
              ? t(`${pending} unresolved`, `还有 ${pending} 处冲突`)
              : t("Ready to merge", "可合并")}
          </span>
          <Button
            className="min-h-11 max-[360px]:w-full"
            disabled={!choices || busy || error === "conflict"}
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
