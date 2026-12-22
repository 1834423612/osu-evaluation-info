"use client";

import type { ComponentProps } from "react";
import { Checkbox as CheckboxPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";
import { Iconify } from "@/components/ui/icons";

type Props = Omit<
  ComponentProps<typeof CheckboxPrimitive.Root>,
  "onCheckedChange" | "checked"
> & {
  checked: boolean | "indeterminate";
  onCheckedChange: (checked: boolean) => void;
};

export function Checkbox({ className, onCheckedChange, ...props }: Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-[4px] border border-muted-foreground bg-card text-primary-foreground transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary",
        className,
      )}
      onCheckedChange={(state) => onCheckedChange(state === true)}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="flex items-center justify-center">
        <Iconify
          iconify={
            props.checked === "indeterminate" ? "lucide:minus" : "lucide:check"
          }
          size={14}
          aria-hidden="true"
        />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}
