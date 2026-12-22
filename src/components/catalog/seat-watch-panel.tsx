"use client";
import { requestConfirmation } from "@/components/ui/confirmation";
import { Iconify } from "@/components/ui/icons";
import type { CatalogCourse } from "@/lib/catalog/types";
import { text, type Locale } from "@/lib/i18n";
import { LARGE_WATCH_SELECTION } from "@/lib/catalog/watch-selection";
export function SeatWatchPanel({
  course,
  locale,
  selected,
  onSelect,
  running,
  onStart,
  onStop,
  countdown,
  intervalSeconds,
  enabled,
}: {
  course: CatalogCourse;
  locale: Locale;
  selected: readonly string[];
  onSelect: (ids: string[]) => void;
  running: boolean;
  onStart: () => void;
  onStop: () => void;
  countdown: number | null;
  intervalSeconds: number;
  enabled: boolean;
}) {
  const selectedCount = course.sections.filter((section) =>
    selected.includes(section.classNumber),
  ).length;
  if (!enabled) return null;
  return (
    <div
      className="m-[13px_0] rounded-[8px] p-3 text-meta leading-[1.65] [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
      aria-label={text(
        locale,
        "Section availability controls",
        "班次空位查询控制",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-[6px_12px]">
        <strong className="inline-flex items-center gap-1.5 text-meta text-secondary-foreground">
          <Iconify iconify="lucide:radar" size={13} aria-hidden="true" />
          {text(locale, "Watch selected sections", "监控所选班次")}
        </strong>
        <span
          className="inline-flex items-center gap-[5px] text-primary tabular-nums"
          role="status"
        >
          {running && countdown !== null
            ? text(
                locale,
                `Next refresh in ${countdown}s`,
                `${countdown} 秒后刷新`,
              )
            : running
              ? text(locale, "Refreshing…", "刷新中…")
              : text(locale, "Paused", "未运行")}
        </span>
      </div>
      {enabled ? (
        <>
          <p className="m-[8px_0] text-muted-foreground">
            {text(
              locale,
              "Choose only what you need · Choices remembered · Other courses pause here",
              "按需勾选 · 自动记忆 · 其他课程暂停查询",
            )}
          </p>
          <div className="m-[9px_0] flex flex-wrap items-center gap-[7px]">
            <button
              type="button"
              className="inline-flex min-h-7.5 items-center justify-center gap-[5px] rounded-[5px] border border-border bg-card p-[4px_8px] text-meta text-secondary-foreground disabled:cursor-default disabled:opacity-[0.45]"
              onClick={() =>
                onSelect(course.sections.map((section) => section.classNumber))
              }
            >
              {text(locale, "Select all", "全选")}
            </button>
            <button
              type="button"
              className="inline-flex min-h-7.5 items-center justify-center gap-[5px] rounded-[5px] border border-border bg-card p-[4px_8px] text-meta text-secondary-foreground disabled:cursor-default disabled:opacity-[0.45]"
              onClick={() => onSelect([])}
            >
              {text(locale, "Clear", "清空")}
            </button>
            <span className="[flex:1_1_150px] text-meta text-muted-foreground">
              {text(
                locale,
                `${selectedCount} selected · ${intervalSeconds}s minimum between rounds`,
                `已选 ${selectedCount} 个 · 每轮至少间隔 ${intervalSeconds} 秒`,
              )}
            </span>
            {running ? (
              <button
                type="button"
                className="ui-components-catalog-seat-watch-panel-primary inline-flex min-h-7.5 items-center justify-center gap-[5px] rounded-[5px] border border-primary bg-primary p-[4px_8px] text-meta text-white disabled:cursor-default disabled:opacity-[0.45]"
                onClick={onStop}
              >
                <Iconify iconify="lucide:square" size={12} aria-hidden="true" />
                {text(locale, "Stop watch", "停止监控")}
              </button>
            ) : (
              <button
                type="button"
                disabled={!selectedCount}
                className="ui-components-catalog-seat-watch-panel-primary inline-flex min-h-7.5 items-center justify-center gap-[5px] rounded-[5px] border border-primary bg-primary p-[4px_8px] text-meta text-white disabled:cursor-default disabled:opacity-[0.45]"
                onClick={async () => {
                  if (
                    selectedCount > LARGE_WATCH_SELECTION &&
                    !(await requestConfirmation(
                      text(
                        locale,
                        `You selected ${selectedCount} sections. This creates repeated official requests; please select only what you need. Start watching all selected sections?`,
                        `你已选中 ${selectedCount} 个班次，会持续向官方发送查询。建议仅按需选择。确定监控全部已选班次吗？`,
                      ),
                    ))
                  )
                    return;
                  onStart();
                }}
              >
                <Iconify iconify="lucide:play" size={12} aria-hidden="true" />
                {text(locale, "Start watch", "开始监控")}
              </button>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
