import type { ReactNode } from "react";
import { SceneMascot } from "./scene-mascot";
export function EmptyResult({
  children,
  size = 48,
  layout = "inline",
}: {
  children: ReactNode;
  size?: number;
  layout?: "inline" | "stack";
}) {
  return (
    <div
      className="filter-match-count flex items-center justify-center gap-2.5 p-[12px_8px] text-meta leading-[1.7] text-muted-foreground [&_>_:first-child]:shrink-0 [&_>_div]:min-w-0 [&_>_div]:wrap-anywhere [&_p]:m-[3px_0] [&[data-layout='stack']]:flex-col [&[data-layout='stack']]:gap-2 [&[data-layout='stack']]:p-[24px_16px] [&[data-layout='stack']]:text-center [&[data-layout='stack']_>_div]:max-w-100"
      role="status"
      data-empty-result
      data-layout={layout}
    >
      <SceneMascot scene="no-results" size={size} />
      <div>{children}</div>
    </div>
  );
}
