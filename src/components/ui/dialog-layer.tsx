"use client";

import { createContext, useContext } from "react";

// React context follows portals even when Radix renders a child dialog in body.
// The parent's content layer is the lower bound for a nested backdrop.
export const DialogContentLayer = createContext(0);

export function useDialogLayer(rootLayer: number) {
  const parentContent = useContext(DialogContentLayer);
  const overlay = Math.max(rootLayer, parentContent + 1);
  return { overlay, content: overlay + 1 };
}
