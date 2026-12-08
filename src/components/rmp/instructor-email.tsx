"use client";
import { useState } from "react";
import { Toggle } from "@/components/ui/toggle";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";

export function InstructorEmail({
  locale,
  username,
}: {
  locale: Locale;
  username: string;
}) {
  const [visible, setVisible] = useState(false);
  const [status, setStatus] = useState<"copied" | "error" | null>(null);
  const email = username + "@osu.edu";
  const label = text(locale, "Copy OSU email", "复制 OSU 邮箱");
  const message =
    status === "copied"
      ? text(locale, "Email copied", "邮箱已复制")
      : status === "error"
        ? text(locale, "Select the address to copy it.", "可选中邮箱地址复制。")
        : "";
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1 align-middle">
      <Toggle
        variant="outline"
        size="sm"
        className="min-h-7 max-w-full min-w-0 gap-1 px-2 text-meta max-sm:min-h-7"
        data-analytics-action="instructor_email_reveal"
        pressed={visible}
        aria-label={
          visible
            ? text(locale, "Hide OSU email", "隐藏 OSU 邮箱")
            : text(locale, "Show OSU email", "显示 OSU 邮箱")
        }
        onPressedChange={(value) => {
          setVisible(value);
          setStatus(null);
        }}
      >
        <Iconify className="size-3.5" iconify="lucide:mail" />
        <span className="min-w-0 wrap-anywhere select-text">
          {visible ? email : text(locale, "Show OSU email", "显示 OSU 邮箱")}
        </span>
      </Toggle>
      {visible && (
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          className="size-7"
          data-analytics-action="instructor_email_copy"
          aria-label={label}
          title={status === "copied" ? message : label}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(email);
              setStatus("copied");
            } catch {
              setStatus("error");
            }
          }}
        >
          <Iconify
            className="size-3.5"
            iconify={status === "copied" ? "lucide:check" : "lucide:copy"}
          />
        </Button>
      )}
      <span
        role="status"
        className={
          status === "error" ? "text-meta text-muted-foreground" : "sr-only"
        }
      >
        {message}
      </span>
    </span>
  );
}
