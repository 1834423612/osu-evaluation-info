"use client";

import type { Ref } from "react";
import { Input } from "@/components/ui/input";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { copyLink } from "@/lib/saved/share-links";

/** The pencil and field surface remain visible when the title is prefilled. */
export function ShareNameField({
  label,
  disabled,
  maxLength,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  disabled?: boolean;
  maxLength: number;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid min-w-0 cursor-text gap-1.5 text-control font-medium">
      <span className="inline-flex items-center gap-1.5 text-control text-foreground">
        <Iconify iconify="lucide:pencil" className="text-primary" size={14} />
        {label}
      </span>
      <Input
        value={value}
        className="rounded-none border-x-0 border-t-0 border-b-2 border-[#837589] bg-[#f2eee9] font-normal hover:border-foreground focus:border-primary focus-visible:outline-primary"
        maxLength={maxLength}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
export function ShareLinkField({
  ref,
  value,
  label,
}: {
  ref: Ref<HTMLInputElement>;
  value: string;
  label: string;
}) {
  return (
    <Input
      className="rounded-none border-x-0 border-t-0 px-1.5 font-mono text-meta read-only:bg-muted/50 read-only:text-foreground"
      ref={ref}
      value={value}
      readOnly
      aria-label={label}
      data-telemetry-private
      onFocus={(event) => event.currentTarget.select()}
    />
  );
}

/** Only copy the URL actually revealed by this user action, including its capability fragment. */
export async function copyShareField(
  field: HTMLInputElement | null,
  locale: Locale,
) {
  if (!field?.isConnected || !field.value) return false;
  const value = field.value;
  const copied = await copyLink(value);
  if (field.isConnected && field.value === value)
    notify(
      copied
        ? text(locale, "Link copied", "链接已复制")
        : text(
            locale,
            "Select the link and copy it manually.",
            "请选择链接后手动复制。",
          ),
      copied ? "success" : "info",
    );
  return copied;
}
