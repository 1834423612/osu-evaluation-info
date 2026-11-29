"use client";
import { useId, useRef, useEffect } from "react";
export function OtpInput({
  value,
  onChange,
  label,
  disabled = false,
  autoFocus = false,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus && !disabled) input.current?.focus();
  }, [autoFocus, disabled]);
  return (
    <div className="grid gap-2.5 [&_>_label]:text-meta">
      <label htmlFor={id}>{label}</label>
      <div
        className="relative [&_>_div]:grid [&_>_div]:grid-cols-[repeat(6,_minmax(0,_1fr))] [&_>_div]:gap-2 [&_input]:absolute [&_input]:[inset:0] [&_input]:z-[1] [&_input]:h-full [&_input]:w-full [&_input]:text-body [&_input]:text-transparent [&_input]:[caret-color:transparent] [&_input]:opacity-[0.01] [&_span]:grid [&_span]:h-12.5 [&_span]:[place-items:center] [&_span]:rounded-[9px] [&_span]:text-section-title [&_span]:font-semibold [&_span]:tabular-nums [&_span]:[background:var(--subtle-surface)] [&_span]:[border:1px_solid_var(--line)] [&_span]:[transition:border-color_180ms,_box-shadow_180ms] [&:focus-within_span[data-active='true']]:border-primary [&:focus-within_span[data-active='true']]:bg-card [&:focus-within_span[data-active='true']]:[box-shadow:0_0_0_3px_var(--accent-soft)] [&[data-complete='true']_span]:[border-color:var(--accent-border)] [@media_(prefers-reduced-motion:_reduce)]:[&_span]:[transition:none]"
        data-complete={value.length === 6}
      >
        <input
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
        <div aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} data-active={i === Math.min(value.length, 5)}>
              {value[i] ?? ""}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
