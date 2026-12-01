"use client";

import type { Ref } from "react";
import { Input } from "@/components/ui/input";
import { text, type Locale } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { copyLink } from "@/lib/saved/share-links";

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
