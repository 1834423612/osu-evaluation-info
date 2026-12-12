import { text, type Locale } from "@/lib/i18n";

/** The sweep follows actual checks; an unavailable probe still counts as attempted. */
export function ProbeMonitor({
  locale,
  completed,
  total,
  read,
  running,
  attempted,
}: {
  locale: Locale;
  completed: number;
  total: number;
  read: number;
  running: boolean;
  attempted: boolean;
}) {
  const percent = total ? Math.min(100, (100 * completed) / total) : 0;
  const t = (en: string, cn: string) => text(locale, en, cn);
  return (
    <div className="relative isolate flex min-h-28 items-center justify-between gap-3 overflow-hidden bg-[#2d273b] px-5 py-4 text-[#fffaf3]">
      <div className="min-w-0">
        <p className="text-control font-semibold text-[#a4e6ce]">
          {running
            ? t("Checking…", "检测中…")
            : attempted
              ? t("Checked", "已检测")
              : t("Ready to check", "待检测")}
        </p>
        <div
          className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums"
          aria-live="off"
        >
          <strong className="text-[30px] leading-none font-semibold">
            {completed}
          </strong>
          <span className="text-control text-[#ded6e4]">/ {total}</span>
        </div>
        <p role="status" className="mt-1.5 text-meta leading-5 text-[#f4ede5]">
          {read} {t("read", "项已读取")}
        </p>
      </div>
      <svg
        viewBox="0 0 120 104"
        className="w-28 max-w-[46%] shrink-0"
        aria-hidden="true"
        fill="none"
      >
        <circle
          cx="60"
          cy="52"
          r="46"
          stroke="#887994"
          strokeDasharray="1 5"
          pathLength="144"
          strokeWidth="4"
        />
        <circle cx="60" cy="52" r="39" stroke="#51475e" strokeWidth="4" />
        <circle
          cx="60"
          cy="52"
          r="39"
          stroke="#93dec6"
          strokeWidth="4"
          strokeLinecap="round"
          transform="rotate(-90 60 52)"
          pathLength="100"
          strokeDasharray={percent + " 100"}
          className="motion-safe:transition-[stroke-dasharray]"
        />
        <path d="M60 21v62M29 52h62M38 30l44 44m0-44L38 74" stroke="#544b63" />
        <circle cx="60" cy="52" r="24" stroke="#72637a" />
        <path
          d="M2 54h32l7-9 10 15 10-32 10 46 8-20h39"
          stroke="#ffda8b"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <circle
          cx="61"
          cy="28"
          r="4.5"
          fill="#f85d6c"
          stroke="#2d273b"
          strokeWidth="1.5"
        />
        <circle cx="97" cy="19" r="2" fill="#a5e5d1" />
        <path d="M13 74v9M8.5 78.5h9" stroke="#a5e5d1" strokeWidth="2" />
      </svg>
      <progress
        className="sr-only"
        value={completed}
        max={Math.max(total, completed, 1)}
        aria-label={t("Checks completed", "已完成检测项")}
      />
    </div>
  );
}
