import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
/** Shared heading semantics and spacing for every task page. */
export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "page-header mb-5 flex flex-wrap items-center justify-between gap-x-5 gap-y-3 sm:mb-6",
        className,
      )}
    >
      <div className="max-w-[72ch] min-w-0">
        <h1 className="text-page-title font-semibold tracking-tight">
          {title}
        </h1>
        {description ? (
          <p className="mt-1 mb-0 text-control text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2 self-center">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
export function SectionHeading({
  children,
  actions,
  className,
}: {
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "section-heading mb-3 flex items-center justify-between gap-3 text-section-title font-semibold",
        className,
      )}
    >
      <h2 className="m-0 text-section-title">{children}</h2>
      {actions}
    </div>
  );
}
