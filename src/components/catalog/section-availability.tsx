import { Iconify } from "@/components/ui/icons";
import type { CatalogSection } from "@/lib/catalog/types";
import { text, type Locale } from "@/lib/i18n";
export function SectionAvailabilityView({
  section,
  locale,
  onRefresh,
}: {
  section: CatalogSection;
  locale: Locale;
  onRefresh?: () => void;
}) {
  const data = section.availability;
  const busy =
    section.availabilityState === "queued" ||
    section.availabilityState === "loading";
  const failed = section.availabilityState === "error";
  const waiting = data && /wait/i.test(data.enrollmentStatus);
  const open = data?.isOpen === true;
  const closed =
    data?.isOpen === false || /closed|full/i.test(data?.enrollmentStatus ?? "");
  const kind = waiting
    ? "waitlist"
    : open
      ? "open"
      : closed
        ? "closed"
        : "unknown";
  const number = (value: number | null | undefined) =>
    value === null || value === undefined
      ? "—"
      : value.toLocaleString(locale === "zh" ? "zh-CN" : "en-US");
  const waitRemaining =
    data?.waitlistCapacity !== null && data?.waitlistTotal !== null && data
      ? Math.max(0, data.waitlistCapacity - data.waitlistTotal)
      : null;
  return (
    <div
      className="w-full min-w-0 tabular-nums max-[380px]:grid-cols-[minmax(0,_1fr)_minmax(0,_1fr)] max-[380px]:items-start max-[380px]:gap-x-3 max-[380px]:data-[has-seats]:grid"
      data-section-availability={section.classNumber}
      data-has-seats={data ? "" : undefined}
    >
      <div className="flex items-center justify-between gap-[5px] max-[380px]:col-[1] max-[380px]:row-[1]">
        <span
          className="rounded-[4px] bg-secondary p-[2px_5px] text-meta font-semibold text-muted-foreground [&[data-tone='closed']]:[color:#b62642] [&[data-tone='closed']]:[background:#ffe6e9] [&[data-tone='open']]:[color:#087348] [&[data-tone='open']]:[background:#def5ea] [&[data-tone='waitlist']]:[color:#805c1b] [&[data-tone='waitlist']]:[background:#fff0cd]"
          data-tone={data && !failed ? kind : "unknown"}
        >
          {failed && data ? text(locale, "Last: ", "上次：") : ""}
          {data
            ? waiting
              ? text(locale, "Waitlist", "候补")
              : open
                ? text(locale, "Open", "可选")
                : closed
                  ? text(locale, "Closed", "不可选")
                  : data.enrollmentStatus ||
                    text(locale, "Status not reported", "状态未返回")
            : busy
              ? text(locale, "Checking…", "查询中…")
              : failed
                ? text(locale, "Check failed", "查询失败")
                : text(locale, "Not checked", "待查询")}
        </span>
        {onRefresh ? (
          <button
            type="button"
            disabled={busy}
            onClick={onRefresh}
            aria-label={text(
              locale,
              `Check seats for section ${section.section}`,
              `查询班次 ${section.section} 空位`,
            )}
            title={text(locale, "Refresh this section", "刷新此班次")}
            className="inline-grid min-h-6 min-w-6 [place-items:center] rounded-[4px] text-muted-foreground [&:hover]:bg-accent [&:hover]:text-primary"
          >
            {busy ? (
              <Iconify
                iconify="lucide:loader-circle"
                size={12}
                className="pointer-events-none [animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
                aria-hidden="true"
              />
            ) : (
              <Iconify
                className="pointer-events-none"
                iconify="lucide:refresh-cw"
                size={12}
                aria-hidden="true"
              />
            )}
          </button>
        ) : null}
      </div>
      {data ? (
        <>
          <div
            className="grid grid-cols-[1fr_1.3fr] gap-[7px] p-[4px_0] max-[380px]:col-[2] max-[380px]:row-[1_/_3] max-[380px]:p-0 [@media_(prefers-reduced-motion:_no-preference)]:[animation:ui-components-catalog-section-availability-seat-update_900ms_ease-out]"
            key={data.fetchedAt}
          >
            <span className="min-w-0">
              <small className="block text-meta text-muted-foreground">
                {text(locale, "Available", "剩余可用")}
              </small>
              <strong
                className="text-control text-foreground [&[data-positive='true']]:[color:#087348]"
                data-positive={
                  !failed &&
                  Boolean(data.availableSeats && data.availableSeats > 0)
                }
              >
                {number(data.availableSeats)}
              </strong>
            </span>
            <span className="min-w-0">
              <small className="block text-meta text-muted-foreground">
                {text(locale, "Enrolled / cap", "已选／容量")}
              </small>
              <strong className="text-control text-foreground">
                {number(data.enrollmentTotal)}
                <i className="text-meta font-normal text-muted-foreground [font-style:normal]">
                  {" "}
                  / {number(data.enrollmentCapacity)}
                </i>
              </strong>
            </span>
          </div>
          <div className="filter-match-count flex flex-wrap gap-[3px_6px] text-meta leading-[1.5] text-muted-foreground max-[380px]:col-[1] max-[380px]:row-[2]">
            {data.waitlistCapacity === 0 && !data.waitlistTotal ? (
              text(locale, "No waitlist", "不设候补")
            ) : data.waitlistCapacity === null &&
              data.waitlistTotal === null ? (
              text(locale, "Waitlist not reported", "候补信息未返回")
            ) : (
              <>
                {text(locale, "Waitlist", "候补")} {number(data.waitlistTotal)}{" "}
                / {number(data.waitlistCapacity)}{" "}
                {waitRemaining !== null ? (
                  <span className="[color:#805c1b]">
                    {text(
                      locale,
                      `${number(waitRemaining)} left`,
                      `余 ${number(waitRemaining)}`,
                    )}
                  </span>
                ) : null}
              </>
            )}
          </div>
          <time
            dateTime={data.fetchedAt}
            className="faculty-insight-note filter-match-count mt-[3px] block text-meta leading-[1.5] text-muted-foreground max-[380px]:col-[1_/_-1] max-[380px]:row-[3] [&[data-error='true']]:[color:#b62642]"
            data-error={failed}
          >
            {failed
              ? text(locale, "Refresh failed · last read ", "刷新失败 · 上次 ")
              : busy
                ? text(locale, "Refreshing · last read ", "刷新中 · 上次 ")
                : ""}
            {new Date(data.fetchedAt).toLocaleTimeString(
              locale === "zh" ? "zh-CN" : "en-US",
              { hour: "2-digit", minute: "2-digit", second: "2-digit" },
            )}
          </time>
        </>
      ) : null}
    </div>
  );
}
