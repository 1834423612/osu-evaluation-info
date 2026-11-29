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
        "page-header mb-7 flex flex-wrap items-start justify-between gap-5",
        className,
      )}
    >
      <div className="max-w-[72ch] min-w-0">
        <h1 className="text-page-title font-semibold max-sm:text-[1.75rem]">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 mb-0 text-control text-muted-foreground">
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
