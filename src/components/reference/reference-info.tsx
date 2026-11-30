"use client";
import { useDialogLayer } from "@/components/ui/dialog-layer";
import { Iconify } from "@/components/ui/icons";
import { Dialog } from "radix-ui";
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
    <Dialog.Root>
      <Dialog.Trigger asChild>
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
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay
          style={{ zIndex: layer.overlay }}
          className="fixed [inset:0] [background:#1e302c55]"
          onClick={(event) => event.stopPropagation()}
        />
        <Dialog.Content
          style={{ zIndex: layer.content }}
          className="fixed [inset:0_0_0_auto] flex h-[100dvh] max-h-[100dvh] min-h-0 w-[min(560px,_100vw)] max-w-full flex-col overflow-hidden bg-card [box-shadow:-10px_0_60px_#15271c25] [outline:none]"
          data-reference-drawer
          onClick={(event) => event.stopPropagation()}
        >
          <header className="relative shrink-0 p-[max(20px,_env(safe-area-inset-top))_max(56px,_env(safe-area-inset-right))_18px_max(24px,_env(safe-area-inset-left))] [background:#f5faf7] [border-bottom:1px_solid_#dce5e1] max-[650px]:pl-5 [&_>_h2]:text-section-title [&_h2]:m-[8px_0_10px] [&_h2]:text-section-title [&_h2]:leading-[1.4] [&_h2]:font-semibold [&_h2]:text-foreground [&_p]:m-0 [&_p]:text-control [&_p]:leading-[1.85] [&_p]:text-secondary-foreground [@media_(max-height:_500px)]:py-3 [@media_(max-height:_500px)]:[&_>_h2]:my-[3px] [@media_(max-height:_500px)]:[&_>_h2]:text-section-title [@media_(max-height:_500px)]:[&_>_p]:text-meta [@media_(max-height:_500px)]:[&_>_p]:leading-[1.5]">
            <span className="flex items-center gap-[7px] text-meta font-semibold tracking-[0.06em] [color:#49716c]">
              {topic.category}
            </span>
            <Dialog.Title>{topic.title}</Dialog.Title>
            <Dialog.Description>{topic.summary}</Dialog.Description>
            <Dialog.Close
              className="absolute top-5 right-4 grid h-7.5 w-7.5 [place-items:center] rounded-[6px] bg-white text-muted-foreground [border:1px_solid_#d7dedc]"
              aria-label={copy.close}
            >
              <Iconify iconify="lucide:x" size={18} />
            </Dialog.Close>
          </header>
          <div className="min-h-0 [flex:1] overflow-y-auto [overscroll-behavior:contain] p-[0_26px_24px] wrap-anywhere max-[650px]:px-5">
            <ReferenceContent topic={topic} locale={locale} />
          </div>
          <a
            className="flex shrink-0 items-center justify-between gap-2.5 p-[15px_max(26px,_env(safe-area-inset-right))_max(15px,_env(safe-area-inset-bottom))_max(26px,_env(safe-area-inset-left))] text-meta [color:#386a5d] [background:#f5faf7] [border-top:1px_solid_#dce5e1] [@media_(max-height:_500px)]:py-2.5"
            href={`/reference#${id}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {copy.fullPage}
            <Iconify iconify="lucide:arrow-up-right" size={14} />
          </a>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
