"use client";
import { useEffect, useRef } from "react";
import { toggleSelection } from "@/lib/saved/selection";
import { cn } from "@/lib/utils";
export function SelectionCheckbox({
  keys,
  selected,
  onChange,
  label,
  disabled = false,
  className,
  inputClassName,
}: {
  keys: string[];
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
  label: string;
  disabled?: boolean;
  className?: string;
  inputClassName?: string;
}) {
  const ref = useRef<HTMLInputElement>(null),
    count = keys.filter((key) => selected.has(key)).length;
  useEffect(() => {
    if (ref.current)
      ref.current.indeterminate = count > 0 && count < keys.length;
  }, [count, keys.length]);
  // Existing callers provide the adjacent preview action as a separate slot.
  return (
    <label
      className={cn(
        "flex min-w-0 [flex:1] cursor-pointer items-center gap-3 [&_+_a]:inline-flex [&_+_a]:min-h-11 [&_+_a]:min-w-11 [&_+_a]:[flex:0_0_auto] [&_+_a]:items-center [&_+_a]:justify-center [&_+_a]:p-2.5",
        className,
      )}
    >
      <input
        ref={ref}
        className={cn(
          "h-4.5 w-4.5 shrink-0 [accent-color:var(--primary,_#ba0c2f)]",
          inputClassName,
        )}
        type="checkbox"
        disabled={disabled || !keys.length}
        checked={keys.length > 0 && count === keys.length}
        onChange={() => onChange(toggleSelection(selected, keys))}
      />
      {label}
    </label>
  );
}
