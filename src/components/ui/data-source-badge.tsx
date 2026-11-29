import type { ReactNode } from "react";
export function DataSourceBadge({
  source,
  children,
}: {
  source: "official" | "unofficial" | "sync";
  children: ReactNode;
}) {
  return (
    <span
      className="filter-match-count inline-flex [flex:0_0_auto] items-center gap-[5px] rounded-[5px] p-[4px_7px] text-meta leading-[1.5] font-semibold whitespace-nowrap text-muted-foreground [background:var(--subtle-surface)] [border:1px_solid_var(--line)] [&_>_svg]:h-3.5 [&_>_svg]:w-3.5 [&_>_svg]:[flex:0_0_auto] [&[data-source='official']]:[border-color:#bde6ce] [&[data-source='official']]:[color:#08704a] [&[data-source='official']]:[background:#e4f6ec] [&[data-source='unofficial']]:[border-color:#e0b4b9] [&[data-source='unofficial']]:[color:#b12f43] [&[data-source='unofficial']]:[background:#f8e7e9] [@media_(max-width:_520px)]:text-meta"
      data-source={source}
    >
      {children}
    </span>
  );
}
