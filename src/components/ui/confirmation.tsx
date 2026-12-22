"use client";
import { AlertDialog } from "radix-ui";
import { useEffect, useState } from "react";
import { Button } from "./button";

type Request = {
  message: string;
  resolve: (answer: boolean) => void;
  source: Element | null;
};
let ask: ((request: Request) => void) | undefined;
export function requestConfirmation(message: string) {
  return new Promise<boolean>((resolve) => {
    if (!ask) return resolve(false);
    ask({ message, resolve, source: document.activeElement });
  });
}

// A single, keyboard-accessible confirmation surface. A second request never
// takes over a pending decision, even when Escape also reaches an outer layer.
export function ConfirmationHost() {
  const [pending, setPending] = useState<Request | null>(null);
  useEffect(() => {
    let active: Request | null = null;
    ask = (request) => {
      if (active) {
        request.resolve(false);
        return;
      }
      const resolve = request.resolve;
      active = {
        ...request,
        resolve(answer) {
          if (!active) return;
          active = null;
          setPending(null);
          resolve(
            answer &&
              (request.source === document.body ||
                !!request.source?.isConnected),
          );
        },
      };
      setPending(active);
    };
    return () => {
      ask = undefined;
      active?.resolve(false);
    };
  }, []);
  if (!pending) return null;
  const zh = document.documentElement.lang.startsWith("zh");
  return (
    <AlertDialog.Root
      open
      onOpenChange={(open) => {
        if (!open) pending.resolve(false);
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-[20000] bg-black/40" />
        <AlertDialog.Content
          data-telemetry-private
          className="fixed top-1/2 left-1/2 z-[20001] grid max-h-[85dvh] w-[min(25rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 gap-3 overflow-y-auto rounded-2xl border bg-card p-5 shadow-popover"
          onCloseAutoFocus={(e) => {
            if (
              pending.source instanceof HTMLElement &&
              pending.source.isConnected
            ) {
              e.preventDefault();
              pending.source.focus({ preventScroll: true });
            }
          }}
        >
          <AlertDialog.Title className="text-card-title font-semibold">
            {zh ? "确认操作" : "Confirm action"}
          </AlertDialog.Title>
          <AlertDialog.Description className="text-control leading-relaxed whitespace-pre-line text-muted-foreground">
            {pending.message}
          </AlertDialog.Description>
          <div className="mt-1 flex justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <Button type="button" variant="outline" data-confirm-cancel>
                {zh ? "取消" : "Cancel"}
              </Button>
            </AlertDialog.Cancel>
            <Button
              type="button"
              data-confirm-accept
              onClick={() => pending.resolve(true)}
            >
              {zh ? "确认" : "Confirm"}
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
