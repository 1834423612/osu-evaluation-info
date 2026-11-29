"use client";
import { useId, useRef, useEffect } from "react";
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
          className="absolute inset-0 z-1 h-full w-full text-body text-transparent caret-transparent opacity-[0.01]"
          ref={input}
          id={id}
          aria-label={label}
          value={value}
          onChange={(e) =>
            onChange(e.target.value.replace(/\D/g, "").slice(0, 6))
          }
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
              className="grid h-12.5 place-items-center rounded-[9px] border border-border bg-[var(--subtle-surface)] text-section-title font-semibold tabular-nums transition-[border-color,box-shadow] duration-180 ease-[ease] group-data-[complete=true]/otp-input:border-[var(--accent-border)] group-focus-within/otp-input:data-[active=true]:border-primary group-focus-within/otp-input:data-[active=true]:bg-card group-focus-within/otp-input:data-[active=true]:shadow-[0_0_0_3px_var(--accent-soft)] motion-reduce:transition-none"
              key={i}
              data-active={i === Math.min(value.length, 5)}
            >
              {value[i] ?? ""}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
