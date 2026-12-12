import { useEffect, useState } from "react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Button } from "@/components/ui/button";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { StateNotice } from "@/components/ui/workspace-panel";
import { text, type Locale } from "@/lib/i18n";
import { resolveChanges, type Picks } from "@/lib/lists/editor";
import type { ListDetail, ListSummary, MergePreview } from "@/lib/lists/model";
import { failure, postList } from "./client";
import { Problem } from "./shared";

function readablePath(row: ListDetail, key: string, locale: Locale) {
  const fields: Record<string, [string, string]> = {
    title: ["Title", "标题"],
    description: ["Description", "简介"],
    major: ["Major", "专业"],
    career: ["Level", "学历层次"],
    year: ["Year", "年级"],
    term: ["Semester", "学期"],
    session: ["Session", "学期时段"],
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
      title={t("Review changes", "比较改动")}
      description={source.title + " → " + row.title}
      closeLabel={t("Close", "关闭")}
      dirty={Object.keys(picks).length > 0}
      detectFormChanges={false}
    >
      {!preview && !error && (
        <StateNotice>{t("Comparing versions…", "正在比较版本…")}</StateNotice>
      )}
      {preview && (
        <>
          {!preview.changes.length && (
            <StateNotice>
              {t(
                "The content already matches. Merge to mark this version as reviewed.",
                "内容已一致。合并后将标记此版本已处理。",
              )}
            </StateNotice>
          )}
          <div className="space-y-4">
            {preview.changes.map((change) => {
              const chosen = Object.hasOwn(picks, change.key)
                ? picks[change.key]
                : change.conflict
                  ? ""
                  : "theirs";
              const label = readablePath(row, change.key, locale);
              return (
                <div key={change.key}>
                  <h3 className="mb-1 text-control font-semibold wrap-anywhere">
                    {label}
                    {change.conflict && (
                      <span className="ml-2 text-primary">
                        {t("Conflict", "冲突")}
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
                    className="gap-2 sm:grid-cols-2"
                  >
                    {(["ours", "theirs"] as const).map((key) => (
                      <label
                        key={key}
                        className="flex min-w-0 cursor-pointer items-start gap-2 rounded-lg border border-border p-3 text-control hover:bg-muted has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent"
                      >
                        <RadioGroupItem value={key} className="mt-1" />
                        <span className="grid min-w-0 gap-1">
                          <span className="text-meta text-muted-foreground">
                            {key === "ours"
                              ? t("Keep current", "保留当前") +
                                " · v" +
                                preview.version
                              : t("Use incoming", "采用改动") +
                                " · v" +
                                preview.sourceVersion}
                          </span>
                          <span className="max-h-40 overflow-y-auto wrap-anywhere whitespace-pre-wrap">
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
        </>
      )}
      {error && <Problem code={error} locale={locale} />}
      {preview && (
        <div className="sticky bottom-0 mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border bg-card py-2">
          {!choices && (
            <span
              role="status"
              className="mr-auto text-meta text-muted-foreground"
            >
              {t("Choose a version for each conflict.", "请逐项解决冲突。")}
            </span>
          )}
          <Button
            disabled={!choices || busy || error === "conflict"}
            onClick={() => void apply()}
          >
            {t("Merge changes", "合并改动")}
          </Button>
        </div>
      )}
    </WorkspaceDialog>
  );
}
