"use client";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useEffect, useState } from "react";
import { useCourseView } from "@/hooks/use-course-view";
import { Iconify } from "@/components/ui/icons";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Button } from "@/components/ui/button";
import { text, type Locale } from "@/lib/i18n";
import type {
  SyllabusDiffLine,
  SyllabusDiffBlock,
  SyllabusRevisionChanges,
  SyllabusTextRevision,
} from "@/lib/syllabus/diff";
export function SyllabusRevisionHistory({
  code,
  locale,
}: {
  code: string;
  locale: Locale;
}) {
  const [open, setOpen] = useState(false),
    [versions, setVersions] = useState<SyllabusTextRevision[] | null>(),
    [listAttempt, setListAttempt] = useState(0),
    [before, setBefore] = useState(""),
    [after, setAfter] = useState(""),
    [lines, setLines] = useState<SyllabusDiffLine[]>([]),
    [blocks, setBlocks] = useState<SyllabusDiffBlock[]>([]),
    [changes, setChanges] = useState<SyllabusRevisionChanges | null>(null),
    [mode = "document", setMode] = useCourseView("syllabusCompare"),
    [loading, setLoading] = useState(false),
    [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0),
    [contextView, setContextView] = useCourseView("syllabusContext");
  const context = contextView === "all";
  const t = (en: string, zh: string) => text(locale, en, zh);
  useEffect(() => {
    const c = new AbortController();
    fetch(
      "/api/syllabus/revisions?" + new URLSearchParams({ code, view: "text" }),
      {
        signal: c.signal,
      },
    )
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(({ versions }: { versions: SyllabusTextRevision[] }) => {
        if (c.signal.aborted) return;
        setVersions(versions);
        if (versions.length >= 2) {
          setAfter(versions[0].id);
          setBefore(versions[1].id);
        }
      })
      .catch(() => {
        if (!c.signal.aborted) setVersions(null);
      });
    return () => c.abort();
  }, [code, listAttempt]);
  useEffect(() => {
    if (!open || !before || !after) return;
    const c = new AbortController();
    fetch(
      "/api/syllabus/revisions?" + new URLSearchParams({ code, before, after }),
      { signal: c.signal },
    )
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        if (!d.changes?.text) throw Error("Missing text revision");
        if (!c.signal.aborted) {
          setLines(d.lines);
          setBlocks(d.blocks);
          setChanges(d.changes);
        }
      })
      .catch(() => {
        if (!c.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [open, code, before, after, retry]);
  if (versions === null || (versions === undefined && listAttempt > 0)) {
    return (
      <Button
        variant="outline"
        size="sm"
        disabled={versions === undefined}
        onClick={() => {
          setVersions(undefined);
          setListAttempt((attempt) => attempt + 1);
        }}
      >
        {versions === null
          ? t(
              "Could not check revision history. Retry",
              "无法检查大纲修改记录，重试",
            )
          : t("Checking revision history…", "正在检查大纲修改记录…")}
      </Button>
    );
  }
  if (!versions || versions.length < 2) return null;
  const selectVersion = (side: "before" | "after", value: string) => {
    const index = versions.findIndex((v) => v.id === value);
    const other = versions.findIndex(
      (v) => v.id === (side === "before" ? after : before),
    );
    if (side === "before") {
      if (value === before) return;
      setBefore(value);
      if (other >= index || versions[other].textId === versions[index].textId)
        setAfter(versions[index - 1].id);
    } else {
      if (value === after) return;
      setAfter(value);
      if (other <= index || versions[other].textId === versions[index].textId)
        setBefore(versions[index + 1].id);
    }
    setLoading(true);
    setFailed(false);
  };
  const label = (version: SyllabusTextRevision) =>
    new Date(version.modifiedAt ?? version.fetchedAt).toLocaleString(
      locale === "zh" ? "zh-CN" : "en-US",
    ) +
    " · " +
    version.id.slice(0, 7);
  const added = lines.filter((line) => line.kind === "added").length,
    removed = lines.filter((line) => line.kind === "removed").length;
  const categories = changes
    ? [
        changes.links && t("Links changed", "链接变化"),
        changes.media && t("Images changed", "图片变化"),
        changes.presentation && t("Formatting changed", "排版变化"),
        changes.metadata && t("Source details changed", "来源信息变化"),
        changes.archiveRepresentation &&
          t("Archived layout added", "补存原版排版"),
      ].filter(Boolean)
    : [];
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setLoading(true);
          setFailed(false);
          setOpen(true);
        }}
        data-analytics-action="syllabus_revision_history"
      >
        <Iconify iconify="lucide:git-compare-arrows" size={14} />
        {t("Revision history", "内容修改历史")}
      </Button>
      <WorkspaceDialog
        open={open}
        onOpenChange={setOpen}
        wide
        title={t("Syllabus changes", "大纲内容修改记录")}
        description={t(
          "Compare archived versions. Green lines were added; red lines were removed.",
          "对比已归档版本：绿色为新增，红色为删除。",
        )}
        closeLabel={t("Close", "关闭")}
        guard={false}
        detectFormChanges={false}
      >
        <div className="grid gap-4">
          <div className="grid grid-cols-[repeat(2,_minmax(0,_1fr))] gap-3.5 max-[600px]:grid-cols-[minmax(0,_1fr)] [&_label]:grid [&_label]:min-w-0 [&_label]:gap-1.5 [&_label]:text-meta [&_label]:text-muted-foreground">
            <label>
              {t("Earlier version", "旧版本")}
              <ChoiceSelect
                value={before}
                onValueChange={(value) => selectVersion("before", value)}
              >
                {versions.slice(1).map((v) => (
                  <option key={v.id} value={v.id}>
                    {label(v)}
                  </option>
                ))}
              </ChoiceSelect>
            </label>
            <label>
              {t("Later version", "新版本")}
              <ChoiceSelect
                value={after}
                onValueChange={(value) => selectVersion("after", value)}
              >
                {versions.slice(0, -1).map((v) => (
                  <option key={v.id} value={v.id}>
                    {label(v)}
                  </option>
                ))}
              </ChoiceSelect>
            </label>
          </div>
          {loading ? (
            <p className="course-credits preview-summary-label helper-text flex gap-2 text-meta leading-[1.8] text-muted-foreground">
              <Iconify
                iconify="lucide:loader-circle"
                size={15}
                className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
              />
              {t("Loading versions…", "正在加载版本…")}
            </p>
          ) : failed ? (
            <Button
              variant="outline"
              onClick={() => {
                setLoading(true);
                setFailed(false);
                setRetry((n) => n + 1);
              }}
            >
              {t("Could not load · Retry", "加载失败 · 重试")}
            </Button>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3 text-meta [&_>_button]:ml-auto [&_>_span]:[color:#29745c] [&_>_span:nth-child(2)]:[color:#b44d5e] [&_p]:m-0">
                <span>
                  +{added} {t("added", "行新增")}
                </span>
                <span>
                  −{removed} {t("removed", "行删除")}
                </span>
              </div>
              {categories.length > 0 && (
                <p className="course-credits preview-summary-label helper-text flex gap-2 text-meta leading-[1.8] text-muted-foreground">
                  {categories.join(t(" · ", " · "))}
                </p>
              )}
              <div className="my-3 flex flex-wrap items-center gap-2">
                <ToggleGroup
                  type="single"
                  value={mode}
                  onValueChange={(next) => {
                    if (next === "document" || next === "lines") setMode(next);
                  }}
                  aria-label={t("Comparison view", "对比视图")}
                  size="sm"
                >
                  <ToggleGroupItem value="document">
                    {t("Document", "文档")}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="lines">
                    {t("Line diff", "逐行差异")}
                  </ToggleGroupItem>
                </ToggleGroup>
                {mode === "lines" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-pressed={context}
                    onClick={() => setContextView(context ? "changes" : "all")}
                  >
                    {context
                      ? t("Changes with context", "仅查看变更上下文")
                      : t("Show full document", "显示完整文档")}
                  </Button>
                )}
              </div>
              {mode === "document" ? (
                <>
                  <p className="m-0 flex flex-wrap items-center gap-3.5 text-meta [&_del]:[color:color-mix(in_srgb,_#b4233e_85%,_var(--ink))] [&_del]:[background:color-mix(in_srgb,_#dc7186_15%,_var(--surface))] [&_del]:[text-decoration:line-through] [&_ins]:[color:color-mix(in_srgb,_#17643e_85%,_var(--ink))] [&_ins]:underline [&_ins]:[text-underline-offset:3px] [&_ins]:[background:color-mix(in_srgb,_#68b38d_15%,_var(--surface))]">
                    <del>{t("Removed", "删除")}</del>
                    <ins>{t("Added", "新增")}</ins>
                  </p>
                  <div
                    className="max-h-[60dvh] min-w-0 overflow-auto rounded-[10px] p-5 text-control leading-[1.8] wrap-anywhere [border:1px_solid_var(--line)] max-[600px]:p-3.5 [&_>_[data-kind='added']_a::after]:text-control [&_>_[data-kind='added']_a::after]:[content:'_('_attr(href)_')'] [&_>_[data-kind='removed']_a::after]:text-control [&_>_[data-kind='removed']_a::after]:[content:'_('_attr(href)_')'] [&_>_div]:m-[0_auto] [&_>_div]:max-w-[75ch] [&_a]:underline [&_a]:[text-underline-offset:3px] [&_blockquote]:m-[0_0_1em] [&_del]:[color:color-mix(in_srgb,_#b4233e_85%,_var(--ink))] [&_del]:[background:color-mix(in_srgb,_#dc7186_15%,_var(--surface))] [&_del]:[text-decoration:line-through] [&_h1]:m-[1.5em_0_0.6em] [&_h1]:text-page-title [&_h1]:leading-[1.4] [&_h1]:font-semibold [&_h2]:m-[1.5em_0_0.6em] [&_h2]:text-section-title [&_h2]:leading-[1.4] [&_h2]:font-semibold [&_h3]:m-[1.5em_0_0.6em] [&_h3]:text-card-title [&_h3]:leading-[1.4] [&_h3]:font-semibold [&_h4]:m-[1.5em_0_0.6em] [&_h4]:text-card-title [&_h4]:leading-[1.4] [&_h4]:font-semibold [&_h5]:m-[1.5em_0_0.6em] [&_h5]:text-card-title [&_h5]:leading-[1.4] [&_h5]:font-semibold [&_h6]:m-[1.5em_0_0.6em] [&_h6]:text-card-title [&_h6]:leading-[1.4] [&_h6]:font-semibold [&_ins]:[color:color-mix(in_srgb,_#17643e_85%,_var(--ink))] [&_ins]:underline [&_ins]:[text-underline-offset:3px] [&_ins]:[background:color-mix(in_srgb,_#68b38d_15%,_var(--surface))] [&_ol]:m-[0_0_1em] [&_ol]:pl-[1.6em] [&_ol]:[list-style:decimal] [&_p]:m-[0_0_1em] [&_table]:m-[1em_0] [&_table]:w-full [&_table]:[border-collapse:collapse] [&_td]:p-2 [&_td]:text-left [&_td]:[border:1px_solid_var(--line)] [&_th]:p-2 [&_th]:text-left [&_th]:[border:1px_solid_var(--line)] [&_ul]:m-[0_0_1em] [&_ul]:pl-[1.6em] [&_ul]:[list-style:disc] [&:focus-visible]:[outline:2px_solid_var(--ink)] [&:focus-visible]:outline-offset-[3px]"
                    role="region"
                    aria-label={t("Document changes", "文档修改对比")}
                    tabIndex={0}
                  >
                    {blocks.map((block, index) => (
                      <div
                        key={index}
                        data-kind={block.kind}
                        role={block.kind === "same" ? undefined : "group"}
                        aria-label={
                          block.kind === "removed"
                            ? t("Removed", "删除")
                            : block.kind === "added"
                              ? t("Added", "新增")
                              : undefined
                        }
                        dangerouslySetInnerHTML={{ __html: block.html }}
                      />
                    ))}
                  </div>
                </>
              ) : (
                <div
                  className="max-h-[60dvh] overflow-auto rounded-[10px] text-meta leading-[1.7] [border:1px_solid_var(--line)] [&:focus-visible]:[outline:2px_solid_var(--ink)] [&:focus-visible]:outline-offset-[3px]"
                  role="region"
                  aria-label={t("Line-by-line changes", "逐行修改对比")}
                  tabIndex={0}
                >
                  {lines.map((line, index) => {
                    if (
                      !context &&
                      line.kind === "same" &&
                      !lines
                        .slice(Math.max(0, index - 3), index + 4)
                        .some((row) => row.kind !== "same")
                    )
                      return index === 0 || lines[index - 1].kind !== "same" ? (
                        <div
                          key={index}
                          className="p-[4px_16px] text-muted-foreground [background:var(--subtle-surface)]"
                        >
                          ···
                        </div>
                      ) : null;
                    return (
                      <div
                        className="grid grid-cols-[30px_30px_20px_minmax(0,_1fr)] gap-1.5 p-[4px_10px_4px_0] [border-bottom:1px_solid_color-mix(in_srgb,_var(--line)_35%,_transparent)] max-[600px]:grid-cols-[22px_22px_12px_minmax(0,_1fr)] max-[600px]:gap-[3px] [&_>_span]:text-center [&_>_span]:font-semibold [&_p]:m-0 [&_p]:wrap-anywhere [&_p]:whitespace-pre-wrap [&_small]:pt-[3px] [&_small]:text-right [&_small]:text-meta [&_small]:text-muted-foreground [&_small]:tabular-nums [&[data-kind='added']]:[background:color-mix(in_srgb,_#68b38d_12%,_var(--surface))] [&[data-kind='added']]:[border-left:3px_solid_#47996f] [&[data-kind='removed']]:[background:color-mix(in_srgb,_#dc7186_11%,_var(--surface))] [&[data-kind='removed']]:[border-left:3px_solid_#c85b72]"
                        data-kind={line.kind}
                        key={index}
                      >
                        <small>{line.before ?? ""}</small>
                        <small>{line.after ?? ""}</small>
                        <span
                          aria-label={
                            line.kind === "added"
                              ? t("Added", "新增")
                              : line.kind === "removed"
                                ? t("Removed", "删除")
                                : undefined
                          }
                        >
                          {line.kind === "added"
                            ? "+"
                            : line.kind === "removed"
                              ? "−"
                              : " "}
                        </span>
                        <p>{line.text}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </WorkspaceDialog>
    </>
  );
}
