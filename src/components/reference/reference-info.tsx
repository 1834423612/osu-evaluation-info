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
          className="ml-1 inline-flex size-6 shrink-0 items-center justify-center rounded-full align-middle text-muted-foreground hover:bg-muted hover:text-primary"
          data-reference-info={id}
          aria-label={text(
            locale,
            `About ${topic.title}`,
            `查看${topic.title}说明`,
          )}
          title={topic.summary}
        >
          <Iconify iconify="lucide:info" size={15} />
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
        <header className="relative shrink-0 bg-[#302839] bg-[radial-gradient(#ffffff14_1px,transparent_1px)] bg-size-[12px_12px] px-4 py-4 pr-14 text-[#faf8f3] sm:pl-5">
          <span className="text-meta font-medium text-[#f8d47c]">
            {topic.category}
          </span>
          <SheetTitle className="mt-1 text-card-title leading-snug text-[#faf8f3]">
            {topic.title}
          </SheetTitle>
          <SheetClose
            aria-label={copy.close}
            className="absolute top-2 right-2 inline-grid size-10 place-items-center rounded-md text-[#faf8f3] hover:bg-white/15"
          >
            <Iconify iconify="lucide:x" size={16} />
          </SheetClose>
        </header>
        <div className="min-h-0 flex-auto overflow-y-auto overscroll-contain px-4 py-3 wrap-anywhere sm:px-5">
          <SheetDescription className="border-b border-border pb-4 text-control leading-relaxed text-muted-foreground">
            {topic.summary}
          </SheetDescription>
          <ReferenceContent topic={topic} locale={locale} compact />
        </div>
        <a
          className="flex min-h-11 shrink-0 items-center justify-between gap-2 border-t border-border px-4 pt-2.5 pb-[max(.625rem,env(safe-area-inset-bottom))] text-control font-medium text-primary hover:underline sm:px-5"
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
