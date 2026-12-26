"use client";

import { useRef } from "react";
import { DropdownMenu } from "radix-ui";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import { useToolbarMenu } from "./planning-toolbar";
import { PlanningSurface } from "./planning-surface";
import { SeasonMark } from "./semester-visuals";

type TermEntry = {
  code: string;
  name: string;
  campus: string;
  load: string;
  fraction: number;
};

export function StudyTermPicker({
  locale,
  range,
  entries,
  position,
  onJump,
}: {
  locale: Locale;
  range: string;
  entries: TermEntry[];
  position: number;
  onJump: (code: string) => void;
}) {
  const menu = useToolbarMenu();
  const trigger = useRef<HTMLButtonElement>(null);
  const target = useRef<string | null>(null);
  const title = text(locale, "Jump to semester", "切换学期");
  const selected = entries[position];
  return (
    <DropdownMenu.Root {...menu.root} modal={false}>
      <DropdownMenu.Trigger asChild {...menu.trigger}>
        <button
          type="button"
          data-term-picker=""
          ref={trigger}
          aria-label={title + " · " + range}
          className="group flex h-full min-w-0 flex-1 cursor-pointer items-center justify-center gap-0.5 rounded-md text-meta font-semibold whitespace-nowrap tabular-nums hover:bg-card/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-[state=open]:bg-card/80"
        >
          {range}
          <Iconify
            iconify="lucide:chevron-down"
            size={13}
            className="group-data-[state=open]:rotate-180 motion-safe:transition-transform @max-[258px]/ref:hidden"
          />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <PlanningSurface>
          <DropdownMenu.Content
            data-term-menu=""
            data-telemetry-private=""
            aria-label={title}
            sideOffset={8}
            collisionPadding={12}
            align="center"
            className="motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0 motion-safe:data-[state=open]:zoom-in-95 z-[8500] flex max-h-[min(28rem,var(--radix-dropdown-menu-content-available-height))] w-[min(19rem,calc(100vw_-_24px))] flex-col overflow-hidden rounded-2xl border border-border bg-card text-foreground shadow-xl"
            onInteractOutside={(event) => {
              // Let the trigger own this toggle. Otherwise the outside
              // dismissal runs before click and the same tap reopens it.
              if (
                event.target instanceof Node &&
                trigger.current?.contains(event.target)
              )
                event.preventDefault();
            }}
            onCloseAutoFocus={(event) => {
              const code = target.current;
              target.current = null;
              if (code) {
                event.preventDefault();
                onJump(code);
              }
            }}
          >
            <DropdownMenu.Label className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-3 text-control font-semibold">
              <Iconify iconify="lucide:calendar-days" size={17} />
              {title}
              <span className="ml-auto text-meta font-normal text-muted-foreground">
                {text(locale, "Term load", "学期负荷")}
              </span>
            </DropdownMenu.Label>
            <DropdownMenu.RadioGroup
              value={selected?.code}
              className="min-h-0 overflow-y-auto overscroll-contain p-1.5"
            >
              {entries.map((item, index) => (
                <DropdownMenu.RadioItem
                  key={item.code}
                  value={item.code}
                  textValue={item.name}
                  data-term-entry={index}
                  ref={(node) => {
                    if (node && index === position) {
                      const list = node.parentElement;
                      if (list)
                        list.scrollTop =
                          node.offsetTop -
                          list.offsetTop -
                          (list.clientHeight - node.offsetHeight) / 2;
                    }
                  }}
                  onSelect={() => {
                    target.current = item.code;
                  }}
                  className="flex min-h-14 cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-control outline-none data-[highlighted]:bg-muted data-[highlighted]:ring-1 data-[highlighted]:ring-ring data-[highlighted]:ring-inset data-[state=checked]:bg-[#e3f3ee] data-[state=checked]:text-[#13564f] dark:data-[state=checked]:bg-teal-900 dark:data-[state=checked]:text-white"
                >
                  <SeasonMark term={item.code} size={34} />
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="flex items-center gap-1 font-semibold">
                      {item.name}
                      <DropdownMenu.ItemIndicator>
                        <Iconify iconify="lucide:check" size={15} />
                      </DropdownMenu.ItemIndicator>
                    </span>
                    <span className="truncate text-meta text-muted-foreground">
                      {item.campus}
                    </span>
                  </span>
                  <span className="grid min-w-16 justify-items-end gap-1.5 text-meta font-semibold tabular-nums">
                    {item.load}
                    <span
                      aria-hidden
                      className="h-1 w-full overflow-hidden rounded-full bg-border"
                    >
                      <span
                        className={
                          "block h-full rounded-full " +
                          (item.fraction > 1
                            ? "bg-amber-600"
                            : "bg-[#38867b] dark:bg-teal-400")
                        }
                        style={{
                          width:
                            Math.min(1, Math.max(0, item.fraction)) * 100 + "%",
                        }}
                      />
                    </span>
                  </span>
                </DropdownMenu.RadioItem>
              ))}
            </DropdownMenu.RadioGroup>
          </DropdownMenu.Content>
        </PlanningSurface>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
