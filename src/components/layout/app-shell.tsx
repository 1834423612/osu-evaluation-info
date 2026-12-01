import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** The page's primary landmark and responsive reading/workspace measure. */
export function AppShell({
  children,
  className,
  width = "workspace",
  ...props
}: ComponentProps<"main"> & { width?: "workspace" | "form" | "reading" }) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className={cn(
        "page-shell mx-auto w-full min-w-0 flex-1 px-4 pt-5 pb-10 sm:px-6 sm:pt-7 xl:px-8 2xl:px-10",
        width === "workspace" && "max-w-[1480px]",
        width === "form" && "max-w-5xl",
        width === "reading" && "max-w-4xl",
        className,
      )}
      {...props}
    >
      {children}
    </main>
  );
}
