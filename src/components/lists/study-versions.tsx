import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { text, type Locale } from "@/lib/i18n";
import { studySchema, type Study } from "@/lib/lists/model";
import type { Pathway } from "@/lib/lists/pathway-schedule";
import { studyVersionFrom } from "@/lib/lists/study";

export function AddVersions({
  data,
  program,
  locale,
  apply,
}: {
  data: Study;
  program: Pathway;
  locale: Locale;
  apply: (versions: Study["versions"]) => void;
}) {
  const t = (a: string, b: string) => text(locale, a, b);
  const [open, toggle] = useState(false);
  const [selected, pick] = useState<string[]>([]);
  const title = t("Add from major", "从专业添加版本");
  const close = () => {
    toggle(false);
    pick([]);
  };
  const choices = program.variants.filter(
    (v) =>
      !data.versions.some(
        (a) =>
          a.basis?.program === program.code &&
          a.basis.variant === v.id &&
          a.basis.publication === program.meta.publication &&
          a.courses.length,
      ),
  );
  if (
    !choices.length ||
    data.versions.length >= 16 ||
    data.campus !== program.meta.campus ||
    data.versionLabel !== program.versionLabel
  )
    return null;
  const versions = choices
    .filter((v) => selected.includes(v.id))
    .map((v) => studyVersionFrom(program, v, locale));
  const allowed =
    !!versions.length &&
    studySchema.safeParse({
      ...data,
      versions: [...data.versions.filter((v) => v.courses.length), ...versions],
    }).success;
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="min-h-10 px-1! text-meta text-teal-800"
        onClick={() => toggle(true)}
      >
        <Iconify iconify="lucide:plus" size={16} />
        {title}
      </Button>
      {open && (
        <WorkspaceDialog
          open
          onOpenChange={close}
          title={title}
          description={
            program.code +
            " · " +
            program.versionLabel +
            " · " +
            t("Your existing versions stay unchanged.", "保留已编排的版本。")
          }
          closeLabel={t("Close", "关闭")}
          detectFormChanges={false}
        >
          <div className="grid min-w-0 gap-2">
            <div className="flex items-center justify-between text-meta">
              <span>
                {selected.length} / {choices.length}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  pick(
                    selected.length === choices.length
                      ? []
                      : choices.map((v) => v.id),
                  )
                }
              >
                {selected.length === choices.length
                  ? t("Clear", "清空选择")
                  : t("Select all", "全选")}
              </Button>
            </div>
            {choices.map((v) => (
              <button
                type="button"
                key={v.id}
                aria-pressed={selected.includes(v.id)}
                onClick={() =>
                  pick(
                    selected.includes(v.id)
                      ? selected.filter((id) => id !== v.id)
                      : [...selected, v.id],
                  )
                }
                className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-[#e5dfd8] px-3 py-2 text-left text-control hover:border-teal-700 aria-pressed:border-teal-700 aria-pressed:bg-teal-50 aria-pressed:text-teal-900"
              >
                <Iconify
                  className="shrink-0"
                  iconify={
                    selected.includes(v.id) ? "lucide:check" : "lucide:plus"
                  }
                  size={18}
                />
                <span className="min-w-0">
                  <strong>{t(v.title, v.titleZh)}</strong>
                  <span className="line-clamp-2 text-meta text-muted-foreground">
                    {t(v.note, v.noteZh)}
                  </span>
                </span>
              </button>
            ))}
            {!!versions.length && !allowed && (
              <p role="status" className="text-meta text-amber-900">
                {t(
                  "Check course fields and the 16 version / 300 course limits.",
                  "请核对课程字段，最多 16 个版本、300 门不同课程。",
                )}
              </p>
            )}
            <div className="sticky bottom-0 mt-1 flex justify-end gap-2 border-t bg-card pt-3">
              <Button type="button" variant="ghost" onClick={close}>
                {t("Cancel", "取消")}
              </Button>
              <Button
                type="button"
                disabled={!allowed}
                onClick={() => {
                  apply(versions);
                  close();
                }}
              >
                {t("Add versions", "添加版本")} · {selected.length}
              </Button>
            </div>
          </div>
        </WorkspaceDialog>
      )}
    </>
  );
}
