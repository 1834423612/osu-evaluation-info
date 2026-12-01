import { cloneElement, type ReactElement } from "react";
import { cn } from "@/lib/utils";

/** Keep the Radix list as the scroll container and preserve its ARIA role and refs. */
export function CategoryStrip({
  children,
}: {
  children: ReactElement<{ className?: string }>;
}) {
  return cloneElement(children, {
    className: cn(
      children.props.className,
      "flex w-fit min-w-0 max-w-full flex-nowrap items-center justify-start gap-1 overflow-x-auto overscroll-x-contain p-1 [scrollbar-width:thin] [&>button]:flex-none [&>button]:whitespace-nowrap [&>button]:min-h-9 [&>button]:max-w-full [&>button]:gap-1.5 [&>button]:px-2.5 max-sm:[&>button]:text-[0.8125rem]",
    ),
  });
}
