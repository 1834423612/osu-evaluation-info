"use client";
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Tabs as TabsPrimitive } from "radix-ui";
import { CategoryStrip } from "./category-strip";
import { cn } from "@/lib/utils";
import { adjacentTabValue, tabSwipeDirection } from "@/lib/gestures/tab-swipe";
function Tabs({
  className,
  orientation = "horizontal",
  swipeable = false,
  onSwipeChange,
  value,
  defaultValue,
  onValueChange,
  onTouchStart,
  onTouchEnd,
  onTouchCancel,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root> & {
  swipeable?: boolean;
  onSwipeChange?: (value: string) => void;
}) {
  const start = React.useRef<{
    x: number;
    y: number;
  } | null>(null);
  const [internalValue, setInternalValue] = React.useState(defaultValue);
  const change = (next: string) => {
    setInternalValue(next);
    onValueChange?.(next);
  };
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      orientation={orientation}
      data-swipeable-tabs={swipeable || undefined}
      value={value ?? (swipeable ? internalValue : undefined)}
      defaultValue={defaultValue}
      onValueChange={change}
      className={cn(
        "group/tabs flex gap-2 data-[orientation=horizontal]:flex-col",
        className,
      )}
      {...props}
      onTouchStart={(event) => {
        onTouchStart?.(event);
        start.current = null;
        const target = event.target as Element;
        if (
          !swipeable ||
          orientation !== "horizontal" ||
          event.defaultPrevented ||
          event.touches.length !== 1 ||
          target.closest('[data-swipeable-tabs="true"]') !== event.currentTarget
        )
          return;
        if (
          target.closest(
            'button, input, select, a, textarea, table, iframe, [contenteditable="true"], [role="slider"], [data-chart], [data-trend-chart], [data-rmp-review-content], [data-syllabus-viewer], [data-native-syllabus-scroll], [data-swipe-ignore]',
          )
        )
          return;
        for (
          let node = target;
          node && node !== event.currentTarget;
          node = node.parentElement!
        ) {
          if (
            node.scrollWidth > node.clientWidth + 1 &&
            /auto|scroll/.test(getComputedStyle(node).overflowX)
          )
            return;
        }
        start.current = {
          x: event.touches[0].clientX,
          y: event.touches[0].clientY,
        };
      }}
      onTouchEnd={(event) => {
        onTouchEnd?.(event);
        const from = start.current;
        start.current = null;
        const touch = event.changedTouches[0];
        if (!from || !touch || event.defaultPrevented) return;
        const direction = tabSwipeDirection(from, {
          x: touch.clientX,
          y: touch.clientY,
        });
        const root = event.currentTarget;
        const triggers = Array.from(
          root.querySelectorAll<HTMLButtonElement>(
            '[data-slot="tabs-trigger"]',
          ),
        ).filter(
          (trigger) =>
            trigger.closest('[data-slot="tabs"]') === root &&
            !trigger.disabled &&
            trigger.getClientRects().length > 0 &&
            getComputedStyle(trigger).visibility !== "hidden",
        );
        const active = triggers.find(
          (trigger) => trigger.dataset.state === "active",
        );
        const next =
          active &&
          adjacentTabValue(
            triggers.map((trigger) => trigger.dataset.tabValue!),
            active.dataset.tabValue!,
            direction,
          );
        if (next) {
          change(next);
          onSwipeChange?.(next);
        }
      }}
      onTouchCancel={(event) => {
        start.current = null;
        onTouchCancel?.(event);
      }}
    />
  );
}
const tabsListVariants = cva(
  "group/tabs-list inline-flex w-fit max-w-full flex-wrap items-stretch justify-center rounded-lg p-[3px] text-muted-foreground group-data-[orientation=vertical]/tabs:h-fit group-data-[orientation=vertical]/tabs:flex-col data-[variant=line]:rounded-none",
  {
    variants: {
      variant: {
        default: "bg-muted",
        categories: "bg-muted",
        navigation:
          "mx-auto min-w-0 flex-nowrap justify-start overflow-x-auto bg-muted [scrollbar-width:thin]",
        sources: "mx-auto grid w-full max-w-md grid-cols-2 bg-muted",
        line: "gap-1 bg-transparent",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function TabsList({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> &
  VariantProps<typeof tabsListVariants>) {
  const list = (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(tabsListVariants({ variant }), className)}
      {...props}
    />
  );
  return variant === "categories" ? <CategoryStrip>{list}</CategoryStrip> : list;
}

function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      data-tab-value={props.value}
      className={cn(
        "relative inline-flex min-h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2.5 py-1 text-control leading-snug font-medium whitespace-normal text-muted-foreground transition-all group-data-[orientation=vertical]/tabs:w-full group-data-[orientation=vertical]/tabs:justify-start hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 data-[state=active]:shadow-sm group-data-[variant=line]/tabs-list:data-[state=active]:shadow-none max-sm:min-h-9 max-sm:gap-1 max-sm:px-2 max-sm:text-[0.8125rem] dark:text-muted-foreground dark:hover:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        "group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-[state=active]:bg-transparent dark:group-data-[variant=line]/tabs-list:data-[state=active]:border-transparent dark:group-data-[variant=line]/tabs-list:data-[state=active]:bg-transparent",
        "data-[state=active]:bg-card data-[state=active]:text-foreground dark:data-[state=active]:border-input dark:data-[state=active]:bg-input/30 dark:data-[state=active]:text-foreground",
        "after:absolute after:hidden after:bg-foreground after:opacity-0 after:transition-opacity group-data-[orientation=horizontal]/tabs:after:inset-x-0 group-data-[orientation=horizontal]/tabs:after:bottom-[-5px] group-data-[orientation=horizontal]/tabs:after:h-0.5 group-data-[orientation=vertical]/tabs:after:inset-y-0 group-data-[orientation=vertical]/tabs:after:-right-1 group-data-[orientation=vertical]/tabs:after:w-0.5 group-data-[variant=line]/tabs-list:after:block group-data-[variant=line]/tabs-list:data-[state=active]:after:opacity-100",
        "group-data-[variant=navigation]/tabs-list:flex-none group-data-[variant=navigation]/tabs-list:whitespace-nowrap group-data-[variant=sources]/tabs-list:grid group-data-[variant=sources]/tabs-list:grid-cols-[auto_minmax(0,1fr)] group-data-[variant=sources]/tabs-list:content-center group-data-[variant=sources]/tabs-list:justify-items-start group-data-[variant=sources]/tabs-list:gap-y-0.5 group-data-[variant=sources]/tabs-list:text-left",
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn("flex-1 outline-none", className)}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants };
