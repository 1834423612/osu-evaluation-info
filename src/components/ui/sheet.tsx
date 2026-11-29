"use client";
import * as React from "react";
import { Iconify } from "@/components/ui/icons";
import { Dialog as SheetPrimitive } from "radix-ui";
import { DrawerDismissHandle } from "./drawer-dismiss-handle";
import { usePreferences } from "@/hooks/use-preferences";
import { text } from "@/lib/i18n";
import { cn } from "@/lib/utils";
const SheetDismiss = React.createContext<() => void>(() => {});
function Sheet({
  open,
  defaultOpen,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Root>) {
  const [internal, setInternal] = React.useState(defaultOpen ?? false);
  const change = (value: boolean) => {
    setInternal(value);
    onOpenChange?.(value);
  };
  return (
    <SheetDismiss.Provider value={() => change(false)}>
      <SheetPrimitive.Root
        data-slot="sheet"
        open={open ?? internal}
        onOpenChange={change}
        {...props}
      />
    </SheetDismiss.Provider>
  );
}
function SheetTrigger({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}
function SheetClose({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}
function SheetPortal({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Portal>) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />;
}
function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      className={cn(
        "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/50",
        className,
      )}
      {...props}
    />
  );
}
function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: "top" | "right" | "bottom" | "left";
  showCloseButton?: boolean;
}) {
  const dismiss = React.useContext(SheetDismiss);
  const { locale } = usePreferences();
  return (
    <SheetPortal>
      <SheetOverlay />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        data-side={side}
        className={cn(
          "[@media_(max-width:_600px)]:[&[data-slot='sheet-content']]:[inset:auto_0_0] [@media_(max-width:_600px)]:[&[data-slot='sheet-content']]:h-auto [@media_(max-width:_600px)]:[&[data-slot='sheet-content']]:max-h-[94dvh] [@media_(max-width:_600px)]:[&[data-slot='sheet-content']]:w-full [@media_(max-width:_600px)]:[&[data-slot='sheet-content']]:max-w-none [@media_(max-width:_600px)]:[&[data-slot='sheet-content']]:gap-0 [@media_(max-width:_600px)]:[&[data-slot='sheet-content']]:rounded-[20px_20px_0_0] [@media_(max-width:_600px)]:[&[data-slot='sheet-content']]:pt-0 [@media_(max-width:_600px)]:[&[data-slot='sheet-content'][data-state='closed']]:[animation:ui-components-ui-sheet-mobile-sheet-down_180ms_ease-in] [@media_(max-width:_600px)]:[&[data-slot='sheet-content'][data-state='open']]:[animation:ui-components-ui-sheet-mobile-sheet-up_280ms_cubic-bezier(0.16,_1,_0.3,_1)] [@media_(prefers-reduced-motion:_reduce)]:[&[data-slot='sheet-content'][data-state]]:[animation:none]",
          "data-[state=closed]:animate-out data-[state=open]:animate-in fixed z-50 flex flex-col gap-4 bg-background shadow-lg transition ease-in-out data-[state=closed]:duration-300 data-[state=open]:duration-500",
          side === "right" &&
            "data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right inset-y-0 right-0 h-full w-3/4 max-w-sm border-l",
          side === "left" &&
            "data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left inset-y-0 left-0 h-full w-3/4 max-w-sm border-r",
          side === "top" &&
            "data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top inset-x-0 top-0 h-auto border-b",
          side === "bottom" &&
            "data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom inset-x-0 bottom-0 h-auto border-t",
          className,
        )}
        {...props}
      >
        <div className="hidden [@media_(max-width:_600px)]:block [@media_(max-width:_600px)]:shrink-0 [@media_(max-width:_600px)]:pt-0.5 [@media_(max-width:_600px)]:[&_button]:grid [@media_(max-width:_600px)]:[&_button]:h-7 [@media_(max-width:_600px)]:[&_button]:w-full [@media_(max-width:_600px)]:[&_button]:[touch-action:none] [@media_(max-width:_600px)]:[&_button]:[place-items:center] [@media_(max-width:_600px)]:[&_button]:bg-transparent [@media_(max-width:_600px)]:[&_button]:[border:0] [@media_(max-width:_600px)]:[&_span]:h-1 [@media_(max-width:_600px)]:[&_span]:w-9.5 [@media_(max-width:_600px)]:[&_span]:rounded-[4px] [@media_(max-width:_600px)]:[&_span]:bg-border">
          <DrawerDismissHandle
            label={text(locale, "Drag to close", "拖动关闭")}
            onDismiss={dismiss}
          />
        </div>
        {children}
        {showCloseButton && (
          <SheetPrimitive.Close className="absolute top-4 right-4 rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 disabled:pointer-events-none data-[state=open]:bg-secondary">
            <Iconify iconify="lucide:x-icon" className="size-4" />
            <span className="sr-only">Close</span>
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Content>
    </SheetPortal>
  );
}
function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-1.5 p-4", className)}
      {...props}
    />
  );
}
function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  );
}
function SheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn("font-semibold text-foreground", className)}
      {...props}
    />
  );
}
function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}
export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
};
