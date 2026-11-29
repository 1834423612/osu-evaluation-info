"use client";
import { SearchField } from "@/components/ui/search-field";
import { ChoiceSelect } from "@/components/ui/choice-select";
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Iconify } from "@/components/ui/icons";
import { SceneMascot } from "@/components/brand/scene-mascot";
import {
  extractSyllabusSections,
  type SyllabusSection,
} from "@/lib/syllabus/content";
import type { SyllabusDocument } from "@/lib/syllabus/types";
import { text, type Locale } from "@/lib/i18n";
import {
  OfficialSyllabusView,
  type SyllabusViewerPosition,
} from "./official-syllabus-view";
export type SyllabusViewerHandle = {
  goToSection: (id: string, bringIntoView?: boolean) => void;
};
const subscribeCompact = (notify: () => void) => {
  const media = window.matchMedia("(max-width:700px)");
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};
const compactSnapshot = () => window.matchMedia("(max-width:700px)").matches;
const noSubscribe = () => () => {};
const fullscreenSnapshot = () => Boolean(document.fullscreenEnabled);
function sectionLabel(section: SyllabusSection, index: number, locale: Locale) {
  if (index === 0 && section.category === "other")
    return text(locale, "Course information", "课程信息");
  const label =
    section.category === "instructor"
      ? text(locale, "Instructors", "授课教师")
      : section.category === "materials"
        ? text(locale, "Readings & materials", "教材与阅读")
        : section.category === "schedule"
          ? text(locale, "Course schedule", "课程安排")
          : section.category === "grading"
            ? text(locale, "Assessment", "考核方式")
            : section.category === "policies"
              ? text(locale, "University policies", "学校政策")
              : section.title;
  return label;
}
export const SyllabusViewer = forwardRef<
  SyllabusViewerHandle,
  {
    document: SyllabusDocument;
    locale: Locale;
    downloadAction: ReactNode;
  }
