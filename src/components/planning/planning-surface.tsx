import type { ComponentProps, ReactElement } from "react";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";
import { AppShell } from "@/components/layout/app-shell";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";

/** Keep keyboard, pointer and touch feedback consistent across the board and portaled controls. */
export function PlanningSurface({ children }: { children: ReactElement }) {
  return (
    <Slot.Root
      className={cn(
        "motion-safe:[&_:where(button,summary,a[href],input,textarea,[role^=menuitem])]:transition-[color,background-color,border-color,box-shadow]",
        "[@media(hover:hover)]:[&_:where(button:enabled,summary,a[href],input:enabled,textarea:enabled,[role^=menuitem]:not([data-disabled])):hover:not(:active)]:inset-ring [@media(hover:hover)]:[&_:where(button:enabled,summary,a[href],input:enabled,textarea:enabled,[role^=menuitem]:not([data-disabled])):hover:not(:active)]:inset-ring-primary/45",
        "[&_:where(button:enabled,summary,a[href],input:enabled,textarea:enabled,[role^=menuitem]:not([data-disabled])):active]:inset-ring-2 [&_:where(button:enabled,summary,a[href],input:enabled,textarea:enabled,[role^=menuitem]:not([data-disabled])):active]:inset-ring-primary",
        "[&_:where(button,summary,a[href],input,textarea,[role^=menuitem]):focus-visible]:outline-2 [&_:where(button,summary,a[href],input,textarea,[role^=menuitem]):focus-visible]:-outline-offset-2 [&_:where(button,summary,a[href],input,textarea,[role^=menuitem]):focus-visible]:outline-primary",
        "[&_:where(button,input,textarea):disabled]:cursor-default [&_:where(button,input,textarea):disabled]:opacity-60",
      )}
    >
      {children}
    </Slot.Root>
  );
}

export function PlanningDialog(props: ComponentProps<typeof WorkspaceDialog>) {
  return (
    <PlanningSurface>
      <WorkspaceDialog {...props} />
    </PlanningSurface>
  );
}

export function PlanningShell(props: ComponentProps<typeof AppShell>) {
  return (
    <PlanningSurface>
      <AppShell {...props} />
    </PlanningSurface>
  );
}
