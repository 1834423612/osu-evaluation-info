"use client";
import { useDraftGuard } from "@/components/forms/draft-guard";
import { useEffect, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { text, type Locale } from "@/lib/i18n";
import {
  chooseSyllabusSaveTarget,
  writeSyllabusFile,
  type SyllabusSaveHandle,
} from "@/lib/syllabus/save";
import type { SyllabusDocument } from "@/lib/syllabus/types";
export function SyllabusDownload({
  document: syllabus,
  locale,
}: {
  document: SyllabusDocument;
  locale: Locale;
}) {
  const [busy, setBusy] = useState(false),
    [saved, setSaved] = useState(false),
    [error, setError] = useState(false);
  const [fallback, setFallback] = useState<{
    url: string;
    fileName: string;
  } | null>(null);
  const [blocked, setBlocked] = useState(false);
  useDraftGuard(busy);
  const url = useRef<string | null>(null),
    mounted = useRef(false),
    pending = useRef(false),
    toast = useRef<HTMLDivElement>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (url.current) URL.revokeObjectURL(url.current);
    };
  }, []);
  useEffect(() => {
    const node = toast.current;
    if (!blocked || !node || typeof node.showPopover !== "function") return;
    try {
      node.showPopover();
    } catch {
      return;
    }
    const timeout = setTimeout(() => node.hidePopover(), 8000);
    return () => {
      clearTimeout(timeout);
      node.hidePopover();
    };
  }, [blocked]);
  async function download(chooseLocation = false) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setSaved(false);
    setError(false);
    setBlocked(false);
    try {
      const fileName =
        `${syllabus.entry.termName}-${syllabus.entry.title}${syllabus.translation ? "-translated-" + syllabus.translation.mode : ""}.pdf`.replace(
          /[^a-z0-9. -]/gi,
          "_",
        );
      const target = chooseLocation
        ? await chooseSyllabusSaveTarget(
            fileName,
            window as Window & {
              showSaveFilePicker?: (
                options: object,
              ) => Promise<SyllabusSaveHandle>;
            },
          )
        : ({ kind: "download", pickerBlocked: false } as const);
      if (target.kind === "cancelled" || !mounted.current) return;
      const { createSyllabusPdf } = await import("@/lib/syllabus/pdf");
      const file = await createSyllabusPdf(syllabus);
      if (!mounted.current) return;
      if (url.current) URL.revokeObjectURL(url.current);
      url.current = null;
      setFallback(null);
      if (target.kind === "file") {
        try {
          await writeSyllabusFile(target.handle, file.blob);
          if (mounted.current) setSaved(true);
          return;
        } catch {
          if (!mounted.current) return;
          setError(true);
        }
      }
      const prepared = {
        url: URL.createObjectURL(file.blob),
        fileName: file.fileName,
      };
      url.current = prepared.url;
      setFallback(prepared);
      if (target.kind === "download") {
        const link = document.createElement("a");
        link.href = prepared.url;
        link.download = prepared.fileName;
        document.body.append(link);
        link.click();
        link.remove();
        setBlocked(target.pickerBlocked);
      }
    } catch {
      if (mounted.current) setError(true);
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <div className="flex min-w-0 flex-col items-end gap-[3px]">
      <div className="flex items-center gap-[3px]">
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => void download()}
          title={text(
            locale,
            "Create a US Letter PDF on this device",
            "在本机生成 Letter PDF",
          )}
        >
          {busy ? (
            <Iconify
              iconify="lucide:loader-circle"
              size={14}
              className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
            />
          ) : saved ? (
            <Iconify iconify="lucide:check" size={14} />
          ) : (
            <Iconify iconify="lucide:download" size={14} />
          )}
          {busy
            ? text(locale, "Preparing…", "正在准备…")
            : saved
              ? text(locale, "Saved", "已保存")
              : text(
                  locale,
                  syllabus.translation
                    ? syllabus.translation.mode === "bilingual"
                      ? "Download bilingual PDF"
                      : "Download translated PDF"
                    : "Download PDF",
                  syllabus.translation
                    ? syllabus.translation.mode === "bilingual"
                      ? "下载双语 PDF"
                      : "下载译文 PDF"
                    : "下载 PDF",
                )}
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={busy}
          aria-label={text(locale, "Save PDF as…", "PDF 另存为…")}
          title={text(locale, "Choose a save location", "选择保存位置")}
          onClick={() => void download(true)}
        >
          <Iconify iconify="lucide:save" size={14} />
        </Button>
      </div>
      {fallback ? (
        <a
          className="p-[0_3px] text-meta leading-[1.4] [color:var(--accent)] [text-underline-offset:3px]"
          href={fallback.url}
          download={fallback.fileName}
        >
          {text(locale, "Save PDF manually", "手动保存 PDF")}
        </a>
      ) : null}
      {error ? (
        <small
          className="max-w-45 text-right text-meta leading-[1.5] [color:var(--accent)]"
          role="alert"
        >
          {fallback
            ? text(
                locale,
                "Could not write the file. Use the link above.",
                "文件写入失败，请使用上方链接。",
              )
            : text(
                locale,
                "Export failed. Please retry.",
                "导出失败，请重试。",
              )}
        </small>
      ) : null}
      <div
        ref={toast}
        className="[inset:auto_20px_24px_auto] m-0 hidden max-w-[min(360px,_calc(100vw_-_32px))] rounded-[12px] bg-card p-[14px_16px] text-meta leading-[1.6] text-foreground [box-shadow:0_8px_32px_#0002] [border:1px_solid_var(--line)] [&_>_svg]:mt-0.5 [&_>_svg]:shrink-0 [&_>_svg]:[color:var(--accent)] [&_button]:grid [&_button]:h-6 [&_button]:w-6 [&_button]:shrink-0 [&_button]:cursor-pointer [&_button]:[place-items:center] [&_button]:rounded-[5px] [&_button]:bg-transparent [&_button]:p-0 [&_button]:text-muted-foreground [&_button]:[border:0] [&_button:focus-visible]:[outline:2px_solid_var(--accent)] [&_button:focus-visible]:outline-offset-[2px] [&:popover-open]:flex [&:popover-open]:items-start [&:popover-open]:gap-2.5"
        popover="manual"
        role="status"
      >
        <Iconify iconify="lucide:download" size={17} />
        <span>
          {text(
            locale,
            "The browser blocked the save picker. Use the download link if needed.",
            "浏览器拒绝打开保存窗口，可使用按钮下方的保存链接。",
          )}
        </span>
        <button
          type="button"
          aria-label={text(locale, "Dismiss download message", "关闭下载提示")}
          onClick={() => toast.current?.hidePopover()}
        >
          <Iconify iconify="lucide:x" size={15} />
        </button>
      </div>
    </div>
  );
}
