"use client";

import { useId, useState, type ReactNode } from "react";
import { Iconify } from "@/components/ui/icons";
import {
  readStudyView,
  rememberStudyView,
  supportedView,
} from "@/lib/planning/study-display";
import type { CourseView } from "@/lib/preferences/course-views";
import { text, type Locale } from "@/lib/i18n";

type Tab = CourseView<"studyTab">;

export function useResultNavigation() {
  const [tab, setTab] = useState(() => readStudyView("studyTab", "terms"));
  const [position, setPosition] = useState(
    () => Number(readStudyView("studyPage", "1")) - 1,
  );
  function visit(next: Tab, index?: number) {
    setTab(next);
    rememberStudyView("studyTab", next);
    if (index !== undefined && index >= 0) {
      setPosition(index);
      const value = String(index + 1);
      if (supportedView("studyPage", value))
        rememberStudyView("studyPage", value);
    }
  }
  return { tab, position, visit };
}

export type ResultNavigation = ReturnType<typeof useResultNavigation>;
type Panel = {
  tab: Tab;
  label: string;
  icon: string;
  body: ReactNode;
  preserve?: boolean;
};

export function StudyResultTabs({
  navigation,
  locale,
  panels,
}: {
  navigation: ResultNavigation;
  locale: Locale;
  panels: Panel[];
}) {
  const id = useId();
  const selected =
    panels.find(({ tab }) => tab === navigation.tab) ?? panels[0];
  return (
    <>
      <div
        role="tablist"
        aria-label={text(locale, "Schedule views", "排课结果视图")}
        className="relative flex min-w-0 flex-wrap gap-1 rounded-xl border border-border bg-muted p-1"
      >
        {panels.map(({ tab, label, icon }, index) => (
          <button
            key={tab}
            id={id + tab}
            role="tab"
            type="button"
            data-study-tab={tab}
            aria-controls={id + "panel-" + tab}
            aria-selected={tab === selected.tab}
            tabIndex={tab === selected.tab ? 0 : -1}
            onClick={() => navigation.visit(tab)}
            onKeyDown={(event) => {
              const count = panels.length;
              const next =
                event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? count - 1
                    : event.key === "ArrowRight"
                      ? (index + 1) % count
                      : event.key === "ArrowLeft"
                        ? (index + count - 1) % count
                        : -1;
              if (next < 0) return;
              event.preventDefault();
              navigation.visit(panels[next].tab);
              document
                .getElementById(id + panels[next].tab)
                ?.focus({ preventScroll: true });
            }}
            className="inline-flex min-h-10 flex-auto cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-control font-medium whitespace-nowrap text-muted-foreground hover:bg-card hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-selected:bg-[#195f59] aria-selected:font-semibold aria-selected:text-white aria-selected:shadow-sm @max-[800px]/ref:min-h-9 @max-[800px]/ref:basis-[22%] @max-[800px]/ref:px-0.5 @max-[800px]/ref:text-meta @max-[800px]/ref:leading-tight @max-[800px]/ref:wrap-anywhere @max-[800px]/ref:whitespace-normal"
          >
            <Iconify
              iconify={icon}
              size={16}
              className="@max-[510px]/ref:hidden"
            />
            {label}
          </button>
        ))}
      </div>
      {panels.map(({ tab, body, preserve }) => (
        <div
          key={tab}
          role="tabpanel"
          id={id + "panel-" + tab}
          aria-labelledby={id + tab}
          hidden={selected.tab !== tab}
          className={selected.tab === tab ? "grid min-w-0 gap-3" : "hidden"}
        >
          {(preserve || selected.tab === tab) && body}
        </div>
      ))}
    </>
  );
}