>(function SyllabusViewer({ document: syllabus, locale, downloadAction }, ref) {
  const sections = useMemo(() => extractSyllabusSections(syllabus), [syllabus]);
  const [layout, setLayout] = useState<"official" | "reading">("official");
  const [query, setQuery] = useState("");
  const [zoom, setZoom] = useState(1);
  const [outlineChoice, setOutlineChoice] = useState<boolean | null>(null);
  const [position, setPosition] = useState<SyllabusViewerPosition>({
    activeId: sections[0]?.id ?? "",
    percent: 0,
  });
  const [fullscreen, setFullscreen] = useState(false);
  const compact = useSyncExternalStore(
    subscribeCompact,
    compactSnapshot,
    () => false,
  );
  const supportsFullscreen = useSyncExternalStore(
    noSubscribe,
    fullscreenSnapshot,
    () => false,
  );
  const outlineOpen = outlineChoice ?? !compact;
  const root = useRef<HTMLDivElement>(null),
    frame = useRef<HTMLIFrameElement>(null),
    reading = useRef<HTMLDivElement>(null);
  const pending = useRef<string | null>(null),
    animation = useRef<number | null>(null);
  const outlineId = useId();
  const visible = useMemo(
    () =>
      sections.filter(
        (section) =>
          !query.trim() ||
          `${section.title}\n${section.text}`
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
      ),
    [sections, query],
  );
  const components = useMemo(
    () =>
      syllabus.components.filter((component) =>
        visible.some((section) => section.id === component.id),
      ),
    [syllabus, visible],
  );
  const current = Math.max(
    0,
    visible.findIndex((section) => section.id === position.activeId),
  );
  const onPosition = useCallback(
    (next: SyllabusViewerPosition) =>
      setPosition((previous) =>
        previous.activeId === next.activeId && previous.percent === next.percent
          ? previous
          : next,
      ),
    [],
  );
  const navigate = useCallback(
    (id: string, bringIntoView = false) => {
      if (bringIntoView)
        root.current?.scrollIntoView({ block: "start", behavior: "smooth" });
      if (!visible.some((section) => section.id === id)) {
        pending.current = id;
        setQuery("");
        return;
      }
      const behavior = window.matchMedia("(prefers-reduced-motion: reduce)")
        .matches
        ? "instant"
        : "smooth";
      if (layout === "official") {
        const doc = frame.current?.contentDocument,
          target = doc?.getElementById(`syllabus-${id}`),
          view = frame.current?.contentWindow;
        if (!target || !view) {
          pending.current = id;
          return;
        }
        view.scrollTo({
          top: view.scrollY + target.getBoundingClientRect().top - 20,
          behavior,
        });
      } else {
        const scroller = reading.current,
          target = scroller?.querySelector<HTMLElement>(
            `[data-syllabus-section="${id}"]`,
          );
        if (!scroller || !target) {
          pending.current = id;
          return;
        }
        scroller.scrollTo({
          top:
            scroller.scrollTop +
            target.getBoundingClientRect().top -
            scroller.getBoundingClientRect().top -
            24,
          behavior,
        });
      }
      pending.current = null;
      if (compact) setOutlineChoice(false);
    },
    [visible, layout, compact],
  );
  useImperativeHandle(ref, () => ({ goToSection: navigate }), [navigate]);
  const onReady = useCallback(() => {
    if (pending.current) navigate(pending.current);
  }, [navigate]);
  useEffect(() => {
    if (layout === "reading" && pending.current) navigate(pending.current);
  }, [layout, navigate]);
  useEffect(() => {
    const changed = () =>
      setFullscreen(document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", changed);
    return () => {
      document.removeEventListener("fullscreenchange", changed);
      if (animation.current !== null) cancelAnimationFrame(animation.current);
    };
  }, []);
  const readingPosition = useCallback(() => {
    if (animation.current !== null) return;
    animation.current = requestAnimationFrame(() => {
      animation.current = null;
      const scroller = reading.current;
      if (!scroller) return;
      let activeId = visible[0]?.id ?? "";
      for (const section of visible) {
        const node = scroller.querySelector<HTMLElement>(
          `[data-syllabus-section="${section.id}"]`,
        );
        if (
          node &&
          node.getBoundingClientRect().top -
            scroller.getBoundingClientRect().top <=
            80
        )
          activeId = section.id;
        else break;
      }
      const distance = scroller.scrollHeight - scroller.clientHeight;
      onPosition({
        activeId,
        percent:
          distance > 1
            ? Math.max(
                0,
                Math.min(
                  100,
                  Math.round((scroller.scrollTop / distance) * 100),
                ),
              )
            : 100,
      });
    });
  }, [visible, onPosition]);
  useEffect(() => {
    if (layout === "reading") readingPosition();
  }, [layout, zoom, readingPosition]);
  return (
    <div
      ref={root}
      className="flex h-[clamp(480px,_74dvh,_820px)] min-w-0 [scroll-margin-top:210px] flex-col overflow-hidden rounded-[10px] bg-card [border:1px_solid_var(--line)] max-[700px]:h-[min(76dvh,_740px)] max-[700px]:min-h-115 max-[700px]:[scroll-margin-top:62px] [&:fullscreen]:h-[100dvh] [&:fullscreen]:w-[100dvw] [&:fullscreen]:rounded-[0] [&:fullscreen]:pb-[env(safe-area-inset-bottom)] [&:fullscreen]:[border:0]"
      data-syllabus-viewer
      data-outline-open={outlineOpen}
    >
      <div className="flex shrink-0 flex-wrap items-center gap-[8px_14px] p-[10px_14px] [background:var(--subtle-surface)] [border-bottom:1px_solid_var(--line)] max-[700px]:gap-2 max-[700px]:p-[8px_10px]">
        <div className="flex min-w-27.5 [flex:1] items-center gap-2 text-primary max-[700px]:[flex-basis:calc(100%_-_120px)]">
          <Iconify iconify="lucide:file-text" size={17} />
          <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-meta font-semibold text-foreground">
            {syllabus.entry.subject} {syllabus.entry.catalogNumber}
            <small className="text-meta font-normal text-muted-foreground">
              #{syllabus.entry.classNumber || syllabus.entry.sectionIdentifier}
            </small>
          </span>
        </div>
        <div className="flex items-center gap-0.5 max-[700px]:[order:3] max-[700px]:[flex:1] max-[700px]:pt-[5px] max-[700px]:[border-top:1px_solid_var(--line)]">
          <button
            className="inline-flex min-h-7.5 min-w-7.5 shrink-0 items-center justify-center rounded-[5px] bg-transparent p-1 text-meta text-secondary-foreground [border:1px_solid_transparent] max-[700px]:min-h-9 max-[700px]:min-w-9 [&:disabled]:cursor-default [&:disabled]:opacity-[0.35] [&:hover:not(:disabled)]:border-border [&:hover:not(:disabled)]:bg-secondary"
            type="button"
            onClick={() => setOutlineChoice(!outlineOpen)}
            aria-label={text(
              locale,
              "Toggle document outline",
              "显示或隐藏文档大纲",
            )}
            aria-expanded={outlineOpen}
            aria-controls={outlineId}
          >
            <Iconify iconify="lucide:list-tree" size={16} />
          </button>
          <span className="m-[0_4px] h-4 [border-left:1px_solid_var(--line)]" />
          <button
            className="inline-flex min-h-7.5 min-w-7.5 shrink-0 items-center justify-center rounded-[5px] bg-transparent p-1 text-meta text-secondary-foreground [border:1px_solid_transparent] max-[700px]:min-h-9 max-[700px]:min-w-9 [&:disabled]:cursor-default [&:disabled]:opacity-[0.35] [&:hover:not(:disabled)]:border-border [&:hover:not(:disabled)]:bg-secondary"
            type="button"
            disabled={zoom <= 0.75}
            onClick={() => setZoom((value) => Math.max(0.75, value - 0.25))}
            aria-label={text(locale, "Zoom out", "缩小文档")}
          >
            <Iconify iconify="lucide:minus" size={15} />
          </button>
          <ChoiceSelect
            className="min-h-7.5 max-w-16.5 rounded-[4px] bg-transparent p-0.5 text-meta text-secondary-foreground tabular-nums [border:0]"
            aria-label={text(locale, "Document zoom", "文档缩放")}
            value={Math.round(zoom * 100)}
            onValueChange={(value) => setZoom(Number(value) / 100)}
          >
            {[75, 100, 125, 150, 175].map((value) => (
              <option key={value} value={value}>
                {value}%
              </option>
            ))}
          </ChoiceSelect>
          <button
            className="inline-flex min-h-7.5 min-w-7.5 shrink-0 items-center justify-center rounded-[5px] bg-transparent p-1 text-meta text-secondary-foreground [border:1px_solid_transparent] max-[700px]:min-h-9 max-[700px]:min-w-9 [&:disabled]:cursor-default [&:disabled]:opacity-[0.35] [&:hover:not(:disabled)]:border-border [&:hover:not(:disabled)]:bg-secondary"
            type="button"
            disabled={zoom >= 1.75}
            onClick={() => setZoom((value) => Math.min(1.75, value + 0.25))}
            aria-label={text(locale, "Zoom in", "放大文档")}
          >
            <Iconify iconify="lucide:plus" size={15} />
          </button>
          <button
            className="inline-flex min-h-7.5 min-w-7.5 shrink-0 items-center justify-center rounded-[5px] bg-transparent p-1 text-meta text-secondary-foreground [border:1px_solid_transparent] max-[700px]:min-h-9 max-[700px]:min-w-9 [&:disabled]:cursor-default [&:disabled]:opacity-[0.35] [&:hover:not(:disabled)]:border-border [&:hover:not(:disabled)]:bg-secondary"
            type="button"
            onClick={() => setZoom(1)}
          >
            {text(locale, "Fit", "适宽")}
          </button>
          {supportsFullscreen ? (
            <button
              className="inline-flex min-h-7.5 min-w-7.5 shrink-0 items-center justify-center rounded-[5px] bg-transparent p-1 text-meta text-secondary-foreground [border:1px_solid_transparent] max-[700px]:min-h-9 max-[700px]:min-w-9 [&:disabled]:cursor-default [&:disabled]:opacity-[0.35] [&:hover:not(:disabled)]:border-border [&:hover:not(:disabled)]:bg-secondary"
              type="button"
              onClick={() => {
                const request = document.fullscreenElement
                  ? document.exitFullscreen()
                  : root.current?.requestFullscreen();
                void request?.catch(() => {});
              }}
              aria-label={
                fullscreen
                  ? text(locale, "Exit fullscreen", "退出全屏阅读")
                  : text(locale, "Read fullscreen", "全屏阅读")
              }
            >
              {fullscreen ? (
                <Iconify iconify="lucide:minimize2" size={15} />
              ) : (
                <Iconify iconify="lucide:maximize2" size={15} />
              )}
            </button>
          ) : null}
        </div>
        <div className="shrink-0">{downloadAction}</div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-[8px_14px] bg-card p-[8px_14px] [border-bottom:1px_solid_var(--line)] max-[700px]:p-[7px_10px]">
        <div
          className="inline-flex rounded-[6px] p-0.5 [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
          role="group"
          aria-label={text(locale, "Syllabus layout", "大纲版式")}
        >
          {(["official", "reading"] as const).map((mode) => (
            <button
              key={mode}
              className="min-h-7 rounded border-0 bg-transparent px-2.5 py-1 text-meta text-muted-foreground aria-pressed:bg-card aria-pressed:font-semibold aria-pressed:text-accent-foreground aria-pressed:shadow-[0_1px_3px_#29252a10] max-[700px]:min-h-8.5"
              type="button"
              aria-pressed={layout === mode}
              onClick={() => {
                pending.current = visible[current]?.id ?? null;
                setLayout(mode);
              }}
            >
              {mode === "official"
                ? text(locale, "Official layout", "官方版式")
                : text(locale, "Reading view", "清爽阅读")}
            </button>
          ))}
        </div>
        <div className="flex h-8 w-57 max-w-full items-center gap-1.5 rounded-[5px] p-[0_8px] text-muted-foreground [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [transition:border-color_var(--motion-fast),_box-shadow_var(--motion-fast)] max-[700px]:h-9 max-[700px]:w-full [&:focus-within]:[border-color:var(--accent-border)] [&:focus-within]:[box-shadow:0_0_0_2px_var(--accent-soft)]">
          <Iconify iconify="lucide:search" size={14} />
          <SearchField
            className="h-full w-full min-w-0 border-0 bg-transparent p-0 text-meta text-foreground focus-visible:outline-0 max-[700px]:text-body"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={text(locale, "Find in document…", "查找正文…")}
            aria-label={text(locale, "Find in syllabus", "在大纲中查找")}
          />
          {query ? (
            <button
              type="button"
              className="grid h-5.5 min-w-5 shrink-0 place-items-center rounded border-0 bg-transparent p-0 text-control text-muted-foreground"
              onClick={() => setQuery("")}
              aria-label={text(locale, "Clear document search", "清空正文搜索")}
            >
              <Iconify iconify="lucide:x" size={13} />
            </button>
          ) : (
            <kbd className="grid h-5.5 min-w-5 shrink-0 place-items-center rounded border-0 bg-transparent p-0 text-control text-muted-foreground">
              ⌕
            </kbd>
          )}
        </div>
      </div>
      <div
        className={`grid min-h-0 min-w-0 flex-1 ${outlineOpen ? "grid-cols-[156px_minmax(0,_1fr)] max-[700px]:grid-cols-[minmax(0,_1fr)] max-[700px]:grid-rows-[auto_minmax(0,_1fr)]" : "grid-cols-[minmax(0,_1fr)]"}`}
      >
        {outlineOpen ? (
          <nav
            id={outlineId}
            className="flex min-h-0 min-w-0 [scrollbar-width:thin] flex-col overflow-y-auto [overscroll-behavior-y:auto] bg-card p-[10px_6px] [border-right:1px_solid_var(--line)] max-[700px]:p-2 max-[700px]:[border-bottom:1px_solid_var(--line)] max-[700px]:[border-right:0]"
            aria-label={text(locale, "Document outline", "文档大纲")}
          >
            <div className="filter-match-count flex items-center gap-1.5 p-[2px_6px_8px] text-meta font-semibold tracking-[0.05em] text-muted-foreground max-[700px]:pb-[5px]">
              <Iconify iconify="lucide:list-tree" size={13} />
              {text(locale, "CONTENTS", "文档大纲")}
              <span className="ml-auto tracking-normal">{visible.length}</span>
            </div>
            <ol className="m-0 grid list-none gap-0.5 p-0 max-[700px]:flex max-[700px]:overflow-x-auto max-[700px]:overflow-y-hidden">
              {visible.map((section, index) => (
                <li
                  key={section.id}
                  className="max-[700px]:max-w-45 max-[700px]:flex-none"
                >
                  <button
                    type="button"
                    className="grid min-h-8 w-full grid-cols-[16px_minmax(0,_1fr)_10px] items-center gap-1.5 rounded-[5px] border-0 bg-transparent px-1.5 py-1.25 text-left text-meta leading-[1.5] text-muted-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current=location]:bg-secondary aria-[current=location]:font-semibold aria-[current=location]:text-foreground max-[700px]:min-h-9.5"
                    aria-current={current === index ? "location" : undefined}
                    onClick={() => navigate(section.id)}
                    title={section.title}
                  >
                    <span className="grid [place-items:center] text-meta font-medium tabular-nums">
                      {index + 1}
                    </span>
                    <span className="max-[700px]:overflow-hidden max-[700px]:text-ellipsis max-[700px]:whitespace-nowrap">
                      {sectionLabel(section, sections.indexOf(section), locale)}
                    </span>
                    {current === index ? (
                      <Iconify iconify="lucide:chevron-right" size={12} />
                    ) : null}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
        <div className="relative min-h-0 min-w-0 overflow-hidden [background:#f0edef]">
          {!visible.length ? (
            <div
              className="flex h-full flex-col items-center justify-center text-control text-muted-foreground"
              role="status"
            >
              <SceneMascot scene="no-results" size={72} />
              <p>{text(locale, "No matching sections", "没有匹配的章节")}</p>
              <button
                className="border-0 bg-transparent text-meta text-primary underline"
                type="button"
                onClick={() => setQuery("")}
              >
                {text(locale, "Clear search", "清空搜索")}
              </button>
            </div>
          ) : layout === "official" ? (
            <OfficialSyllabusView
              components={components}
              locale={locale}
              frameRef={frame}
              zoom={zoom}
              onPosition={onPosition}
              onReady={onReady}
            />
          ) : (
            <div
              ref={reading}
              className="h-full overflow-auto [overscroll-behavior-y:auto] p-5 max-[700px]:p-[9px]"
              onScroll={readingPosition}
              role="region"
              aria-label={text(
                locale,
                "Readable syllabus document",
                "清爽阅读正文",
              )}
              tabIndex={0}
            >
              {/* Sanitized official section HTML supplies its own content tags. */}
              <article
                className="m-[0_auto] min-h-full w-204 max-w-full bg-white p-7 text-body leading-[1.8] wrap-anywhere [color:#29252a] [box-shadow:0_1px_5px_#29252a10] max-[700px]:p-[18px_14px] [&_:is(h1,_h2,_h3,_h4)]:m-[0_0_14px] [&_:is(h1,_h2,_h3,_h4)]:leading-[1.4] [&_:is(h1,_h2,_h3,_h4)]:font-bold [&_:is(h1,_h2,_h3,_h4)]:[color:#29252a] [&_:is(td,_th)]:p-2 [&_:is(td,_th)]:text-left [&_:is(td,_th)]:[border:1px_solid_var(--line)] [&_:is(ul,_ol)]:pl-5.5 [&_:is(ul,_ol)]:[list-style:revert] [&_a]:[color:#a80a2a] [&_a]:underline [&_h1]:text-page-title [&_h2]:text-section-title [&_p]:m-[0_0_12px] [&_table]:block [&_table]:max-w-full [&_table]:[border-collapse:collapse] [&_table]:overflow-x-auto"
                style={{ zoom }}
              >
                {visible.map((section) => (
                  <section
                    key={section.id}
                    data-syllabus-section={section.id}
                    className="not-first:mt-6 not-first:border-t not-first:border-border not-first:pt-5.5"
                    dangerouslySetInnerHTML={{ __html: section.html }}
                  />
                ))}
              </article>
            </div>
          )}
        </div>
      </div>
      <div className="filter-match-count flex min-h-9 shrink-0 items-center justify-between gap-2 p-[2px_12px] text-meta text-muted-foreground tabular-nums [background:var(--subtle-surface)] [border-top:1px_solid_var(--line)] max-[700px]:px-[7px]">
        <span>
          {query
            ? text(
                locale,
                `${visible.length} matching sections`,
                `${visible.length} 个匹配章节`,
              )
            : text(
                locale,
                `Section ${visible.length ? current + 1 : 0} of ${visible.length}`,
                `第 ${visible.length ? current + 1 : 0} / ${visible.length} 章节`,
              )}
        </span>
        <div className="flex items-center gap-0.75">
          <button
            className="inline-flex min-h-7.5 min-w-7.5 shrink-0 items-center justify-center rounded-[5px] bg-transparent p-1 text-meta text-secondary-foreground [border:1px_solid_transparent] max-[700px]:min-h-9 max-[700px]:min-w-9 [&:disabled]:cursor-default [&:disabled]:opacity-[0.35] [&:hover:not(:disabled)]:border-border [&:hover:not(:disabled)]:bg-secondary"
            type="button"
            disabled={!visible.length || current === 0}
            onClick={() => navigate(visible[current - 1].id)}
            aria-label={text(locale, "Previous section", "上一章节")}
          >
            <Iconify iconify="lucide:chevron-left" size={14} />
          </button>
          <span className="max-w-40 overflow-hidden text-ellipsis whitespace-nowrap max-[700px]:max-w-25">
            {visible[current]
              ? sectionLabel(
                  visible[current],
                  sections.indexOf(visible[current]),
                  locale,
                )
              : "—"}
          </span>
          <button
            className="inline-flex min-h-7.5 min-w-7.5 shrink-0 items-center justify-center rounded-[5px] bg-transparent p-1 text-meta text-secondary-foreground [border:1px_solid_transparent] max-[700px]:min-h-9 max-[700px]:min-w-9 [&:disabled]:cursor-default [&:disabled]:opacity-[0.35] [&:hover:not(:disabled)]:border-border [&:hover:not(:disabled)]:bg-secondary"
            type="button"
            disabled={!visible.length || current === visible.length - 1}
            onClick={() => navigate(visible[current + 1].id)}
            aria-label={text(locale, "Next section", "下一章节")}
          >
            <Iconify iconify="lucide:chevron-right" size={14} />
          </button>
        </div>
        <span className="flex items-center gap-0.75">
          {position.percent}%<Iconify iconify="lucide:chevron-down" size={11} />
        </span>
      </div>
      <div
        className="h-[3px] shrink-0 bg-border"
        role="progressbar"
        aria-label={text(locale, "Document reading progress", "文档阅读进度")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={position.percent}
      >
        <span
          className="block h-full bg-primary"
          style={{ width: `${position.percent}%` }}
        />
      </div>
    </div>
  );
});
