"use client";
import { useEffect, useSyncExternalStore } from "react";
import { Dialog } from "radix-ui";
import { Download, LaptopMinimal, LoaderCircle } from "@/components/ui/icons";
import { browserModel } from "./browser-model-store";
import { useGuideExitGuard } from "./use-guide-exit-guard";
export function BrowserModelDownload() {
  useEffect(() => () => browserModel.cancel(), []);
  const download = useSyncExternalStore(
    browserModel.subscribe,
    browserModel.getDownload,
    browserModel.getServerDownload,
  );
  const canConfirm = useGuideExitGuard(
    `${download?.sourceLanguage}:${download?.targetLanguage}:${download?.stage}`,
  );
  useEffect(() => {
    const container = download?.container;
    if (!container) return;
    const observer = new MutationObserver(() => {
      if (!container.isConnected) browserModel.cancel();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [download?.container]);
  const zh = download?.locale === "zh";
  const busy = download?.stage === "downloading";
  const error = download?.stage === "error";
  const fraction = download?.progress.fraction;
  const percent = fraction == null ? null : Math.round(fraction * 100);
  const bytes = download?.progress.totalBytes;
  const megabytes = bytes
    ? `${(bytes / 1024 / 1024).toLocaleString(zh ? "zh-CN" : "en", { maximumFractionDigits: 1 })} MB`
    : null;
  return (
    <Dialog.Root
      open={download !== null}
      onOpenChange={(open) => {
        if (!open) browserModel.cancel();
      }}
    >
      <Dialog.Portal container={download?.container}>
        <Dialog.Overlay
          className="fixed [inset:0] z-[160] [animation:ui-components-translation-browser-model-download-fade-in_160ms_ease-out] [background:rgb(25_18_29_/_22%)] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]"
          data-translation-popover
        />
        <Dialog.Content
          className="fixed top-[50%] left-[50%] z-[161] max-h-[calc(100dvh_-_32px)] w-[min(360px,_calc(100vw_-_32px))] [transform:translate(-50%,_-50%)] [animation:ui-components-translation-browser-model-download-fade-in_180ms_ease-out] overflow-y-auto rounded-[16px] bg-card p-5.5 text-foreground [box-shadow:0_16px_60px_rgb(25_18_29_/_18%)] [border:1px_solid_var(--line)] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]"
          data-translation-download
          data-translation-popover
          onClick={(event) => event.stopPropagation()}
        >
          <span className="inline-flex h-10.5 w-10.5 items-center justify-center rounded-[12px] [color:#6650a5] [background:#f5f2fb]">
            <LaptopMinimal size={22} aria-hidden="true" />
          </span>
          <Dialog.Title className="m-[14px_0_8px] text-card-title leading-[1.4] font-semibold">
            {zh ? "下载本机翻译模型？" : "Download the on-device model?"}
          </Dialog.Title>
          <Dialog.Description className="m-0 text-control leading-[1.7] text-secondary-foreground">
            {zh
              ? "首次使用需下载 Google 翻译模型，之后可在本机翻译。"
              : "Download Google's translation model once to translate on this device."}
          </Dialog.Description>
          <p className="filter-match-count m-[8px_0_0] text-meta leading-[1.6] text-muted-foreground">
            {megabytes
              ? zh
                ? `下载大小：${megabytes}`
                : `Download size: ${megabytes}`
              : zh
                ? "大小由 Chrome 决定，暂无法提前获取。"
                : "Chrome determines the size; it isn't available in advance."}
          </p>
          {busy ? (
            <div
              className="mt-4.5 [&_>_p]:m-[10px_0_0] [&_>_p]:flex [&_>_p]:items-center [&_>_p]:gap-1.5 [&_>_p]:text-meta [&_>_p]:text-muted-foreground [&_>_span]:block [&_>_span]:h-1 [&_>_span]:overflow-hidden [&_>_span]:rounded-[4px] [&_>_span]:bg-secondary [&_>_span_>_span]:block [&_>_span_>_span]:h-full [&_>_span_>_span]:[background:#6650a5] [&_>_span_>_span]:[transition:width_180ms_ease] [@media_(prefers-reduced-motion:_reduce)]:[&_>_span_>_span]:[transition:none]"
              role="progressbar"
              aria-label={zh ? "模型下载进度" : "Model download progress"}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent ?? undefined}
            >
              <span>
                <span style={{ width: `${percent ?? 0}%` }} />
              </span>
              <p role="status">
                <LoaderCircle
                  size={13}
                  className="[animation:ui-components-translation-browser-model-download-spin_900ms_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]"
                  aria-hidden="true"
                />
                {zh ? "正在准备 Google 模型" : "Preparing Google's model"}
                {percent == null ? "…" : ` · ${percent}%`}
              </p>
            </div>
          ) : null}
          {error ? (
            <p
              role="alert"
              className="m-[14px_0_0] text-meta leading-[1.6] [color:#9b3c42]"
            >
              {zh
                ? "下载未完成，请重试或选择其他模型。"
                : "Download failed. Retry or choose another model."}
            </p>
          ) : null}
          <div className="mt-5 flex justify-end gap-2 [&_.ui-components-translation-browser-model-download-confirm]:border-primary [&_.ui-components-translation-browser-model-download-confirm]:bg-primary [&_.ui-components-translation-browser-model-download-confirm]:text-white">
            <Dialog.Close asChild>
              <button
                type="button"
                className="inline-flex min-h-9.5 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] bg-card p-[8px_12px] text-meta text-secondary-foreground [border:1px_solid_var(--line)] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[3px] [&:hover]:bg-secondary"
              >
                {zh
                  ? busy
                    ? "取消"
                    : "暂不下载"
                  : busy
                    ? "Cancel"
                    : "Not now"}
              </button>
            </Dialog.Close>
            {!busy ? (
              <button
                type="button"
                className="ui-components-translation-browser-model-download-confirm inline-flex min-h-9.5 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] bg-card p-[8px_12px] text-meta text-secondary-foreground [border:1px_solid_var(--line)] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[3px] [&:hover]:bg-accent-foreground"
                onClick={(event) => {
                  if (canConfirm(event)) browserModel.confirm();
                }}
              >
                <Download size={14} aria-hidden="true" />
                {zh
                  ? error
                    ? "重试下载"
                    : "下载并启用"
                  : error
                    ? "Retry download"
                    : "Download and enable"}
              </button>
            ) : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
