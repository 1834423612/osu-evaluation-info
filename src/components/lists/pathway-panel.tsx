import { useRef, type ReactElement, type ReactNode } from "react";
import { Iconify } from "@/components/ui/icons";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Panel = { id: string; label: string; body: ReactNode };

export function PathwayPanel({
  title,
  description,
  panels,
  initial,
  children,
}: {
  title: string;
  description: string;
  panels: Panel[];
  initial: string;
  children: ReactElement;
}) {
  const firstTab = useRef<HTMLButtonElement>(null);
  return (
    <Sheet>
      <SheetTrigger asChild>{children}</SheetTrigger>
      <SheetContent
        className="w-full max-w-xl gap-0 bg-white text-foreground"
        onOpenAutoFocus={(event) => {
          if (firstTab.current) {
            event.preventDefault();
            firstTab.current.focus();
          }
        }}
      >
        <SheetHeader className="shrink-0 pb-3 max-[600px]:pt-0 sm:pl-6">
          <SheetTitle className="text-section-title">{title}</SheetTitle>
          <SheetDescription className="text-meta">
            {description}
          </SheetDescription>
        </SheetHeader>
        <Tabs
          defaultValue={initial}
          swipeable
          className="min-h-0 flex-1 gap-0 max-[600px]:flex-none max-[600px]:shrink"
        >
          <TabsList
            aria-label={title}
            variant="line"
            className="w-full shrink-0 flex-nowrap gap-0 border-b border-slate-200 px-3 sm:px-6"
          >
            {panels.map(({ id, label }) => (
              <TabsTrigger
                key={id}
                value={id}
                ref={id === initial ? firstTab : undefined}
                className="min-h-11 px-1 after:bg-blue-700 hover:text-blue-800 data-[state=active]:font-semibold data-[state=active]:text-blue-800 max-sm:min-h-11 max-sm:px-1"
              >
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          {panels.map(({ id, body }) => (
            <TabsContent
              key={id}
              value={id}
              className="min-h-0 flex-auto overflow-y-auto overscroll-contain px-4 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-control wrap-anywhere focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-6"
            >
              {body}
            </TabsContent>
          ))}
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}

export function EvidenceLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex min-h-11 max-w-full items-center gap-2 py-2 font-medium wrap-anywhere text-blue-800 underline-offset-4 hover:underline focus-visible:underline"
    >
      <span>{children}</span>
      <Iconify iconify="lucide:arrow-up-right" size={16} className="shrink-0" />
    </a>
  );
}
