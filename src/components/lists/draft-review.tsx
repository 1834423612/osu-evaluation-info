import { SectionReader } from "./section-reader";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { localizedTerm, text, type Locale } from "@/lib/i18n";
import { semesterSections } from "@/lib/lists/sections";
import { draftChecks } from "@/lib/lists/draft-review";
import type { ListFields } from "./client";
import { Cover, RichText, itemContext } from "./shared";

function ReaderPreview({
  selected,
  form,
  locale,
  byLink,
  close,
}: {
  selected: number;
  form: ListFields;
  locale: Locale;
  byLink: boolean;
  close: () => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { author, content, visibility } = form;
  const {
    title,
    description,
    term,
    session,
    major,
    year,
    career,
    cover,
    tags,
  } = content;
  const access =
    visibility === "private"
      ? t("Only me", "仅自己")
      : byLink
        ? t("Anyone with the link", "持有链接的所有人")
        : t("Everyone", "所有人");
  const context = [
    major,
    career,
    /^\d+$/.test(year) ? t("Year " + year, "第 " + year + " 年") : year,
    term.trim()
      ? localizedTerm(term.trim(), locale)
      : content.study
        ? t("Semester plan", "分学期编排")
        : t("Any term", "不限学期"),
    session,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <WorkspaceDialog
      open
      wide
      onOpenChange={close}
      detectFormChanges={false}
      title={t("Reader preview", "读者预览")}
      description={t(
        "Previewing does not save or publish changes.",
        "预览不会保存或发布改动。",
      )}
      closeLabel={t("Close", "关闭")}
      className={
        content.study
          ? "[--app-header-height:0px] max-sm:[&_[data-study-reader]]:-mx-1"
          : "sm:max-w-4xl"
      }
    >
      <div className="space-y-5">
        {content.study ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#dedbd5] pb-2 text-meta text-muted-foreground">
            <Iconify iconify="lucide:book-marked" />
            {context}
            <span className="ml-auto">
              {author} · {access}
            </span>
          </div>
        ) : (
          <div
            className="grid grid-cols-[24%_minmax(0,1fr)] items-center gap-3 rounded-lg bg-[#282233] p-3 text-[#fff8ec] sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-6 sm:p-6"
            style={{
              backgroundColor:
                cover.kind === "icon"
                  ? `color-mix(in srgb, ${cover.background} 24%, #201b2b)`
                  : undefined,
            }}
          >
            <Cover value={cover} size={128} fluid />
            <div className="min-w-0 space-y-2 wrap-anywhere">
              <h2 className="text-section-title font-bold sm:text-page-title">
                {title.trim() || t("Untitled list", "未命名课单")}
              </h2>
              <p className="text-meta text-[#f1e3d7] sm:text-control">
                {context}
              </p>
              {!!tags?.length && (
                <p className="text-meta text-[#ffdfa2]">
                  {tags.map((tag) => "#" + tag).join("  ")}
                </p>
              )}
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-control">
                <span className="inline-flex min-w-0 items-center gap-1">
                  <Iconify
                    iconify="lucide:user-round"
                    size={15}
                    className="shrink-0"
                  />
                  {author.trim() || t("Anonymous", "匿名")}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Iconify
                    iconify={
                      visibility === "private"
                        ? "lucide:lock-keyhole"
                        : "lucide:globe2"
                    }
                    size={15}
                  />
                  {access}
                </span>
              </div>
            </div>
          </div>
        )}
        {description.trim() && <RichText value={description.trim()} />}
        <SectionReader initial={selected} content={content} locale={locale} />
      </div>
    </WorkspaceDialog>
  );
}

export function DraftReview({
  selected,
  period,
  form,
  locale,
  byLink,
}: {
  selected: number;
  form: ListFields;
  locale: Locale;
  byLink: boolean;
  period?: string;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [preview, setPreview] = useState(false);
  const [checking, setChecking] = useState(false);
  const { study, groups, term } = form.content;
  const checks = draftChecks(
    study
      ? [...semesterSections(study, selected, locale, period), ...groups]
      : groups,
    term,
  );
  return (
    <div className={study ? "min-w-0" : "mt-3 border-y border-[#dedbd5]"}>
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 px-0! text-primary"
          aria-haspopup="dialog"
          onClick={() => setPreview(true)}
        >
          <Iconify iconify="lucide:eye" />
          {t("Preview", "预览")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          aria-expanded={checking}
          aria-controls="list-draft-checks"
          onClick={() => {
            setChecking(!checking);
            if (!checking)
              requestAnimationFrame(() =>
                document
                  .getElementById("list-draft-checks")
                  ?.scrollIntoView({ block: "nearest" }),
              );
          }}
          className="min-h-11 gap-1 px-0! text-muted-foreground"
        >
          {t("Suggestions", "整理建议")}{" "}
          <span className="tabular-nums">{checks.length}</span>
          <Iconify
            iconify="lucide:chevron-down"
            className={checking ? "rotate-180" : undefined}
          />
        </Button>
      </div>
      <div
        id="list-draft-checks"
        hidden={!checking}
        className="scroll-mb-6 pb-2"
      >
        <p className="pb-1 text-meta text-muted-foreground">
          {checks.length
            ? t(
                "Optional. Choose a row to edit it.",
                "这些建议不影响保存。点击可定位到对应项。",
              )
            : t("No suggestions right now.", "暂无整理建议。")}
        </p>
        <ul className="max-h-[min(40dvh,16rem)] divide-y divide-[#dedbd5] overflow-auto">
          {checking &&
            checks.map(({ target, issues, group, position, item, first }) => (
              <li key={target}>
                <button
                  type="button"
                  className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 py-2 text-left text-control hover:text-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                  onClick={() => {
                    const field = document.getElementById(target);
                    field?.focus({ preventScroll: true });
                    field?.scrollIntoView({ block: "center" });
                  }}
                >
                  <span className="min-w-0 wrap-anywhere">
                    <strong className="block font-medium">
                      {position[0]} ·{" "}
                      {group.title.trim() || t("Untitled group", "未命名分区")}
                      {item &&
                        " / " +
                          position[1] +
                          " · " +
                          item.subject +
                          " " +
                          item.catalogNumber}
                    </strong>
                    {item && (
                      <span className="block text-meta text-muted-foreground">
                        {itemContext(item, locale)}
                      </span>
                    )}
                    <span className="text-meta text-[#78460e]">
                      {issues
                        .map((issue) => {
                          if (issue === "empty")
                            return t("Empty group", "空分区");
                          if (issue === "repeat" && first)
                            return t(
                              "Repeated from group " +
                                first[0] +
                                ", item " +
                                first[1],
                              "已重复，与分区 " +
                                first[0] +
                                " 第 " +
                                first[1] +
                                " 项相同",
                            );
                          if (issue === "term")
                            return t("Different semester", "与课单学期不同");
                          return t("No recommendation yet", "尚未填写推荐理由");
                        })
                        .join(" · ")}
                    </span>
                  </span>
                  <Iconify
                    iconify="lucide:arrow-down"
                    size={16}
                    className="shrink-0"
                  />
                </button>
              </li>
            ))}
        </ul>
      </div>
      {preview && (
        <ReaderPreview
          selected={selected}
          form={form}
          locale={locale}
          byLink={byLink}
          close={() => setPreview(false)}
        />
      )}
    </div>
  );
}
