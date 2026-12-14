"use client";
import {
  showAttachedPopover,
  hideAttachedPopover,
} from "@/components/ui/attached-popover";
import { ChoiceSelect } from "@/components/ui/choice-select";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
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
import { transferPractice } from "./transfer-practice";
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
  const [dock, setDock] = useState<{
    top: number;
    side: "left" | "right";
    height?: number;
  }>({
    top: 180,
    side: "right",
  });
  const launchRef = useRef<HTMLButtonElement>(null);
  const toolsRef = useRef<HTMLElement | null>(null);
  const collapse = useCallback(() => {
    if (debugTools.getSnapshot().expanded) debugTools.toggle();
    requestAnimationFrame(() =>
      (launchRef.current ?? toolsRef.current?.querySelector("button"))?.focus({
        preventScroll: true,
      }),
    );
  }, []);
  useEffect(() => {
    if (!state.expanded) return;
    // A dialog listens for Escape at document capture. Resolve the innermost
    // toolbar first, while leaving a nested menu or choice popup in control.
    function onEscape(event: KeyboardEvent) {
      const target = event.target;
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        event.isComposing ||
        !(target instanceof Element) ||
        !toolsRef.current?.contains(target) ||
        target.closest(
          '[role="menu"],[role="listbox"],[data-radix-popper-content-wrapper],[role="combobox"][aria-expanded="true"]',
        )
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      collapse();
    }
    window.addEventListener("keydown", onEscape, true);
    return () => window.removeEventListener("keydown", onEscape, true);
  }, [state.expanded, collapse]);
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
    if (!state.visible) return;
    showAttachedPopover(node);
    return () => hideAttachedPopover(node);
  }, [state.visible, state.expanded, portalTarget]);
  // A dialog can cover both the site navigation and the usual bottom
  // corner. Keep the compact trigger away from its headings and actions.
  useEffect(() => {
    const host = portalTarget;
    if (!host || host === document.body || state.expanded || !state.visible)
      return;
    let frame = 0;
    const place = () => {
      frame = 0;
      const rect = host.getBoundingClientRect();
      const offsets = [0.46, 0.33, 0.6, 0.22, 0.72, 0.84];
      const candidates = (["right", "left"] as const).flatMap((side) =>
        offsets.map((fraction) => ({
          side,
          top: Math.round(
            Math.max(4, Math.min(innerHeight - 48, innerHeight * fraction)),
          ),
        })),
      );
      const before =
        rect.top >= 36
          ? {
              side: "right" as const,
              top: Math.max(0, Math.floor(rect.top - 52)),
              height: Math.min(44, Math.floor(rect.top)),
            }
          : null;
      const free = candidates.find(({ side, top }) => {
        const x = side === "right" ? innerWidth - 18 : 18;
        return [4, 22, 40].every((dy) =>
          document
            .elementsFromPoint(x, top + dy)
            .every(
              (node) =>
                !host.contains(node) ||
                toolsRef.current?.contains(node) ||
                !node.closest(
                  "header, h1, h2, h3, p, [role=heading], button, a, input, select, textarea, summary, label, [tabindex='0'], [contenteditable=true], [role=alert], [role=status]",
                ),
            ),
        );
      });
      const position = before ?? { ...(free ?? candidates[0]), height: 44 };
      setDock((value) =>
        value.top === position.top &&
        value.side === position.side &&
        value.height === position.height
          ? value
          : position,
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    schedule();
    const observer = new ResizeObserver(schedule);
    observer.observe(host);
    const contents = new MutationObserver(schedule);
    contents.observe(host, { childList: true, subtree: true });
    host.addEventListener("scroll", schedule, true);
    host.addEventListener("animationend", schedule);
    host.addEventListener("transitionend", schedule);
    window.addEventListener("resize", schedule);
    return () => {
      observer.disconnect();
      contents.disconnect();
      cancelAnimationFrame(frame);
      host.removeEventListener("scroll", schedule, true);
      host.removeEventListener("animationend", schedule);
      host.removeEventListener("transitionend", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [portalTarget, state.expanded, state.visible]);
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
  if (isDevSandbox() && !state.flags.factory)
    switches.splice(2, 0, {
      key: "sampleHistory",
      en: "Sample history · resets on reload",
      zh: "最近记录样例 · 刷新重置",
    });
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
          label: text(
            locale,
            "Course evaluations & SSLE",
            "课程历史评价与 SSLE",
          ),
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
  const practice = state.expanded ? transferPractice(locale) : null;
  const sandbox =
    preview ||
    (isDevSandbox() &&
      localDevHost(location.hostname, process.env.NEXT_PUBLIC_WAHO_DEV_NAMES));
  // In ordinary development the toolbar belongs to the navigation. Inside a
  // dialog or fullscreen element the portal must remain in its focus scope.
  const inHeader = sandbox && portalTarget === document.body;
  const docked = portalTarget !== document.body && !state.expanded;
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
            ref={launchRef}
            title={label}
            aria-label={preview || state.expanded ? label : "DEV"}
            aria-expanded={state.expanded}
            onClick={() => {
              if (state.expanded) {
                collapse();
                return;
              }
              debugTools.open();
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
                docked
                  ? {
                      top: dock.top,
                      bottom: "auto",
                      right: dock.side === "right" ? 0 : "auto",
                      left: dock.side === "left" ? 0 : "auto",
                    }
                  : undefined
              }
              className="pointer-events-auto fixed top-auto right-[max(12px,env(safe-area-inset-right))] bottom-[calc(env(safe-area-inset-bottom)_+_12px)] left-auto z-[150] m-0 max-w-[calc(100vw_-_24px)] overflow-visible border-0 bg-transparent p-0 text-foreground [&_:is(button,input,select,summary,[data-choice-select]):focus-visible]:outline-2 [&_:is(button,input,select,summary,[data-choice-select]):focus-visible]:outline-offset-1 [&_:is(button,input,select,summary,[data-choice-select]):focus-visible]:outline-ring max-md:[body:has(main_:is(input,textarea):focus)_&:not([data-expanded])]:invisible"
              data-debug-tools
              data-expanded={state.expanded || undefined}
              aria-label={text(locale, "Developer tools", "调试工具")}
            >
              <div
                className={`flex min-w-0 items-center bg-[#2d273b] text-white shadow-lg ${state.expanded ? "rounded-t-xl p-1" : docked ? (dock.side === "right" ? "rounded-l-lg" : "rounded-r-lg") : "rounded-lg"}`}
              >
                <button
                  type="button"
                  className={`inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-md text-meta font-bold hover:bg-white/10 focus-visible:outline-[#ffe5ad]! ${docked ? "w-9" : "px-2.5"} ${preview ? "text-[#ffcf95]" : "text-[#a6ebd2]"}`}
                  style={docked ? { height: dock.height } : undefined}
                  onClick={
                    state.expanded ? collapse : () => debugTools.toggle()
                  }
                  aria-expanded={state.expanded}
                  aria-label={preview ? label : "DEV"}
                  title={
                    state.expanded
                      ? text(locale, "Collapse tools", "收起调试工具")
                      : label
                  }
                >
                  <Iconify iconify="lucide:wrench" size={16} />
                  {!docked && (preview ? "LIVE" : "DEV")}
                </button>
                {state.expanded && (
                  <>
                    <strong className="mr-auto min-w-0 border-l border-white/25 pl-2 text-control font-medium text-white">
                      {text(locale, "Developer tools", "开发与维护")}
                    </strong>
                    <span className="mx-1 flex items-center gap-1 text-meta text-[#dcd5e8]">
                      <Iconify
                        iconify={
                          state.authorized ? "lucide:lock-open" : "lucide:lock"
                        }
                        size={14}
                      />
                      <span className="max-[380px]:sr-only">
                        {state.authorized
                          ? text(locale, "Unlocked", "已解锁")
                          : text(locale, "Locked", "待解锁")}
                      </span>
                    </span>
                  </>
                )}
                {!docked && (
                  <button
                    type="button"
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-white hover:bg-white/15 focus-visible:outline-[#ffe5ad]!"
                    onClick={sandbox ? collapse : () => debugTools.hide()}
                    aria-label={
                      sandbox
                        ? text(locale, "Close developer tools", "收起调试工具")
                        : text(locale, "Hide developer tools", "隐藏调试工具")
                    }
                  >
                    <Iconify iconify="lucide:x" size={18} />
                  </button>
                )}
              </div>
              {state.expanded ? (
                <section className="max-h-[min(73dvh,700px,calc(100dvh_-_112px))] w-[min(392px,calc(100vw_-_24px))] overflow-y-auto overscroll-contain rounded-b-xl border-x border-b border-border bg-card px-3 pt-3 pb-4 shadow-[0_12px_40px_rgb(25_18_29_/_20%)] sm:px-4 [&_details]:mt-3 [&_details]:text-meta [&_details]:text-muted-foreground [&_form]:grid [&_form]:gap-2 [&_form>button]:min-h-11 [&_form>button]:rounded-md [&_form>button]:bg-primary [&_form>button]:text-control [&_form>button]:text-white [&_form>label]:grid [&_form>label]:gap-1.5 [&_form>label]:text-control [&_form>label]:font-medium [&_input[type=password]]:min-h-11 [&_input[type=password]]:w-full [&_input[type=password]]:rounded-md [&_input[type=password]]:border [&_input[type=password]]:border-input [&_input[type=password]]:bg-white [&_input[type=password]]:px-3 [&_p]:my-2 [&_p]:text-meta [&_p]:leading-relaxed [&_p]:text-muted-foreground [&_summary]:cursor-pointer">
                  {sandbox && <DataSource locale={locale} preview={preview} />}
                  {practice && (
                    <details
                      className="border-y border-border"
                      data-telemetry-private
                    >
                      <summary className="py-3 text-control font-semibold text-foreground">
                        {text(
                          locale,
                          "Practice a device transfer",
                          "练习设备间转存",
                        )}
                      </summary>
                      {state.flags.factory || state.flags.offline ? (
                        <p>
                          {text(
                            locale,
                            "Turn off Factory preview and simulated failures before pairing.",
                            "请先关闭出厂预览和模拟请求失败，再尝试配对。",
                          )}
                        </p>
                      ) : (
                        <>
                          <ol className="list-decimal space-y-2 pl-5 leading-5 text-foreground">
                            {practice.steps.map((step) => (
                              <li key={step}>{step}</li>
                            ))}
                          </ol>
                          <label className="mt-3 block">
                            {text(
                              locale,
                              "Receiver address · private window",
                              "接收端地址 · 无痕窗口",
                            )}
                            <input
                              type="text"
                              className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2 text-control text-foreground"
                              value={practice.receiver}
                              readOnly
                              onFocus={(event) => event.currentTarget.select()}
                            />
                          </label>
                          <p>{practice.expiry}</p>
                          <div className="mb-2 flex flex-wrap gap-2">
                            <button
                              type="button"
                              className="min-h-11 rounded-md bg-primary px-3 text-control font-medium text-primary-foreground"
                              onClick={() => {
                                collapse();
                                router.push("/transfer");
                              }}
                            >
                              {text(
                                locale,
                                "Open device transfers",
                                "进入设备间转存",
                              )}
                            </button>
                            <button
                              type="button"
                              className="min-h-11 rounded-md px-2 text-control font-medium text-primary hover:underline"
                              onClick={() => {
                                collapse();
                                router.push(
                                  "/?q=MATH%201151&term=1262&campus=col",
                                );
                              }}
                            >
                              {text(
                                locale,
                                "Need a favorite? Try MATH 1151",
                                "没有可转存的收藏？试试 MATH 1151",
                              )}
                            </button>
                          </div>
                        </>
                      )}
                    </details>
                  )}
                  <div className="mt-2">
                    <BuildStamp locale={locale} />
                  </div>
                  <SSLEPreviewSection />
                  {!state.authorized ? (
                    <form
                      className="mt-4"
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
                      <fieldset className="mt-4 min-w-0 border-0 p-0 [&>legend]:mb-1.5 [&>legend]:text-control [&>legend]:font-semibold [&>p]:my-1.5">
                        <legend>
                          {text(locale, "General & interface", "通用与界面")}
                        </legend>
                        <div className="grid divide-y divide-border/70 border-y border-border [&_input]:size-4 [&_input]:shrink-0 [&_input]:accent-primary [&>label]:flex [&>label]:min-h-11 [&>label]:cursor-pointer [&>label]:items-center [&>label]:justify-between [&>label]:gap-3 [&>label]:py-1 [&>label]:text-control [&>label:hover]:bg-accent/60">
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
                      <fieldset className="mt-4 min-w-0 border-0 p-0 [&>legend]:mb-1.5 [&>legend]:text-control [&>legend]:font-semibold [&>p]:my-1.5">
                        <legend>
                          {text(
                            locale,
                            "Statistics & diagnostics",
                            "统计与诊断",
                          )}
                        </legend>
                        <div className="my-2 flex flex-wrap gap-2 [&>button]:inline-flex [&>button]:min-h-10 [&>button]:cursor-pointer [&>button]:items-center [&>button]:gap-1.5 [&>button]:rounded-md [&>button]:border [&>button]:border-border [&>button]:bg-white [&>button]:px-2.5 [&>button]:py-1.5 [&>button]:text-meta [&>button:disabled]:cursor-default [&>button:disabled]:opacity-50 [&>button:hover]:bg-accent">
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
                      <fieldset className="mt-4 min-w-0 border-0 p-0 [&>legend]:mb-1.5 [&>legend]:text-control [&>legend]:font-semibold [&>p]:my-1.5">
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
                        <div className="my-2 flex flex-wrap gap-2 [&>button]:inline-flex [&>button]:min-h-10 [&>button]:cursor-pointer [&>button]:items-center [&>button]:gap-1.5 [&>button]:rounded-md [&>button]:border [&>button]:border-border [&>button]:bg-white [&>button]:px-2.5 [&>button]:py-1.5 [&>button]:text-meta [&>button:disabled]:cursor-default [&>button:disabled]:opacity-50 [&>button:hover]:bg-accent">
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
                          className="mt-4 min-w-0 border-0 p-0 [&>legend]:mb-1.5 [&>legend]:text-control [&>legend]:font-semibold [&>p]:my-1.5"
                          key={group.title}
                        >
                          <legend>{group.title}</legend>
                          <p>{group.note}</p>
                          <div className="grid divide-y divide-border/70 border-y border-border [&_input]:size-4 [&_input]:shrink-0 [&_input]:accent-primary [&>label]:flex [&>label]:min-h-11 [&>label]:cursor-pointer [&>label]:items-center [&>label]:justify-between [&>label]:gap-3 [&>label]:py-1 [&>label]:text-control [&>label:hover]:bg-accent/60">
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
                      <fieldset className="mt-4 min-w-0 border-0 p-0 [&>legend]:mb-1.5 [&>legend]:text-control [&>legend]:font-semibold [&>p]:my-1.5">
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
                        <div className="my-2 flex flex-wrap gap-2 [&>button]:inline-flex [&>button]:min-h-10 [&>button]:cursor-pointer [&>button]:items-center [&>button]:gap-1.5 [&>button]:rounded-md [&>button]:border [&>button]:border-border [&>button]:bg-white [&>button]:px-2.5 [&>button]:py-1.5 [&>button]:text-meta [&>button:disabled]:cursor-default [&>button:disabled]:opacity-50 [&>button:hover]:bg-accent">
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
                      <fieldset className="mt-4 min-w-0 border-0 p-0 [&>legend]:mb-1.5 [&>legend]:text-control [&>legend]:font-semibold [&>p]:my-1.5">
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
                        <div className="my-2 flex flex-wrap gap-2 [&>button]:inline-flex [&>button]:min-h-10 [&>button]:cursor-pointer [&>button]:items-center [&>button]:gap-1.5 [&>button]:rounded-md [&>button]:border [&>button]:border-border [&>button]:bg-white [&>button]:px-2.5 [&>button]:py-1.5 [&>button]:text-meta [&>button:disabled]:cursor-default [&>button:disabled]:opacity-50 [&>button:hover]:bg-accent">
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
