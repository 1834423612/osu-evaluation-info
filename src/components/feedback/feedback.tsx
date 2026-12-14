"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Pencil, X } from "@/components/ui/icons";
import { usePreferences } from "@/hooks/use-preferences";
import { safeRoute, type FeedbackTarget } from "@/lib/feedback/protocol";
import { watchFeedbackErrors } from "@/lib/feedback/browser";
import type { InitialReport } from "./editor";
import { Launcher } from "./launcher";

export { reportFeedbackError } from "@/lib/feedback/browser";
const FeedbackEditor = dynamic(() =>
  import("./editor").then((mod) => mod.FeedbackEditor),
);
const trigger = "waho:open-feedback";
const subscribe = () => () => {};
export function FeedbackButton({
  target,
  compact = false,
  inline = false,
}: {
  target?: FeedbackTarget;
  compact?: boolean;
  inline?: boolean;
}) {
  const zh = usePreferences().locale === "zh";
  const label =
    target?.kind === "comment"
      ? zh
        ? "举报评价"
        : "Report comment"
      : target
        ? zh
          ? "反馈或纠错"
          : "Feedback or correction"
        : zh
          ? "网站反馈"
          : "Site feedback";
  return (
    <Button
      type="button"
      size={compact ? "icon-sm" : "sm"}
      variant={compact || inline ? "ghost" : "outline"}
      className={
        target?.kind === "comment"
          ? "text-slate-500 hover:bg-amber-50 hover:text-amber-800"
          : "gap-1.5 text-muted-foreground hover:bg-blue-50 hover:text-blue-800 has-[>svg]:px-2"
      }
      title={label}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        window.dispatchEvent(new CustomEvent(trigger, { detail: target }));
      }}
    >
      {target?.kind === "comment" ? <AlertTriangle /> : <Pencil />}
      {inline ? (zh ? "反馈" : "Feedback") : !compact && label}
    </Button>
  );
}

export function FeedbackWidget() {
  // Existing dialogs can hide body siblings before hydration.
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const zh = usePreferences().locale === "zh",
    path = usePathname();
  const [initial, setInitial] = useState<InitialReport | null>(null),
    [issue, setIssue] = useState(false);
  useEffect(() => {
    const unsubscribe = watchFeedbackErrors(() => setIssue(true));
    const open = (event: Event) => {
      const target = (event as CustomEvent<FeedbackTarget | undefined>).detail;
      if (
        target &&
        (typeof target.kind !== "string" ||
          typeof target.id !== "string" ||
          typeof target.label !== "string")
      )
        return;
      setInitial(
        (old) =>
          old ?? {
            target: target
              ? {
                  kind: target.kind,
                  id: target.id.slice(0, 512),
                  label: target.label.slice(0, 240),
                }
              : undefined,
            route: safeRoute(location.pathname),
          },
      );
    };
    window.addEventListener(trigger, open);
    return () => {
      window.removeEventListener(trigger, open);
      unsubscribe();
    };
  }, []);
  if (!mounted) return null;
  if (initial)
    return <FeedbackEditor initial={initial} close={() => setInitial(null)} />;
  return (
    <>
      {path !== "/feedback" &&
        path !== "/admin/feedback" &&
        path !== "/admin/community" && (
          <Launcher
            dock={
              path === "/popular" ||
              path === "/lists" ||
              path.startsWith("/lists/")
            }
            draft={false}
            onOpen={() => setInitial({ route: safeRoute(location.pathname) })}
          />
        )}
      {issue && (
        <aside
          role="alert"
          className="rr-block pointer-events-auto fixed right-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-[9600] grid w-[min(380px,calc(100vw-24px))] gap-3 rounded-md border-t-[3px] border-[#f7bb5c] bg-[#10274d] p-4 text-control text-white shadow-popover [&_button[data-variant=ghost]:hover]:bg-white/10 [&_button[data-variant=ghost]:hover]:text-white"
          data-feedback-ui
          data-telemetry-private
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="shrink-0 text-amber-300" />
            <strong className="flex-1">
              {zh ? "页面遇到错误" : "Something went wrong on this page"}
            </strong>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={zh ? "关闭提示" : "Dismiss"}
              onClick={() => setIssue(false)}
            >
              <X />
            </Button>
          </div>
          <span className="text-[#d5e8ff]">
            {zh
              ? "可先查看错误日志，再决定是否提交反馈。"
              : "Review the error log before deciding whether to send feedback."}
          </span>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setIssue(false)}>
              {zh ? "暂不反馈" : "Not now"}
            </Button>
            <Button
              size="sm"
              className="bg-[#74efea] text-[#04365e] hover:bg-[#adf7f3]"
              onClick={() => {
                setIssue(false);
                setInitial({
                  route: safeRoute(location.pathname),
                  issue: true,
                });
              }}
            >
              {zh ? "查看报告" : "Review report"}
            </Button>
          </div>
        </aside>
      )}
    </>
  );
}
