import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const fieldSurface =
  "w-full min-w-0 rounded-lg border border-input bg-card text-control text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 disabled:opacity-60";
const fieldSize =
  "min-h-10.5 px-3 py-[9px] max-sm:min-h-9 max-sm:px-2.5 max-sm:py-1.5";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input {...props} className={cn(fieldSurface, fieldSize, className)} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea {...props} className={cn(fieldSurface, fieldSize, className)} />
  );
}
