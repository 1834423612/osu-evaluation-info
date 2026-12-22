"use client";

import type { ReactElement, ReactNode } from "react";
import { useDialogLayer } from "@/components/ui/dialog-layer";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

/** Keep course evidence out of the reading order until its own row is opened. */
export function PlanningEvidence({
  title,
  description,
  children,
  trigger,
  summary,
}: {
  title: string;
  description: string;
  children: ReactNode;
  trigger?: ReactElement;
  summary?: ReactNode;
}) {
  const layer = useDialogLayer(8500);
  return (
    <Sheet>
      <SheetTrigger asChild>
        {trigger ?? (
          <Button
            type="button"
            variant="ghost"
            className="h-auto min-h-11 w-full min-w-0 justify-start gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left whitespace-normal text-slate-800 hover:bg-slate-50 max-sm:h-auto"
          >
            <Iconify
              iconify="lucide:file-search"
              className="text-slate-500"
              size={17}
            />
            <span className="min-w-0 flex-1 wrap-anywhere">{title}</span>
            {summary && (
              <span className="max-w-[46%] text-right text-meta font-normal wrap-anywhere text-slate-600 tabular-nums">
                {summary}
              </span>
            )}
            <Iconify
              iconify="lucide:chevron-right"
              size={15}
              className="text-slate-500"
            />
          </Button>
        )}
      </SheetTrigger>
      <SheetContent
        className="rr-block w-full max-w-lg gap-0 bg-white"
        data-telemetry-private
        overlayZIndex={layer.overlay}
        style={{ zIndex: layer.content }}
      >
        <SheetHeader className="shrink-0 border-b border-slate-200">
          <SheetTitle className="text-section-title wrap-anywhere">
            {title}
          </SheetTitle>
          <SheetDescription className="line-clamp-2 text-control wrap-anywhere">
            {description}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-control leading-relaxed wrap-anywhere">
          {children}
        </div>
      </SheetContent>
    </Sheet>
  );
}
