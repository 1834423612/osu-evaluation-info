import type { ReactNode } from "react";
import { text, type Locale } from "@/lib/i18n";
import { Iconify } from "@/components/ui/icons";
type Destination = "catalog" | "mine" | "education";

export function ProgressNavigation({
  locale,
  view,
  change,
  children,
}: {
  locale: Locale;
  view: Destination;
  change: (key: Destination) => void;
  children?: ReactNode;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const views = [
    {
      key: "catalog",
      title: t("Plan by major", "按专业排课"),
      icon: "lucide:calendar-days",
      help: t(
        "Choose your program and plan the remaining terms.",
        "选专业和起止学期，生成排课建议。",
      ),
    },
    {
      key: "mine",
      title: t("Check progress", "查看进度"),
      icon: "lucide:list-checks",
      help: t(
        "See what counts and what you still need.",
        "看哪些课程已计入，还差哪些要求。",
      ),
    },
    {
      key: "education",
      title: t("Find GE courses", "挑通识课"),
      icon: "lucide:book-open",
      help: t(
        "Find classes for a GE area or Ohio civic literacy.",
        "按通识类别或州公民素养要求找课。",
      ),
    },
  ] as const;
  return (
    <div
      className="@container/tasks mb-4 grid min-w-0 gap-2"
      data-progress-navigation=""
    >
      <div
        role="group"
        aria-label={t("What would you like to do?", "你想做什么？")}
        className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-card p-1"
      >
        {views.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={view === item.key}
            aria-label={item.title}
            onClick={() => change(item.key)}
            className="group grid min-h-12 min-w-0 cursor-pointer content-center items-center justify-items-center gap-x-2 gap-y-1 rounded-md border border-transparent px-1 py-2 text-center leading-tight text-muted-foreground hover:bg-[var(--subtle-surface)] hover:text-foreground aria-pressed:border-[#aacfc5] aria-pressed:bg-[#e7f5f0] aria-pressed:text-[#11584d] @min-[680px]/tasks:grid-cols-[auto_minmax(0,1fr)] @min-[680px]/tasks:items-start @min-[680px]/tasks:justify-items-start @min-[680px]/tasks:gap-x-3 @min-[680px]/tasks:p-3 @min-[680px]/tasks:text-left"
          >
            <Iconify
              iconify={item.icon}
              size={18}
              className="row-span-2 @min-[680px]/tasks:mt-0.5"
            />
            <span className="text-meta font-semibold @min-[520px]/tasks:text-control">
              {item.title}
            </span>
            <span className="hidden text-meta leading-snug @min-[680px]/tasks:block">
              {item.help}
            </span>
          </button>
        ))}
      </div>
      <p className="m-0 text-meta text-muted-foreground @min-[680px]/tasks:hidden">
        {views.find((x) => x.key === view)?.help}
      </p>
      {children}
    </div>
  );
}
