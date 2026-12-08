"use client";
import { useDialogLayer } from "@/components/ui/dialog-layer";
import { Iconify } from "@/components/ui/icons";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetTitle,
  SheetDescription,
  SheetClose,
} from "@/components/ui/sheet";
import { reference as en } from "@/content/reference/en";
import { reference as zh } from "@/content/reference/zh";
import type { ReferenceTopicId } from "@/content/reference/types";
import { text, type Locale } from "@/lib/i18n";
import { ReferenceContent } from "./reference-content";
export function ReferenceInfo({
  topic: id,
  locale,
}: {
  topic: ReferenceTopicId;
  locale: Locale;
}) {
  const layer = useDialogLayer(110);
  const copy = locale === "zh" ? zh : en;
  const topic = copy.topics.find((topic) => topic.id === id)!;
  return (
    <Sheet>
      <SheetTrigger asChild>
        <button
          type="button"
          className="ml-[3px] inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-transparent [vertical-align:middle] [color:#667d76] [&:hover]:[color:#285b50] [&:hover]:[background:#eaf3ef]"
          data-reference-info={id}
          aria-label={text(
            locale,
            `About ${topic.title}`,
            `查看${topic.title}说明`,
          )}
          title={topic.summary}
        >
          <Iconify iconify="lucide:info" size={13} />
        </button>
      </SheetTrigger>
      <SheetContent
        data-reference-drawer
        overlayZIndex={layer.overlay}
        style={{ zIndex: layer.content }}
        showCloseButton={false}
        className="min-h-0 w-[min(30rem,92vw)] max-w-none gap-0 overflow-clip outline-none"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="relative shrink-0 border-b border-border px-4 py-3 pr-12 sm:px-5 sm:pr-12">
          <span className="text-[11px] font-medium text-muted-foreground">
            {topic.category}
          </span>
          <SheetTitle className="mt-0.5 text-base leading-snug">
            {topic.title}
          </SheetTitle>
          <SheetClose
            aria-label={copy.close}
            className="absolute top-2 right-2 inline-grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted"
          >
            <Iconify iconify="lucide:x" size={16} />
          </SheetClose>
        </header>
        <div className="min-h-0 flex-auto overflow-y-auto overscroll-contain px-4 py-3 wrap-anywhere sm:px-5">
          <SheetDescription className="text-[13px] leading-relaxed text-secondary-foreground">
            {topic.summary}
          </SheetDescription>
          <ReferenceContent topic={topic} locale={locale} compact />
        </div>
        <a
          className="flex shrink-0 items-center justify-between gap-2 border-t border-border px-4 pt-2.5 pb-[max(.625rem,env(safe-area-inset-bottom))] text-xs font-medium text-primary hover:underline sm:px-5"
          href={`/reference#${id}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          {copy.fullPage}
          <Iconify iconify="lucide:arrow-up-right" size={14} />
        </a>
      </SheetContent>
    </Sheet>
  );
}
