"use client";

import type { Ref } from "react";
import { Input } from "@/components/ui/input";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { copyLink } from "@/lib/saved/share-links";
import type { ShareIntent } from "@/lib/user-data/share-intent";
import { authenticatedAccount } from "@/lib/saved/scope";
import {
  publicationFetch,
  publicationScope,
} from "@/lib/user-data/publication-fetch";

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

/** Authorize each explicit redistribution against its current audience.
 * Receipt fields never include URLs, capabilities, clipboard text or titles. */
export async function confirmShareAction(locale: Locale, intent: ShareIntent) {
  const owner = authenticatedAccount();
  try {
    const response = await publicationFetch("/api/share-actions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Waho-Publication-Scope": publicationScope(owner),
      },
      body: JSON.stringify(intent),
      signal: AbortSignal.timeout(7000),
    });
    if (
      response.ok &&
      (await response.json()).ok === true &&
      owner === authenticatedAccount()
    )
      return true;
  } catch {}
  notify(
    text(
      locale,
      "Could not verify the share. Refresh the link and try again.",
      "无法确认分享权限，请刷新链接后重试。",
    ),
    "error",
  );
  return false;
}

type CopyTarget = Omit<ShareIntent, "channel">;
type Source =
  | HTMLInputElement
  | null
  | { trigger: HTMLElement; reveal: () => HTMLInputElement | null };
const pendingCopies = new WeakSet<HTMLElement>();

/** Use 'issued' only for the immediate, automatic copy following an
 * already audited issuance. Later clicks need a fresh access check. */
export async function copyShareField(
  source: Source,
  locale: Locale,
  authorization: CopyTarget | "issued",
) {
  const lazy = source && "reveal" in source ? source : null;
  const trigger = source && "trigger" in source ? source.trigger : source;
  if (!trigger?.isConnected || pendingCopies.has(trigger)) return false;
  const original = source && "value" in source ? source.value : null;
  pendingCopies.add(trigger);
  try {
    if (
      authorization !== "issued" &&
      !(await confirmShareAction(locale, {
        ...authorization,
        channel: "copy-link",
      }))
    )
      return false;
    if (!trigger.isConnected) return false;
    const field = lazy ? lazy.reveal() : (source as HTMLInputElement | null);
    if (
      !field?.isConnected ||
      !field.value ||
      (!lazy && original !== field.value)
    )
      return false;
    return await writeField(field, locale);
  } finally {
    pendingCopies.delete(trigger);
  }
}

async function writeField(field: HTMLInputElement, locale: Locale) {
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
