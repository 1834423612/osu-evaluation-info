"use client";
import { useEffect, useRef, useState } from "react";
import { EmptyResult } from "@/components/brand/empty-result";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { DataSourceBadge } from "@/components/ui/data-source-badge";
import { text, type Locale } from "@/lib/i18n";
import { syllabusClient } from "@/lib/syllabus/client";
import { officialSyllabusUrl, SyllabusError } from "@/lib/syllabus/normalize";
import { formatSyllabusTime } from "@/lib/syllabus/time";
import { savedSyllabiActions } from "@/hooks/use-saved-syllabi";
import { SyllabusUpdateNotice } from "./syllabus-update-notice";
import { SyllabusRevisionHistory } from "./revision-history";
import type {
  SyllabusDocument,
  SyllabusEntry,
  SyllabusResult,
} from "@/lib/syllabus/types";
import { SyllabusHighlights } from "./syllabus-highlights";
import { SyllabusDownload } from "./syllabus-download";
import { SyllabusTranslation } from "./syllabus-translation";
import { SyllabusViewer, type SyllabusViewerHandle } from "./syllabus-viewer";
export function SyllabusReader({
  entry,
  locale,
  listedSnapshotId,
}: {
  entry: SyllabusEntry;
  locale: Locale;
  listedSnapshotId?: string;
}) {
  const [result, setResult] = useState<SyllabusResult<SyllabusDocument> | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [translated, setTranslated] = useState<SyllabusDocument | null>(null);
  const viewer = useRef<SyllabusViewerHandle>(null);
  const { code, termId, entityId, classNumber } = entry;
  useEffect(() => {
    const controller = new AbortController();
    syllabusClient
      .document(code, controller.signal)
      .then((data) => {
        if (
          data.data.entry.termId !== termId ||
          data.data.entry.entityId !== entityId ||
          data.data.entry.classNumber !== classNumber
        )
          throw new SyllabusError("unavailable");
        if (!controller.signal.aborted) {
          savedSyllabiActions.observe(data);
          setResult(data);
          setError(null);
        }
      })
      .catch((reason) => {
        if (!controller.signal.aborted)
          setError(
            reason instanceof SyllabusError ? reason.kind : "unavailable",
          );
      });
    return () => controller.abort();
  }, [code, termId, entityId, classNumber, retry]);
  if (error)
    return (
      <div
        className="m-[12px_0] rounded-[8px] p-[12px_14px] text-meta leading-[1.7] text-secondary-foreground [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [&_p]:m-[0_0_10px]"
        role="status"
      >
        <EmptyResult layout="stack" size={56}>
          <p>
            {error === "restricted"
              ? text(
                  locale,
                  "The official service declined this document request. Check access on the official page.",
                  "官方拒绝了这份文档请求，请到官网检查访问权限。",
                )
              : error === "missing"
                ? text(
                    locale,
                    "This syllabus is not published or is no longer available.",
                    "这份大纲目前未发布，或已不再提供。",
                  )
                : text(
                    locale,
                    "The syllabus could not be loaded and no usable backup was found.",
                    "大纲暂时无法获取，且未找到可用备份。",
                  )}
          </p>
        </EmptyResult>
        <div className="flex flex-wrap items-center gap-3 [&_a]:inline-flex [&_a]:items-center [&_a]:gap-1 [&_a]:text-primary">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setError(null);
              setRetry((value) => value + 1);
            }}
          >
            {text(locale, "Retry", "重试")}
          </Button>
          <a
            href={officialSyllabusUrl(code)}
            target="_blank"
            rel="noopener noreferrer"
          >
            {text(locale, "Open official syllabus", "打开官方大纲")}
            <Iconify iconify="lucide:external-link" size={13} />
          </a>
        </div>
      </div>
    );
  if (!result)
    return (
      <p
        className="flex items-center gap-2 p-[20px_0] text-control text-muted-foreground"
        role="status"
      >
        <Iconify
          iconify="lucide:loader-circle"
          size={16}
          className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
        />
        {text(locale, "Loading syllabus…", "正在获取教学大纲…")}
      </p>
    );
  return (
    <div className="dw-document min-w-0">
      <div className="dw-document-meta">
        <DataSourceBadge
          source={result.source === "backup" ? "sync" : "official"}
        >
          {result.source === "backup"
            ? text(locale, "Archived backup", "历史备份")
            : text(locale, "OSU official", "OSU 官方")}
        </DataSourceBadge>
        {result.data.snapshotId !== listedSnapshotId && (
          <span>
            {text(locale, "Official update", "官方更新")}{" "}
            {formatSyllabusTime(result.data.modifiedAt, locale) ? (
              <time
                dateTime={result.data.modifiedAt!}
                title={result.data.modifiedAt!}
              >
                {formatSyllabusTime(result.data.modifiedAt, locale)}
              </time>
            ) : (
              text(locale, "Not provided", "未提供")
            )}
          </span>
        )}
        <span>
          {result.source === "backup"
            ? text(locale, "Archived", "备份于")
            : text(locale, "Checked", "核验于")}{" "}
          <time dateTime={result.fetchedAt}>
            {formatSyllabusTime(result.fetchedAt, locale)}
          </time>
        </span>
        <a
          href={officialSyllabusUrl(code)}
          target="_blank"
          rel="noopener noreferrer"
        >
          {text(locale, "View source", "官方原文")}
          <Iconify iconify="lucide:external-link" size={12} />
        </a>
      </div>
      <SyllabusUpdateNotice result={result} locale={locale} />
      {result.source === "backup" ? (
        <p className="m-[12px_0] rounded-[8px] p-[12px_14px] text-meta leading-[1.7] text-secondary-foreground [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [&_p]:m-[0_0_10px]">
          {text(
            locale,
            "Live data is unavailable. This archive may differ from the latest published version.",
            "实时数据暂不可用，历史备份可能与最新发布版本不同。",
          )}
        </p>
      ) : null}
      {result.data.entry.hasUploads ? (
        <p className="m-[12px_0] rounded-[8px] p-[12px_14px] text-meta leading-[1.7] text-secondary-foreground [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [&_p]:m-[0_0_10px]">
          {text(
            locale,
            "Additional uploaded files are available on the official page.",
            "这份大纲另有上传附件，可到官网查看。",
          )}
        </p>
      ) : null}
      {result.data.components.length ? (
        <>
          <div className="dw-native-highlights">
            <SyllabusHighlights
              document={result.data}
              locale={locale}
              onNavigate={(id) => viewer.current?.goToSection(id, true)}
            />
          </div>
          <div className="dw-document-translation">
            <SyllabusTranslation
              key={result.data.snapshotId}
              document={result.data}
              onDocument={setTranslated}
              locale={locale}
            />
          </div>
          <SyllabusViewer
            ref={viewer}
            document={translated ?? result.data}
            locale={locale}
            downloadAction={
              <SyllabusDownload
                key={code + (translated?.translation?.mode ?? "original")}
                document={translated ?? result.data}
                locale={locale}
              />
            }
          />
        </>
      ) : (
        <EmptyResult layout="stack" size={56}>
          {text(
            locale,
            "No readable sections were returned. Check the files on the official page.",
            "官方未返回可读分区，请到官网检查上传文件。",
          )}
        </EmptyResult>
      )}
      <SyllabusRevisionHistory key={code} code={code} locale={locale} />
    </div>
  );
}
