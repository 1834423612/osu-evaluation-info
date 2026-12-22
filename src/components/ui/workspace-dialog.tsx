"use client";
import { requestConfirmation } from "@/components/ui/confirmation";
import { cn } from "@/lib/utils";
import { Dialog } from "radix-ui";
import { Drawer } from "vaul";
import { Iconify } from "@/components/ui/icons";
import {
  useSyncExternalStore,
  useCallback,
  useRef,
  useState,
  useEffect,
  type ReactNode,
} from "react";
import { useDraftGuard, formFingerprint } from "@/components/forms/draft-guard";
import { DialogContentLayer, useDialogLayer } from "./dialog-layer";
import { Button } from "./button";
import { DrawerDismissHandle } from "./drawer-dismiss-handle";
const subscribe = (change: () => void) => {
  const media = window.matchMedia("(max-width: 600px)");
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
};
const snapshot = () => window.matchMedia("(max-width: 600px)").matches;
export function WorkspaceDialog({
  open,
  onOpenChange,
  title,
  description,
  closeLabel,
  children,
  className,
  wide = false,
  dirty = false,
  guard = true,
  closeOnly = false,
  detectFormChanges = true,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  closeLabel: string;
  children: ReactNode;
  className?: string;
  wide?: boolean;
  dirty?: boolean;
  guard?: boolean;
  closeOnly?: boolean;
  detectFormChanges?: boolean;
}) {
  const layer = useDialogLayer(8500);
  const mobile = useSyncExternalStore(subscribe, snapshot, () => false);
  const body = useRef<HTMLDivElement>(null);
  // These controlled dialogs open from buttons outside Radix's Trigger tree.
  const opener = useRef<HTMLElement | null>(null);
  const rememberOpener = () => {
    opener.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
  };
  const restoreOpener = (event: Event) => {
    if (opener.current?.isConnected && opener.current !== document.body) {
      event.preventDefault();
      opener.current.focus({ preventScroll: true });
    }
    opener.current = null;
  };
  const baseline = useRef<string | null>(null);
  const observer = useRef<MutationObserver | null>(null);
  const [edited, setEdited] = useState(false);
  const [previousOpen, setPreviousOpen] = useState(open);
  if (previousOpen !== open) {
    setPreviousOpen(open);
    if (!open) setEdited(false);
  }
  useDraftGuard(guard && open && (dirty || (detectFormChanges && edited)));
  useEffect(() => {
    if (!open) baseline.current = null;
    else if (body.current && baseline.current === null)
      baseline.current = formFingerprint(body.current);
  }, [open]);
  const bindBody = useCallback(
    (node: HTMLDivElement | null) => {
      body.current = node;
      observer.current?.disconnect();
      if (!node || !detectFormChanges) return;
      if (baseline.current === null) baseline.current = formFingerprint(node);
      observer.current = new MutationObserver(() =>
        setEdited(formFingerprint(node) !== baseline.current),
      );
      observer.current.observe(node, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["checked", "aria-checked", "value"],
      });
    },
    [detectFormChanges],
  );
  const change = async (next: boolean) => {
    if (
      !next &&
      guard &&
      (dirty || (detectFormChanges && edited)) &&
      !(await requestConfirmation(
        closeLabel === "关闭"
          ? "有尚未保存的修改，确定放弃？"
          : "Discard your unsaved changes?",
      ))
    )
      return;
    if (!next) setEdited(false);
    onOpenChange(next);
  };
  // The caller owns this content slot; normalize only its trailing layout.
  const content = (
    <div
      ref={bindBody}
      className="min-h-0 overflow-y-auto [overscroll-behavior:contain] p-[22px_28px_28px] max-[600px]:p-[20px_20px_calc(24px_+_env(safe-area-inset-bottom))] [&_>_:last-child]:mb-0 [&_>_button:last-child]:mt-2.5 [&_>_button:last-child]:min-h-11 [&_>_button:last-child]:w-full"
      onInputCapture={() => {
        if (detectFormChanges && body.current)
          setEdited(formFingerprint(body.current) !== baseline.current);
      }}
    >
      <DialogContentLayer.Provider value={layer.content}>
        {children}
      </DialogContentLayer.Provider>
    </div>
  );
  if (mobile && !closeOnly)
    return (
      <Drawer.Root
        open={open}
        onOpenChange={change}
        shouldScaleBackground={false}
        repositionInputs={false}
        dismissible={!closeOnly}
        handleOnly
        autoFocus
      >
        <Drawer.Portal>
          <Drawer.Overlay
            style={{ zIndex: layer.overlay }}
            className="fixed [inset:0] [background:rgb(20_16_21_/_35%)] [&[data-state='open']]:[animation:ui-components-ui-workspace-workspace-fade_180ms_ease-out] [@media_(prefers-reduced-motion:_reduce)]:[&[data-state]]:[animation:none]"
          />
          <Drawer.Content
            style={{ zIndex: layer.content }}
            className={cn(
              "rr-block fixed top-[50%] left-[50%] flex max-h-[calc(100dvh_-_40px)] w-[min(560px,_calc(100vw_-_32px))] [transform:translate(-50%,_-50%)] flex-col overflow-clip [overscroll-behavior:contain] rounded-[22px] bg-card p-0 [box-shadow:0_20px_80px_rgb(20_16_21_/_16%)] [border:1px_solid_var(--line)] max-[600px]:top-auto max-[600px]:right-0 max-[600px]:bottom-0 max-[600px]:left-0 max-[600px]:max-h-[calc(92dvh_-_env(safe-area-inset-top))] max-[600px]:w-full max-[600px]:[transform:none] max-[600px]:rounded-[16px_16px_0_0] max-[600px]:p-0 [&[data-state='closed']]:[animation:ui-components-ui-workspace-workspace-exit_150ms_ease-in] [&[data-state='open']]:[animation:ui-components-ui-workspace-workspace-enter_240ms_cubic-bezier(0.16,_1,_0.3,_1)] max-[600px]:[&[data-state]]:[animation:none] [&[data-wide]]:w-[min(1180px,_calc(100vw_-_48px))] max-[600px]:[&[data-wide]]:w-full [@media_(prefers-reduced-motion:_reduce)]:[&[data-state]]:[animation:none]",
              className,
            )}
            data-analytics-area="workspace_dialog"
            data-dialog-feedback="inline"
            onOpenAutoFocus={rememberOpener}
            onCloseAutoFocus={restoreOpener}
            onInteractOutside={(event) => {
              if (closeOnly) event.preventDefault();
            }}
            onEscapeKeyDown={(event) => {
              if (closeOnly) event.preventDefault();
            }}
            data-slot="drawer-content"
            data-telemetry-private
          >
            {!closeOnly && (
              <DrawerDismissHandle
                className="grid h-9 w-full shrink-0 touch-none place-items-center border-0 bg-transparent"
                gripClassName="block h-1 w-9.5 rounded bg-border"
                label={closeLabel === "关闭" ? "拖动关闭" : "Drag to close"}
                onDismiss={() => change(false)}
              />
            )}
            <div className="relative min-w-0 shrink-0 p-[26px_28px_20px] [border-bottom:1px_solid_var(--line)] max-[600px]:p-[6px_20px_18px]">
              <Drawer.Title className="m-[0_36px_0_0] text-section-title font-semibold wrap-anywhere">
                {title}
              </Drawer.Title>
              <Drawer.Description className="mt-2 mr-7.5 text-control leading-[1.65] wrap-anywhere text-muted-foreground">
                {description}
              </Drawer.Description>
              <Button
                className="absolute top-3 right-3"
                size="icon"
                variant="ghost"
                aria-label={closeLabel}
                onClick={() => change(false)}
              >
                <Iconify iconify="lucide:x" size={17} />
              </Button>
            </div>
            {content}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );
  return (
    <Dialog.Root open={open} onOpenChange={change}>
      <Dialog.Portal>
        <Dialog.Overlay
          style={{ zIndex: layer.overlay }}
          className="fixed [inset:0] [background:rgb(20_16_21_/_35%)] [&[data-state='open']]:[animation:ui-components-ui-workspace-workspace-fade_180ms_ease-out] [@media_(prefers-reduced-motion:_reduce)]:[&[data-state]]:[animation:none]"
        />
        <Dialog.Content
          style={{ zIndex: layer.content }}
          className={cn(
            "rr-block fixed top-[50%] left-[50%] flex max-h-[calc(100dvh_-_40px)] w-[min(560px,_calc(100vw_-_32px))] [transform:translate(-50%,_-50%)] flex-col overflow-clip [overscroll-behavior:contain] rounded-[22px] bg-card p-0 [box-shadow:0_20px_80px_rgb(20_16_21_/_16%)] [border:1px_solid_var(--line)] max-[600px]:top-auto max-[600px]:right-0 max-[600px]:bottom-0 max-[600px]:left-0 max-[600px]:max-h-[calc(92dvh_-_env(safe-area-inset-top))] max-[600px]:w-full max-[600px]:[transform:none] max-[600px]:rounded-[16px_16px_0_0] max-[600px]:p-0 [&[data-state='closed']]:[animation:ui-components-ui-workspace-workspace-exit_150ms_ease-in] [&[data-state='open']]:[animation:ui-components-ui-workspace-workspace-enter_240ms_cubic-bezier(0.16,_1,_0.3,_1)] max-[600px]:[&[data-state]]:[animation:none] [&[data-wide]]:w-[min(1180px,_calc(100vw_-_48px))] max-[600px]:[&[data-wide]]:w-full [@media_(prefers-reduced-motion:_reduce)]:[&[data-state]]:[animation:none]",
            className,
          )}
          data-analytics-area="workspace_dialog"
          data-dialog-feedback="inline"
          onOpenAutoFocus={rememberOpener}
          onCloseAutoFocus={restoreOpener}
          onInteractOutside={(event) => {
            if (closeOnly) event.preventDefault();
          }}
          onEscapeKeyDown={(event) => {
            if (closeOnly) event.preventDefault();
          }}
          data-wide={wide || undefined}
          data-slot="sheet-content"
          data-telemetry-private
        >
          {mobile && (
            <DrawerDismissHandle
              className="grid h-9 w-full shrink-0 touch-none place-items-center border-0 bg-transparent"
              gripClassName="block h-1 w-9.5 rounded bg-border"
              label={
                closeLabel === "关闭" ? "向下拖动关闭" : "Drag down to close"
              }
              onDismiss={() => change(false)}
            />
          )}
          <div className="relative min-w-0 shrink-0 p-[26px_28px_20px] [border-bottom:1px_solid_var(--line)] max-[600px]:p-[6px_20px_18px]">
            <Dialog.Title className="m-[0_36px_0_0] text-section-title font-semibold wrap-anywhere">
              {title}
            </Dialog.Title>
            <Dialog.Description className="mt-2 mr-7.5 text-control leading-[1.65] wrap-anywhere text-muted-foreground">
              {description}
            </Dialog.Description>
            <Dialog.Close asChild>
              <Button
                className="absolute top-3 right-3"
                size="icon"
                variant="ghost"
                aria-label={closeLabel}
              >
                <Iconify iconify="lucide:x" size={17} />
              </Button>
            </Dialog.Close>
          </div>
          {content}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
