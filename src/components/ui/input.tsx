import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const fieldSurface =
  "w-full min-w-0 rounded-md border border-[#968b86] bg-white text-control text-foreground transition-[border-color,box-shadow] placeholder:text-[#766c72] hover:border-[#786774] focus:border-primary focus-visible:outline-2 focus-visible:outline-ring/35 focus-visible:outline-offset-1 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60 aria-invalid:border-destructive read-only:bg-muted read-only:text-muted-foreground max-sm:text-body";
const fieldSize = "min-h-11 px-3 py-2 max-sm:px-2.5";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input {...props} className={cn(fieldSurface, fieldSize, className)} />
  );
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea {...props} className={cn(fieldSurface, fieldSize, className)} />
  );
}
