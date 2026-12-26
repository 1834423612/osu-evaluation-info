"use client";

import { useId, useLayoutEffect, useRef, useEffectEvent } from "react";
import { usePreferences } from "@/hooks/use-preferences";
import { text } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { attachDrawerGrip } from "./drawer-gesture";

export function DrawerDismissHandle({
  label,
  onDismiss,
  className,
  gripClassName,
}: {
  label: string;
  onDismiss: () => void;
  className?: string;
  gripClassName?: string;
}) {
  const { locale } = usePreferences();
  const help = useId();
  const button = useRef<HTMLButtonElement>(null);
  const dismiss = useEffectEvent(onDismiss);
  useLayoutEffect(() => {
    if (button.current)
      return attachDrawerGrip(button.current, () => dismiss());
  }, []);

  return (
    <button
      type="button"
      className={cn(
        // Vaul injects unlayered defaults; keep this owned hit area full-width and transparent.
        "relative grid! h-9 min-h-11 w-full! shrink-0 cursor-grab touch-none! place-items-center border-0 bg-transparent! p-0 outline-none select-none active:cursor-grabbing focus-visible:[&_[data-slot=drawer-grip]]:ring-2 focus-visible:[&_[data-slot=drawer-grip]]:ring-ring focus-visible:[&_[data-slot=drawer-grip]]:ring-offset-2",
        className,
      )}
      data-slot="drawer-handle"
      data-vaul-handle=""
      aria-label={label}
      aria-keyshortcuts="ArrowUp ArrowDown"
      aria-describedby={help}
      ref={button}
      onClick={(event) => {
        event.stopPropagation();
        // Keyboard and assistive-technology activation also offer dismissal.
        if (event.detail === 0) onDismiss();
      }}
    >
      <span id={help} className="sr-only">
        {text(
          locale,
          "Up arrow for full screen, Down arrow for compact height. Enter to close.",
          "按上箭头展开至全屏，按下箭头收起，按回车关闭。",
        )}
      </span>
      <span
        data-slot="drawer-grip"
        className={cn(
          "pointer-events-none block h-1 w-10.5 rounded-full bg-[var(--scroll-thumb)]",
          gripClassName,
        )}
      />
    </button>
  );
}
