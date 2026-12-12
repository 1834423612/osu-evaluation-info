"use client";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useSavedSyllabi } from "@/hooks/use-saved-syllabi";
import { checkSavedSyllabi } from "@/lib/syllabus/update-check";
import { syllabusHasUpdate } from "@/lib/syllabus/saved";
import { syllabusScrollDiagnostics } from "@/lib/debug/syllabus";
import { useRouter } from "next/navigation";
import { Iconify } from "@/components/ui/icons";
import { debugTools } from "@/lib/debug/client";
import { type DebugFlags } from "@/lib/debug/flags";
import { clearDebugResponses } from "@/lib/debug/services";
import { buildInfoStore } from "@/lib/layout/build-info-client";
import { updateNoticeStore } from "@/lib/layout/update-notice-client";
import { createLogoClickController } from "@/lib/debug/logo-clicks";
import {
  migrateBrowserStorage,
  STORAGE_RULES,
} from "@/lib/preferences/storage-migrations";
import { usePreferences } from "@/hooks/use-preferences";
import { text } from "@/lib/i18n";
import { SSLEPreviewSection } from "./ssle-preview";
import { DataSource } from "./data-source";
import { localDevHost } from "@/lib/development/hosts";
import { isDevSandbox, isLivePreview } from "@/lib/development/sandbox";
import { BuildStamp } from "@/components/layout/build-stamp";
function downloadJSON(name: string, value: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
export function DebugTools() {
  const router = useRouter();
  const state = useSyncExternalStore(
    debugTools.subscribe,
    debugTools.getSnapshot,
    debugTools.getServerSnapshot,
  );
  const { locale, setLocale } = usePreferences();
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [portalTarget, setPortalTarget] = useState<Element | null>(null);
  const [sheetTop, setSheetTop] = useState<number | null>(null);
  const toolsRef = useRef<HTMLElement | null>(null);
  const { savedSyllabi } = useSavedSyllabi();
  const [checkingSyllabi, setCheckingSyllabi] = useState(false);
  const zh = locale === "zh";
  useEffect(() => {
    if (isLivePreview() && location.hash.startsWith("#waho-from-")) {
      sessionStorage.setItem(
        "waho:dev-host",
        location.hash.slice("#waho-from-".length),
      );
      history.replaceState(
        history.state,
        "",
        location.pathname + location.search,
      );
    }
  }, []);
  useEffect(() => {
    // Keep the tools inside the active modal's focus scope and outside page stacking contexts.
    const selectHost = () =>
      setPortalTarget(
        document.fullscreenElement ??
          [
            ...document.querySelectorAll('[role="dialog"][data-state="open"]'),
          ].at(-1) ??
          document.body,
      );
    selectHost();
    const observer = new MutationObserver(selectHost);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-state"],
    });
    document.addEventListener("fullscreenchange", selectHost);
    return () => {
      observer.disconnect();
      document.removeEventListener("fullscreenchange", selectHost);
    };
  }, []);
  useEffect(() => {
    const node = toolsRef.current;
    if (!state.visible || !node || typeof node.showPopover !== "function")
      return;
    node.showPopover();
    return () => {
      if (node.matches(":popover-open")) node.hidePopover();
    };
  }, [state.visible, state.expanded, portalTarget]);
  useEffect(() => {
    const target = portalTarget;
    const place = () => {
      const rect = target?.matches('[role="dialog"]')
        ? target.getBoundingClientRect()
        : null;
      setSheetTop(
        rect && rect.width > innerWidth - 160
          ? rect.top >= 44
            ? rect.top
            : 0
          : null,
      );
    };
    place();
    const observer = new ResizeObserver(place);
    if (target) observer.observe(target);
    target?.addEventListener("animationend", place);
    target?.addEventListener("transitionend", place);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      target?.removeEventListener("animationend", place);
      target?.removeEventListener("transitionend", place);
      window.removeEventListener("resize", place);
    };
  }, [portalTarget]);
  useEffect(() => {
    debugTools.initialize();
    const gesture = createLogoClickController({
      tap: (now) => debugTools.tapLogo(now, zh),
      reset: debugTools.resetLogoTaps,
    });
    let source: Element | null = null;
    const cancel = () => {
      gesture.cancel();
      source = null;
    };
    const logoFor = (event: Event) =>
      event.target instanceof Element
        ? event.target.closest("a[data-debug-logo]")
        : null;
    const selectLogo = (logo: Element) => {
      if (source !== logo) {
        cancel();
        source = logo;
      }
    };
    const pointerDown = (event: PointerEvent) => {
      const logo = logoFor(event);
      if (
        !logo ||
        !event.isPrimary ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        cancel();
        return;
      }
      selectLogo(logo);
      // A second finger/mouse press cancels the pending home action before its click is released.
      gesture.hold();
    };
    const click = (event: MouseEvent) => {
      const logo = logoFor(event);
      if (
        !logo ||
        event.button !== 0 ||
        event.detail === 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        cancel();
        return;
      }
      event.preventDefault();
      selectLogo(logo);
      gesture.press(performance.now(), () => router.push("/"));
    };
    const shortcut = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel();
      if (event.ctrlKey && event.altKey && event.code === "KeyD") {
        event.preventDefault();
        cancel();
        debugTools.open();
      }
    };
    document.addEventListener("click", click, true);
    document.addEventListener("pointerdown", pointerDown, true);
    document.addEventListener("pointercancel", cancel, true);
    document.addEventListener("contextmenu", cancel, true);
    document.addEventListener("keydown", shortcut);
    window.addEventListener("blur", cancel);
    window.addEventListener("pagehide", cancel);
    return () => {
      cancel();
      document.removeEventListener("click", click, true);
      document.removeEventListener("keydown", shortcut);
      document.removeEventListener("pointerdown", pointerDown, true);
      document.removeEventListener("pointercancel", cancel, true);
      document.removeEventListener("contextmenu", cancel, true);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("pagehide", cancel);
    };
  }, [zh, router]);
  const switches: {
    key: keyof DebugFlags;
    en: string;
    zh: string;
  }[] = [
    {
      key: "bypassCache",
      en: "Bypass app / HTTP caches",
      zh: "绕过应用 / HTTP 缓存",
    },
    {
      key: "factory",
      en: "Factory preview · temporary data",
      zh: "出厂预览 · 临时数据层",
    },
    {
      key: "replayTranslation",
      en: "Repeat translation guide",
      zh: "重复翻译引导",
    },
    { key: "replayLanguage", en: "Repeat language notice", zh: "重复语言提示" },
    {
      key: "skipAnalytics",
      en: "Exclude this session from Umami",
      zh: "本会话不上传 Umami",
    },
    { key: "layout", en: "Outline layout boundaries", zh: "显示布局边界" },
    { key: "offline", en: "Simulate failed requests", zh: "模拟请求失败" },
  ];
  const serviceGroups: {
    title: string;
    note: string;
    items: {
      key: keyof DebugFlags;
      label: string;
    }[];
  }[] = [
    {
      title: text(
        locale,
        "In development · pause requests",
        "开发中 · 暂停获取",
      ),
      note: text(
        locale,
        "Survives refresh. Reuses this tab's saved responses; uncaptured requests stay paused. Snapshots expire after 4 hours.",
        "刷新后仍生效。复用本标签页已获取的数据；没有快照时保持暂停。快照保留 4 小时。",
      ),
      items: [
        {
          key: "pauseCatalog",
          label: text(locale, "Course catalog & filters", "课程与筛选项"),
        },
        { key: "pauseSeats", label: text(locale, "Section seats", "班次座位") },
        {
          key: "pauseTranslation",
          label: text(
            locale,
            "Translation & model downloads",
            "翻译与模型下载",
          ),
        },
        { key: "pauseRmp", label: "Rate My Professors" },
        {
          key: "pauseEvaluations",
          label: text(locale, "Course evaluations", "课程历史评价"),
        },
        {
          key: "pausePeople",
          label: text(locale, "People directory & photos", "教师检索与头像"),
        },
      ],
    },
    {
      title: text(locale, "Simulate events", "模拟事件"),
      note: text(
        locale,
        "Overrides saved responses without contacting the service. Refresh to apply to content already loaded.",
        "优先于快照，不请求对应服务。刷新可应用到已经加载的内容。",
      ),
      items: [
        {
          key: "emptyCatalog",
          label: text(
            locale,
            "No courses · any search",
            "任何查询都找不到课程",
          ),
        },
        {
          key: "emptySeats",
          label: text(locale, "Seats unavailable", "班次座位暂无数据"),
        },
        {
          key: "emptyRmp",
          label: text(locale, "No RMP reviews", "RMP 暂无评价"),
        },
        {
          key: "emptyEvaluations",
          label: text(locale, "No course evaluations", "暂无课程历史评价"),
        },
        {
          key: "emptyPeople",
          label: text(locale, "No people found", "找不到教师资料"),
        },
        {
          key: "failTranslation",
          label: text(locale, "Translation unavailable", "翻译服务不可用"),
        },
      ],
    },
  ];
  if (!portalTarget) return null;
  const preview = isLivePreview();
  const sandbox =
    preview ||
    (isDevSandbox() &&
      localDevHost(location.hostname, process.env.NEXT_PUBLIC_WAHO_DEV_NAMES));
  // In ordinary development the toolbar belongs to the navigation. Inside a
  // dialog or fullscreen element the portal must remain in its focus scope.
  const inHeader = sandbox && state.visible && portalTarget.tagName === "BODY";
  const label = preview
    ? text(locale, "LIVE · Read only", "线上 · 只读")
    : text(locale, "DEV · Local", "DEV · 本地");
  return (
    <>
      {inHeader && (
        <span
          className="inline-flex h-11 shrink-0 items-center"
          data-debug-tools={!state.expanded ? "" : undefined}
        >
          <button
            type="button"
            title={label}
            aria-label={preview ? label : "DEV"}
            aria-expanded={state.expanded}
            onClick={() => {
              debugTools.toggle();
              if (!state.expanded)
                requestAnimationFrame(() =>
                  toolsRef.current
                    ?.querySelector("button")
                    ?.focus({ preventScroll: true }),
                );
            }}
            className={`group inline-flex h-11 min-w-11 items-center justify-center gap-1 text-meta font-bold tracking-wide ${preview ? "text-[#ffbb99]" : "text-[#a5e6cd]"}`}
          >
            <span className="inline-flex items-center gap-1 border-b border-dashed border-current/60 py-0.5 group-hover:border-current">
              <Iconify
                iconify="lucide:wrench"
                size={14}
                className="max-xl:hidden"
              />
              {preview ? "LIVE" : "DEV"}
            </span>
          </button>
        </span>
      )}
      {createPortal(
        <>
          {state.visible && (!inHeader || state.expanded) ? (
            <aside
              ref={toolsRef}
              popover="manual"
              style={
                sheetTop === null || state.expanded
                  ? undefined
                  : sheetTop === 0
                    ? { bottom: "48dvh", right: 0 }
                    : { bottom: `calc(100dvh - ${sheetTop}px + 6px)` }
              }
              className="pointer-events-auto fixed top-auto right-[max(12px,_env(safe-area-inset-right,_0px))] bottom-[calc(env(safe-area-inset-bottom,_0px)_+_16px)] left-auto z-[150] m-0 flex max-w-[calc(100vw_-_24px)] flex-col-reverse items-end overflow-visible bg-transparent p-0 text-foreground [border:0] [&_[data-choice-select]:focus-visible]:[outline:2px_solid_var(--ring)] [&_[data-choice-select]:focus-visible]:outline-offset-[2px] [&_button:focus-visible]:[outline:2px_solid_var(--ring)] [&_button:focus-visible]:outline-offset-[2px] [&_input:focus-visible]:[outline:2px_solid_var(--ring)] [&_input:focus-visible]:outline-offset-[2px] max-md:[body:has(main_:is(input,textarea):focus)_&:not([data-expanded])]:invisible"
              data-debug-tools
              data-expanded={state.expanded || undefined}
              aria-label={text(locale, "Developer tools", "调试工具")}
            >
              <div
                data-docked={sheetTop === 0 && !state.expanded}
                className="flex w-[fit-content] overflow-hidden rounded-[8px] bg-card [box-shadow:0_3px_12px_rgb(25_18_29_/_8%)] [border:1px_solid_var(--line)] data-[docked=true]:rounded-r-none [&_>_button]:inline-flex [&_>_button]:min-h-8 [&_>_button]:cursor-pointer [&_>_button]:items-center [&_>_button]:justify-center [&_>_button]:gap-[5px] [&_>_button]:p-[5px_8px] [&_>_button]:text-meta [&_>_button]:text-muted-foreground [&_>_button:hover]:bg-accent [&_>_button:hover]:text-primary data-[docked=true]:[&>button:first-child]:w-8 data-[docked=true]:[&>button:first-child]:gap-0 data-[docked=true]:[&>button:last-child]:hidden"
              >
                <button
                  type="button"
                  onClick={() => debugTools.toggle()}
                  aria-expanded={state.expanded}
                >
                  <Iconify iconify="lucide:wrench" size={15} />
                  <span
                    className={
                      sheetTop === 0 && !state.expanded ? "sr-only" : undefined
                    }
                  >
                    {preview
                      ? text(locale, "LIVE · Read only", "线上 · 只读")
                      : sandbox
                        ? text(locale, "DEV · Local", "DEV · 本地")
                        : "DEV"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => debugTools.hide()}
                  aria-label={text(
                    locale,
                    "Hide developer tools",
                    "隐藏调试工具",
                  )}
                >
                  <Iconify iconify="lucide:x" size={13} />
                </button>
              </div>
              {state.expanded ? (
                <section className="mb-1.5 max-h-[min(74dvh,_720px,_calc(100dvh_-_150px))] w-[min(380px,_calc(100vw_-_24px))] overflow-y-auto [overscroll-behavior:contain] rounded-[12px] bg-card p-3.5 [box-shadow:0_12px_36px_rgb(25_18_29_/_14%)] [border:1px_solid_var(--line)] [&_>_header]:mb-3 [&_>_header]:flex [&_>_header]:items-center [&_>_header]:gap-[7px] [&_>_header]:text-meta [&_>_header_>_small]:ml-auto [&_>_header_>_small]:text-meta [&_>_header_>_small]:text-muted-foreground [&_details]:mt-3 [&_details]:text-meta [&_details]:text-muted-foreground [&_form]:grid [&_form]:gap-2 [&_form_>_button]:min-h-8.5 [&_form_>_button]:rounded-[6px] [&_form_>_button]:bg-primary [&_form_>_button]:text-meta [&_form_>_button]:text-white [&_form_>_label]:grid [&_form_>_label]:gap-1.5 [&_form_>_label]:text-meta [&_input[type='password']]:min-h-9 [&_input[type='password']]:w-full [&_input[type='password']]:rounded-[6px] [&_input[type='password']]:p-[6px_9px] [&_input[type='password']]:[border:1px_solid_var(--line)] [&_p]:m-[10px_0] [&_p]:text-meta [&_p]:leading-[1.7] [&_p]:text-muted-foreground [&_summary]:cursor-pointer">
                  <header>
                    <Iconify iconify="lucide:bug" size={15} />
                    <strong>
                      {text(locale, "Developer tools", "开发与维护")}
                    </strong>
                    <small>
                      {state.authorized
                        ? text(locale, "Unlocked", "已解锁")
                        : text(locale, "Locked", "待解锁")}
                    </small>
                  </header>
                  <BuildStamp locale={locale} />
                  {sandbox && <DataSource locale={locale} preview={preview} />}
                  <SSLEPreviewSection />
                  {!state.authorized ? (
                    <form
                      onSubmit={async (event) => {
                        event.preventDefault();
                        const supplied = key;
                        setKey("");
                        try {
                          if (!(await debugTools.unlock(supplied)))
                            setError(
                              text(
                                locale,
                                "Incorrect key or key not configured.",
                                "密钥不匹配或未配置。",
                              ),
                            );
                          else setError("");
                        } catch {
                          setError(
                            text(
                              locale,
                              "Unable to verify. Try again.",
                              "暂时无法验证，请重试。",
                            ),
                          );
                        }
                      }}
                    >
                      <label>
                        {text(locale, "Maintenance key", "维护密钥")}
                        <input
                          type="password"
                          value={key}
                          onChange={(event) => setKey(event.target.value)}
                          autoComplete="off"
                          maxLength={512}
                        />
                      </label>
                      <button type="submit">
                        {text(locale, "Unlock", "解锁")}
                      </button>
                      {error ? <p role="alert">{error}</p> : null}
                      <p>
                        {text(
                          locale,
                          "Production access requires the server's DEV_DEBUG_KEY.",
                          "生产环境需在服务端配置 DEV_DEBUG_KEY。",
                        )}
                      </p>
                    </form>
                  ) : (
                    <>
                      <p>
                        {text(
                          locale,
                          "Test state is isolated. Your real saved items are kept.",
                          "测试状态单独保存，真实收藏不会被删除。",
                        )}
                      </p>
                      <fieldset className="m-[16px_0_0] min-w-0 rounded-[8px] p-[8px_10px] [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [&_>_legend]:p-[0_5px] [&_>_legend]:text-meta [&_>_legend]:font-bold [&_>_p]:m-[5px_0_8px]">
                        <legend>
                          {text(locale, "General & interface", "通用与界面")}
                        </legend>
                        <div className="grid gap-[3px] p-[7px_0] [border-block:1px_solid_var(--line)] [&_>_label]:flex [&_>_label]:min-h-8 [&_>_label]:cursor-pointer [&_>_label]:items-center [&_>_label]:justify-between [&_>_label]:gap-3 [&_>_label]:text-meta [&_input]:h-[15px] [&_input]:w-[15px] [&_input]:[accent-color:var(--primary)]">
                          {switches.map((item) => (
                            <label key={item.key}>
                              <span>{zh ? item.zh : item.en}</span>
                              <input
                                type="checkbox"
                                checked={Boolean(state.flags[item.key])}
                                onChange={(event) =>
                                  debugTools.setFlag(
                                    item.key,
                                    event.target.checked,
                                  )
                                }
                              />
                            </label>
                          ))}
                        </div>
                      </fieldset>
                      <fieldset className="m-[16px_0_0] min-w-0 rounded-[8px] p-[8px_10px] [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [&_>_legend]:p-[0_5px] [&_>_legend]:text-meta [&_>_legend]:font-bold [&_>_p]:m-[5px_0_8px]">
                        <legend>
                          {text(
                            locale,
                            "Statistics & diagnostics",
                            "统计与诊断",
                          )}
                        </legend>
                        <div className="m-[10px_0] flex flex-wrap gap-1.5 [&_>_button]:inline-flex [&_>_button]:min-h-7.5 [&_>_button]:cursor-pointer [&_>_button]:items-center [&_>_button]:gap-[5px] [&_>_button]:rounded-[6px] [&_>_button]:p-[5px_7px] [&_>_button]:text-meta [&_>_button]:[border:1px_solid_var(--line)] [&_>_button:disabled]:cursor-default [&_>_button:disabled]:opacity-[0.5] [&_>_button:hover]:bg-accent">
                          <button
                            type="button"
                            onClick={() => {
                              debugTools.toggle();
                              router.push("/admin/statistics");
                            }}
                          >
                            {text(locale, "Site statistics", "网站统计")}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              debugTools.toggle();
                              router.push("/diagnostics");
                            }}
                          >
                            {text(locale, "Browser diagnostics", "浏览器诊断")}
                          </button>
                        </div>
                      </fieldset>
                      <fieldset className="m-[16px_0_0] min-w-0 rounded-[8px] p-[8px_10px] [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [&_>_legend]:p-[0_5px] [&_>_legend]:text-meta [&_>_legend]:font-bold [&_>_p]:m-[5px_0_8px]">
                        <legend>
                          {text(
                            locale,
                            "Syllabus & scrolling",
                            "教学大纲与滚动",
                          )}
                        </legend>
                        <p>
                          {text(
                            locale,
                            `${savedSyllabi.length} saved · ${savedSyllabi.filter(syllabusHasUpdate).length} unread updates`,
                            `${savedSyllabi.length} 份收藏 · ${savedSyllabi.filter(syllabusHasUpdate).length} 份未读更新`,
                          )}
                        </p>
                        <div className="m-[10px_0] flex flex-wrap gap-1.5 [&_>_button]:inline-flex [&_>_button]:min-h-7.5 [&_>_button]:cursor-pointer [&_>_button]:items-center [&_>_button]:gap-[5px] [&_>_button]:rounded-[6px] [&_>_button]:p-[5px_7px] [&_>_button]:text-meta [&_>_button]:[border:1px_solid_var(--line)] [&_>_button:disabled]:cursor-default [&_>_button:disabled]:opacity-[0.5] [&_>_button:hover]:bg-accent">
                          <button
                            type="button"
                            disabled={checkingSyllabi}
                            onClick={async () => {
                              setCheckingSyllabi(true);
                              try {
                                const result = await checkSavedSyllabi(true);
                                debugTools.notify(
                                  result
                                    ? text(
                                        locale,
                                        `Checked ${result.checked}; unavailable ${result.failed + result.archived}`,
                                        `已核验 ${result.checked} 份；暂不可核验 ${result.failed + result.archived} 份`,
                                      )
                                    : text(
                                        locale,
                                        "No check needed",
                                        "无需重复检查",
                                      ),
                                );
                              } finally {
                                setCheckingSyllabi(false);
                              }
                            }}
                          >
                            {text(
                              locale,
                              "Check syllabus updates",
                              "检查大纲更新",
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadJSON(
                                "waho-syllabus-scroll.json",
                                syllabusScrollDiagnostics(),
                              )
                            }
                          >
                            {text(
                              locale,
                              "Export scroll diagnostics",
                              "导出滚动诊断",
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadJSON(
                                "waho-syllabus-revisions.json",
                                savedSyllabi.map(
                                  ({
                                    id,
                                    latest,
                                    acknowledged,
                                    checkedAt,
                                  }) => ({
                                    id,
                                    latest,
                                    acknowledged,
                                    checkedAt,
                                    unread:
                                      !latest || !acknowledged
                                        ? false
                                        : latest.snapshotId !==
                                            acknowledged.snapshotId ||
                                          latest.modifiedAt !==
                                            acknowledged.modifiedAt,
                                  }),
                                ),
                              )
                            }
                          >
                            {text(
                              locale,
                              "Export revision states",
                              "导出大纲版本状态",
                            )}
                          </button>
                        </div>
                      </fieldset>
                      {serviceGroups.map((group) => (
                        <fieldset
                          className="m-[16px_0_0] min-w-0 rounded-[8px] p-[8px_10px] [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [&_>_legend]:p-[0_5px] [&_>_legend]:text-meta [&_>_legend]:font-bold [&_>_p]:m-[5px_0_8px]"
                          key={group.title}
                        >
                          <legend>{group.title}</legend>
                          <p>{group.note}</p>
                          <div className="grid gap-[3px] p-[7px_0] [border-block:1px_solid_var(--line)] [&_>_label]:flex [&_>_label]:min-h-8 [&_>_label]:cursor-pointer [&_>_label]:items-center [&_>_label]:justify-between [&_>_label]:gap-3 [&_>_label]:text-meta [&_input]:h-[15px] [&_input]:w-[15px] [&_input]:[accent-color:var(--primary)]">
                            {group.items.map((item) => (
                              <label key={item.key}>
                                <span>{item.label}</span>
                                <input
                                  type="checkbox"
                                  checked={Boolean(state.flags[item.key])}
                                  onChange={(event) =>
                                    debugTools.setFlag(
                                      item.key,
                                      event.target.checked,
                                    )
                                  }
                                />
                              </label>
                            ))}
                          </div>
                        </fieldset>
                      ))}
                      <fieldset className="m-[16px_0_0] min-w-0 rounded-[8px] p-[8px_10px] [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [&_>_legend]:p-[0_5px] [&_>_legend]:text-meta [&_>_legend]:font-bold [&_>_p]:m-[5px_0_8px]">
                        <legend>
                          {text(locale, "Website updates", "网站更新测试")}
                        </legend>
                        <p>
                          {text(
                            locale,
                            "Preview the persistent notice without changing version data. Refresh still reloads the page.",
                            "预览常驻提示，不修改真实版本。提示中的刷新按钮仍会重载页面。",
                          )}
                        </p>
                        <div className="m-[10px_0] flex flex-wrap gap-1.5 [&_>_button]:inline-flex [&_>_button]:min-h-7.5 [&_>_button]:cursor-pointer [&_>_button]:items-center [&_>_button]:gap-[5px] [&_>_button]:rounded-[6px] [&_>_button]:p-[5px_7px] [&_>_button]:text-meta [&_>_button]:[border:1px_solid_var(--line)] [&_>_button:disabled]:cursor-default [&_>_button:disabled]:opacity-[0.5] [&_>_button:hover]:bg-accent">
                          <button
                            type="button"
                            onClick={() => updateNoticeStore.preview()}
                          >
                            {text(
                              locale,
                              "Simulate available update",
                              "模拟新版本提示",
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              updateNoticeStore.resetDismissed();
                              debugTools.notify(
                                text(
                                  locale,
                                  "Dismissal reset for this tab",
                                  "已重置本标签页的更新提示关闭记录",
                                ),
                              );
                            }}
                          >
                            {text(
                              locale,
                              "Reset update dismissal",
                              "重置更新提示关闭记录",
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void buildInfoStore
                                .refresh()
                                .then(() =>
                                  debugTools.notify(
                                    text(
                                      locale,
                                      "Update check finished · checks are limited to once per 5 seconds",
                                      "已检查更新 · 最快每 5 秒检查一次",
                                    ),
                                  ),
                                );
                            }}
                          >
                            <Iconify
                              iconify="lucide:refresh-cw"
                              size={12}
                              aria-hidden="true"
                            />
                            {text(locale, "Check for updates", "立即检查更新")}
                          </button>
                        </div>
                      </fieldset>
                      <fieldset className="m-[16px_0_0] min-w-0 rounded-[8px] p-[8px_10px] [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [&_>_legend]:p-[0_5px] [&_>_legend]:text-meta [&_>_legend]:font-bold [&_>_p]:m-[5px_0_8px]">
                        <legend>
                          {text(locale, "Storage & diagnostics", "存储与诊断")}
                        </legend>
                        <label className="m-[10px_0] flex items-center justify-between gap-2.5 text-meta [&_[data-choice-select]]:rounded-[5px] [&_[data-choice-select]]:bg-card [&_[data-choice-select]]:p-1 [&_[data-choice-select]]:[border:1px_solid_var(--line)]">
                          {text(locale, "Request delay", "请求延迟")}
                          <ChoiceSelect
                            value={state.flags.latency}
                            onValueChange={(value) =>
                              debugTools.setFlag("latency", Number(value))
                            }
                          >
                            <option value={0}>0 ms</option>
                            <option value={800}>800 ms</option>
                            <option value={2000}>2000 ms</option>
                          </ChoiceSelect>
                        </label>
                        <div className="m-[10px_0] flex flex-wrap gap-1.5 [&_>_button]:inline-flex [&_>_button]:min-h-7.5 [&_>_button]:cursor-pointer [&_>_button]:items-center [&_>_button]:gap-[5px] [&_>_button]:rounded-[6px] [&_>_button]:p-[5px_7px] [&_>_button]:text-meta [&_>_button]:[border:1px_solid_var(--line)] [&_>_button:disabled]:cursor-default [&_>_button:disabled]:opacity-[0.5] [&_>_button:hover]:bg-accent">
                          <button
                            onClick={() => {
                              clearDebugResponses();
                              debugTools.notify(
                                text(
                                  locale,
                                  "Response snapshots cleared",
                                  "请求快照已清理",
                                ),
                              );
                            }}
                          >
                            {text(
                              locale,
                              "Clear response snapshots",
                              "清理请求快照",
                            )}
                          </button>
                          <button
                            onClick={() =>
                              setLocale(locale === "zh" ? "en" : "zh")
                            }
                          >
                            {text(locale, "切换中文", "Switch to English")}
                          </button>
                          <button onClick={() => location.reload()}>
                            <Iconify iconify="lucide:refresh-cw" size={12} />
                            {text(locale, "Refresh data", "刷新页面与内存数据")}
                          </button>
                          <button onClick={() => router.push("/calendar")}>
                            {text(
                              locale,
                              "Calendar workspace",
                              "检查日程与课表",
                            )}
                          </button>
                          <button
                            onClick={() =>
                              router.push("/account#development-account")
                            }
                          >
                            {text(
                              locale,
                              "Development account link",
                              "开发与生产账号关联",
                            )}
                          </button>
                          <button
                            onClick={() => {
                              const result =
                                migrateBrowserStorage(localStorage);
                              debugTools.notify(
                                zh
                                  ? `已合并 ${result.merged} 项，清理 ${result.removed} 项`
                                  : `Merged ${result.merged}, cleaned ${result.removed}`,
                              );
                            }}
                          >
                            {text(
                              locale,
                              "Upgrade local data",
                              "检查本地数据升级",
                            )}
                          </button>
                          <button
                            onClick={() => {
                              for (const [name, rule] of Object.entries(
                                STORAGE_RULES,
                              ))
                                if (rule.kind === "cache")
                                  localStorage.removeItem(
                                    `course-atlas:${name}:v${rule.version}`,
                                  );
                              location.reload();
                            }}
                          >
                            {text(
                              locale,
                              "Clear derived caches",
                              "仅清理可重建缓存",
                            )}
                          </button>
                          <button
                            onClick={() =>
                              downloadJSON(
                                "waho-local-backup.json",
                                Object.fromEntries(
                                  Array.from(
                                    { length: localStorage.length },
                                    (_, index) => localStorage.key(index),
                                  )
                                    .filter(
                                      (key): key is string =>
                                        !!key &&
                                        key.startsWith("course-atlas:") &&
                                        !key.startsWith("course-atlas:debug:"),
                                    )
                                    .map((key) => [
                                      key,
                                      localStorage.getItem(key),
                                    ]),
                                ),
                              )
                            }
                          >
                            <Iconify iconify="lucide:download" size={12} />
                            {text(
                              locale,
                              "Export saved data",
                              "导出真实本地备份",
                            )}
                          </button>
                          <button
                            onClick={() =>
                              downloadJSON("waho-diagnostics.json", {
                                build:
                                  buildInfoStore
                                    .getSnapshot()
                                    ?.sha.slice(0, 8) ??
                                  process.env.NEXT_PUBLIC_BUILD_HASH,
                                path: location.pathname,
                                viewport: {
                                  width: innerWidth,
                                  height: innerHeight,
                                },
                                browser: navigator.userAgent,
                                flags: state.flags,
                                storageKeys: Array.from(
                                  { length: localStorage.length },
                                  (_, index) => localStorage.key(index),
                                ),
                                requests: state.requests,
                              })
                            }
                          >
                            {text(
                              locale,
                              "Export diagnostics",
                              "导出诊断（不含数据值）",
                            )}
                          </button>
                          <button
                            onClick={() => {
                              void debugTools.reset();
                            }}
                          >
                            {text(
                              locale,
                              "Restore normal mode",
                              "恢复正常模式",
                            )}
                          </button>
                        </div>
                      </fieldset>
                      <details>
                        <summary>
                          {text(locale, "Recent requests", "近期请求")} ·{" "}
                          {state.requests.length}
                        </summary>
                        <ul className="m-[8px_0_0] grid gap-[5px] p-0 [list-style:none] [&_>_li]:flex [&_>_li]:min-w-0 [&_>_li]:justify-between [&_>_li]:gap-1.5 [&_>_li]:text-meta [&_code]:min-w-0 [&_code]:overflow-hidden [&_code]:text-ellipsis [&_code]:whitespace-nowrap [&_small]:[flex:0_0_auto] [&_small]:text-meta">
                          {state.requests.slice(-8).map((entry, index) => (
                            <li key={index}>
                              <code>
                                {entry.status || "ERR"} {entry.path}
                              </code>
                              <small>{entry.ms} ms</small>
                            </li>
                          ))}
                        </ul>
                      </details>
                    </>
                  )}
                </section>
              ) : null}
            </aside>
          ) : null}
          {state.toast ? (
            <div
              className="pointer-events-none fixed bottom-[max(20px,_env(safe-area-inset-bottom))] left-[50%] z-[190] max-w-[calc(100vw_-_24px)] [transform:translateX(-50%)] rounded-[999px] p-[9px_16px] text-meta text-white [box-shadow:0_6px_24px_rgb(0_0_0_/_16%)] [background:#302b32]"
              role="status"
            >
              {state.toast}
            </div>
          ) : null}
        </>,
        portalTarget,
      )}
    </>
  );
}
