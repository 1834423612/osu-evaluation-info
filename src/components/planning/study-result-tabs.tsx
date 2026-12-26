"use client";

import { useId, useLayoutEffect, useState, type ReactNode } from "react";
import { Iconify } from "@/components/ui/icons";
import { ResultTools } from "./planning-toolbar";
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
  header,
  notices,
}: {
  header: (tab: Tab) => ReactNode;
  notices: ReactNode;
  navigation: ResultNavigation;
  locale: Locale;
  panels: Panel[];
}) {
  const id = useId();
  const selected =
    panels.find(({ tab }) => tab === navigation.tab) ?? panels[0];
  useLayoutEffect(() => {
    const active = document.getElementById(id + selected.tab);
    const list = active?.parentElement;
    if (!list || !active) return;
    const ensureVisible = () => {
      if (list.scrollWidth <= list.clientWidth) return;
      // Only move the tab strip, never the outer plan carousel or the page.
      const start = active.offsetLeft;
      const end = start + active.offsetWidth;
      if (start < list.scrollLeft || end > list.scrollLeft + list.clientWidth)
        list.scrollTo({
          left: (start + end - list.clientWidth) / 2,
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "instant"
            : "smooth",
        });
    };
    ensureVisible();
    const resize = new ResizeObserver(ensureVisible);
    resize.observe(list);
    resize.observe(active);
    return () => resize.disconnect();
  }, [id, selected.tab]);
  const openTab = (tab: Tab) => {
    navigation.visit(tab);
    requestAnimationFrame(() =>
      document
        .getElementById(id + "panel-" + tab)
        ?.scrollIntoView({ block: "start" }),
    );
  };
  return (
    <>
      <ResultTools>
        {header(selected.tab)}
        <div
          role="tablist"
          aria-label={text(locale, "Schedule views", "排课结果视图")}
          className="relative flex min-w-0 [scrollbar-width:none] flex-nowrap gap-0.5 overflow-x-auto rounded-lg bg-muted p-0.5"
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
              aria-label={label}
              title={label}
              onClick={() => openTab(tab)}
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
                openTab(panels[next].tab);
                document
                  .getElementById(id + panels[next].tab)
                  ?.focus({ preventScroll: true });
              }}
              className="inline-flex min-h-9 flex-1 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-md px-2 text-control font-medium whitespace-nowrap text-muted-foreground hover:bg-card hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-selected:bg-[#195f59] aria-selected:font-semibold aria-selected:text-white aria-selected:shadow-sm @max-[800px]/ref:min-w-max @max-[800px]/ref:px-1 @max-[800px]/ref:text-meta @max-[800px]/ref:leading-tight"
            >
              <Iconify
                iconify={icon}
                size={16}
                className="@max-[650px]/ref:hidden"
              />
              <span className="@max-[580px]/ref:hidden">{label}</span>
              <span className="@min-[580px]/ref:hidden">
                {tab === "degree"
                  ? text(locale, "Degree", "要求")
                  : tab === "terms"
                    ? text(locale, "Plan", "课表")
                    : tab === "checks"
                      ? text(locale, "Checks", "检查")
                      : label}
              </span>
            </button>
          ))}
        </div>
      </ResultTools>
      {notices}
      {panels.map(({ tab, body, preserve }) => (
        <div
          key={tab}
          role="tabpanel"
          id={id + "panel-" + tab}
          aria-labelledby={id + tab}
          hidden={selected.tab !== tab}
          className={
            selected.tab === tab
              ? "grid min-w-0 scroll-mt-[var(--planning-tools-offset)] gap-3"
              : "hidden"
          }
        >
          {(preserve || selected.tab === tab) && body}
        </div>
      ))}
    </>
  );
}
