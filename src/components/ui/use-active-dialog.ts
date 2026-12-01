"use client";

import { useLayoutEffect, useState } from "react";

/** Portal interactive feedback into the top dialog's pointer and focus scope. */
export function useActiveDialog(active: boolean) {
  const [dialog, setDialog] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!active) return;
    function followDialog() {
      const open = document.querySelectorAll<HTMLElement>(
        '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], dialog[open]',
      );
      setDialog(
        Array.from(open)
          .filter((node) => !node.closest('[aria-hidden="true"], [inert]'))
          .at(-1) ?? null,
      );
    }
    followDialog();
    const observer = new MutationObserver(followDialog);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-state", "aria-hidden", "inert", "open"],
    });
    return () => observer.disconnect();
  }, [active]);
  return dialog?.isConnected ? dialog : null;
}
