"use client";
import { useId, useRef, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
export function OtpInput({
  value,
  onChange,
  label,
  disabled = false,
  autoFocus = false,
  labelClassName,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  disabled?: boolean;
  autoFocus?: boolean;
  labelClassName?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [selection, setSelection] = useState({
    start: value.length,
    end: value.length,
  });
  function syncSelection(el: HTMLInputElement) {
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    setSelection((current) =>
      current.start === start && current.end === end ? current : { start, end },
    );
  }
  useEffect(() => {
    if (autoFocus && !disabled) input.current?.focus();
  }, [autoFocus, disabled]);
  return (
    <div className="grid gap-2.5">
      <label className={cn("text-meta", labelClassName)} htmlFor={id}>
        {label}
      </label>
      <div
        className="group/otp-input relative"
        data-complete={value.length === 6}
      >
        <input
          className="absolute inset-0 z-1 h-full w-full cursor-text text-body text-transparent caret-transparent opacity-[0.01]"
          ref={input}
          id={id}
          aria-label={label}
          value={value}
          onFocus={(event) => syncSelection(event.currentTarget)}
          onSelect={(event) => syncSelection(event.currentTarget)}
          onClick={(event) => {
            // One native input retains paste, autofill and keyboard selection.
            // Hit-test the displayed cells, since the glyphs under them are hidden.
            if (event.detail !== 1) return;
            const field = event.currentTarget;
            const slots = field.nextElementSibling?.children;
            if (!slots?.length) return;
            let index = 0;
            for (const cell of slots) {
              const box = cell.getBoundingClientRect();
              if (event.clientX <= box.right) break;
              index++;
            }
            const start = Math.min(index, 5, field.value.length);
            field.setSelectionRange(
              start,
              Math.min(start + 1, field.value.length),
            );
            syncSelection(field);
          }}
          onKeyDown={(event) => {
            const field = event.currentTarget;
            const start = field.selectionStart;
            if (
              field.value.length === 6 &&
              start !== null &&
              start === field.selectionEnd &&
              start < 6 &&
              !event.metaKey &&
              !event.ctrlKey &&
              !event.altKey &&
              !event.nativeEvent.isComposing &&
              /^[0-9]$/.test(event.key)
            )
              field.setSelectionRange(start, start + 1);
          }}
          onChange={(event) => {
            const field = event.currentTarget;
            onChange(field.value.replace(/\D/g, "").slice(0, 6));
            syncSelection(field);
          }}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          disabled={disabled}
        />
        <div className="grid grid-cols-6 gap-2" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <span
              className="grid h-12.5 place-items-center rounded-[9px] border border-[#968b86] bg-white text-section-title font-semibold tabular-nums transition-[border-color,box-shadow] duration-180 ease-[ease] group-focus-within/otp-input:data-[active=true]:border-primary group-focus-within/otp-input:data-[active=true]:bg-card group-focus-within/otp-input:data-[active=true]:shadow-[0_0_0_3px_var(--accent-soft)] group-focus-within/otp-input:data-[selected=true]:bg-[#ffe5e9] group-focus-within/otp-input:data-[selected=true]:text-primary motion-reduce:transition-none"
              key={i}
              data-active={
                selection.start === selection.end
                  ? i === Math.min(selection.start, value.length, 5)
                  : i >= selection.start && i < selection.end
              }
              data-selected={i >= selection.start && i < selection.end}
            >
              {value[i] ?? ""}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
