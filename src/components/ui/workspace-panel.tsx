import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A single content surface. The page places it in the relevant grid or stack. */
export function WorkspacePanel({
  className,
  ...props
}: ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "mb-6 min-w-0 border-t border-border py-4 sm:py-5 [&>h2]:mb-3 [&>h2]:flex [&>h2]:items-center [&>h2]:gap-2",
        className,
      )}
      {...props}
    />
  );
}
export function FilterBar({ className, ...props }: ComponentProps<"form">) {
  return (
    <form
      className={cn(
        "grid items-end gap-2 rounded-lg border border-border bg-card p-2 sm:gap-3 sm:p-4 [&_input]:min-h-10 [&_input]:w-full [&_input]:min-w-0 [&_input]:rounded-md [&_input]:border [&_input]:border-border [&_input]:bg-card [&_input]:px-3 [&>label]:grid [&>label]:min-w-0 [&>label]:gap-1 [&>label]:text-control",
        className,
      )}
      {...props}
    />
  );
}
export function StateNotice({
  children,
  tone = "status",
  className,
  ...props
}: ComponentProps<"p"> & { tone?: "status" | "error" }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "my-2 border-l-[3px] border-[#b39260] bg-[#f7f1e6] px-3 py-2.5 text-control leading-relaxed wrap-anywhere",
        tone === "error" && "border-destructive bg-accent text-destructive",
        className,
      )}
      {...props}
    >
      {children}
    </p>
  );
}
export function Stat({
  label,
  value,
  unit,
}: {
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
}) {
  return (
    <div className="d-stat min-w-0 gap-1 px-3 py-2.5">
      <dt className="d-stat-title text-meta whitespace-normal text-muted-foreground">
        {label}
      </dt>
      <dd className="d-stat-value m-0 text-section-title font-semibold wrap-anywhere whitespace-normal tabular-nums">
        {value}
        {unit && (
          <small className="ml-0.5 text-meta font-normal text-muted-foreground">
            {unit}
          </small>
        )}
      </dd>
    </div>
  );
}
