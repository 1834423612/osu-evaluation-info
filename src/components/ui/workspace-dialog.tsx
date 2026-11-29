"use client";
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
  wide?: boolean;
  dirty?: boolean;
  guard?: boolean;
  closeOnly?: boolean;
  detectFormChanges?: boolean;
}) {
  const mobile = useSyncExternalStore(subscribe, snapshot, () => false);
  const body = useRef<HTMLDivElement>(null);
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
  const bindBody = useCallback((node: HTMLDivElement | null) => {
    body.current = node;
    observer.current?.disconnect();
    if (!node) return;
    if (baseline.current === null) baseline.current = formFingerprint(node);
    observer.current = new MutationObserver(() =>
      setEdited(formFingerprint(node) !== baseline.current),
    );
    observer.current.observe(node, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["checked", "value"],
    });
  }, []);
  const change = (next: boolean) => {
    if (
      !next &&
      guard &&
      (dirty || (detectFormChanges && edited)) &&
      !window.confirm(
        closeLabel === "关闭"
          ? "有尚未保存的修改，确定放弃？"
          : "Discard your unsaved changes?",
      )
    )
      return;
    if (!next) setEdited(false);
    onOpenChange(next);
  };
  const content = (
    <div
      ref={bindBody}
      className="min-h-0 overflow-y-auto [overscroll-behavior:contain] p-[22px_28px_28px] [&_>_:last-child]:mb-0 [&_>_button:last-child]:mt-2.5 [&_>_button:last-child]:min-h-11 [&_>_button:last-child]:w-full [@media_(max-width:_600px)]:p-[20px_20px_calc(24px_+_env(safe-area-inset-bottom))]"
      onInputCapture={() => {
        if (body.current)
          setEdited(formFingerprint(body.current) !== baseline.current);
      }}
    >
      {children}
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
          <Drawer.Overlay className="fixed [inset:0] z-[8500] [background:rgb(20_16_21_/_35%)] [&[data-state='open']]:[animation:ui-components-ui-workspace-workspace-fade_180ms_ease-out] [@media_(prefers-reduced-motion:_reduce)]:[&[data-state]]:[animation:none]" />
          <Drawer.Content
            className="rr-block fixed top-[50%] left-[50%] z-[8501] flex max-h-[calc(100dvh_-_40px)] w-[min(560px,_calc(100vw_-_32px))] [transform:translate(-50%,_-50%)] flex-col overflow-clip [overscroll-behavior:contain] rounded-[22px] bg-card p-0 [box-shadow:0_20px_80px_rgb(20_16_21_/_16%)] [border:1px_solid_var(--line)] [&_[data-slot='drawer-grip']]:block [&_[data-slot='drawer-grip']]:h-1 [&_[data-slot='drawer-grip']]:w-9.5 [&_[data-slot='drawer-grip']]:rounded-[4px] [&_[data-slot='drawer-grip']]:bg-border [&_[data-slot='drawer-handle']]:grid [&_[data-slot='drawer-handle']]:h-9 [&_[data-slot='drawer-handle']]:w-full [&_[data-slot='drawer-handle']]:shrink-0 [&_[data-slot='drawer-handle']]:[touch-action:none] [&_[data-slot='drawer-handle']]:[place-items:center] [&_[data-slot='drawer-handle']]:bg-transparent [&_[data-slot='drawer-handle']]:[border:0] [&[data-state='closed']]:[animation:ui-components-ui-workspace-workspace-exit_150ms_ease-in] [&[data-state='open']]:[animation:ui-components-ui-workspace-workspace-enter_240ms_cubic-bezier(0.16,_1,_0.3,_1)] [&[data-wide]]:w-[min(1180px,_calc(100vw_-_48px))] [@media_(max-width:_600px)]:top-auto [@media_(max-width:_600px)]:right-0 [@media_(max-width:_600px)]:bottom-0 [@media_(max-width:_600px)]:left-0 [@media_(max-width:_600px)]:max-h-[calc(92dvh_-_env(safe-area-inset-top))] [@media_(max-width:_600px)]:w-full [@media_(max-width:_600px)]:[transform:none] [@media_(max-width:_600px)]:rounded-[16px_16px_0_0] [@media_(max-width:_600px)]:p-0 [@media_(max-width:_600px)]:[&[data-state]]:[animation:none] [@media_(max-width:_600px)]:[&[data-wide]]:w-full [@media_(prefers-reduced-motion:_reduce)]:[&[data-state]]:[animation:none]"
            data-analytics-area="workspace_dialog"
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
                label={closeLabel}
                onDismiss={() => change(false)}
              />
            )}
            <div className="relative min-w-0 shrink-0 p-[26px_28px_20px] [border-bottom:1px_solid_var(--line)] [&_p]:m-[8px_30px_0_0] [&_p]:wrap-anywhere [@media_(max-width:_600px)]:p-[6px_20px_18px]">
              <Drawer.Title className="m-[0_36px_0_0] text-section-title font-semibold wrap-anywhere">
                {title}
              </Drawer.Title>
              <Drawer.Description className="text-control leading-[1.65] text-muted-foreground">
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
        <Dialog.Overlay className="fixed [inset:0] z-[8500] [background:rgb(20_16_21_/_35%)] [&[data-state='open']]:[animation:ui-components-ui-workspace-workspace-fade_180ms_ease-out] [@media_(prefers-reduced-motion:_reduce)]:[&[data-state]]:[animation:none]" />
        <Dialog.Content
          className="rr-block fixed top-[50%] left-[50%] z-[8501] flex max-h-[calc(100dvh_-_40px)] w-[min(560px,_calc(100vw_-_32px))] [transform:translate(-50%,_-50%)] flex-col overflow-clip [overscroll-behavior:contain] rounded-[22px] bg-card p-0 [box-shadow:0_20px_80px_rgb(20_16_21_/_16%)] [border:1px_solid_var(--line)] [&_[data-slot='drawer-grip']]:block [&_[data-slot='drawer-grip']]:h-1 [&_[data-slot='drawer-grip']]:w-9.5 [&_[data-slot='drawer-grip']]:rounded-[4px] [&_[data-slot='drawer-grip']]:bg-border [&_[data-slot='drawer-handle']]:grid [&_[data-slot='drawer-handle']]:h-9 [&_[data-slot='drawer-handle']]:w-full [&_[data-slot='drawer-handle']]:shrink-0 [&_[data-slot='drawer-handle']]:[touch-action:none] [&_[data-slot='drawer-handle']]:[place-items:center] [&_[data-slot='drawer-handle']]:bg-transparent [&_[data-slot='drawer-handle']]:[border:0] [&[data-state='closed']]:[animation:ui-components-ui-workspace-workspace-exit_150ms_ease-in] [&[data-state='open']]:[animation:ui-components-ui-workspace-workspace-enter_240ms_cubic-bezier(0.16,_1,_0.3,_1)] [&[data-wide]]:w-[min(1180px,_calc(100vw_-_48px))] [@media_(max-width:_600px)]:top-auto [@media_(max-width:_600px)]:right-0 [@media_(max-width:_600px)]:bottom-0 [@media_(max-width:_600px)]:left-0 [@media_(max-width:_600px)]:max-h-[calc(92dvh_-_env(safe-area-inset-top))] [@media_(max-width:_600px)]:w-full [@media_(max-width:_600px)]:[transform:none] [@media_(max-width:_600px)]:rounded-[16px_16px_0_0] [@media_(max-width:_600px)]:p-0 [@media_(max-width:_600px)]:[&[data-state]]:[animation:none] [@media_(max-width:_600px)]:[&[data-wide]]:w-full [@media_(prefers-reduced-motion:_reduce)]:[&[data-state]]:[animation:none]"
          data-analytics-area="workspace_dialog"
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
              label={
                closeLabel === "关闭" ? "向下拖动关闭" : "Drag down to close"
              }
              onDismiss={() => change(false)}
            />
          )}
          <div className="relative min-w-0 shrink-0 p-[26px_28px_20px] [border-bottom:1px_solid_var(--line)] [&_p]:m-[8px_30px_0_0] [&_p]:wrap-anywhere [@media_(max-width:_600px)]:p-[6px_20px_18px]">
            <Dialog.Title className="m-[0_36px_0_0] text-section-title font-semibold wrap-anywhere">
              {title}
            </Dialog.Title>
            <Dialog.Description className="text-control leading-[1.65] text-muted-foreground">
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
