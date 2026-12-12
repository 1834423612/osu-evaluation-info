import Link from "next/link";
import { OtpInput } from "@/components/account/otp-input";
import { DraftForm } from "@/components/forms/draft-guard";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";

export function CodeEntry({
  locale,
  transfer = false,
  code,
  busy,
  onCode,
  onSubmit,
}: {
  locale: Locale;
  transfer?: boolean;
  code: string;
  busy: boolean;
  onCode: (next: string) => void;
  onSubmit: () => void;
}) {
  return (
    <section className="min-w-0">
      <h2 className="text-section-title font-semibold">
        {transfer
          ? text(locale, "Receive a transfer", "接收转存")
          : text(locale, "Public share code", "公开分享码")}
      </h2>
      <p className="mt-1.5 max-w-prose text-control leading-relaxed text-muted-foreground">
        {transfer
          ? text(
              locale,
              "Enter the code shown on the sending device. No file or account needed.",
              "输入发送设备上的配对码，无需文件或账号。",
            )
          : text(
              locale,
              "Enter the six digits from the sender. Codes last up to 24 hours.",
              "输入分享人提供的六位数字，分享码最长有效 24 小时。",
            )}
      </p>
      <DraftForm
        className="mt-6 grid max-w-sm gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && code.length === 6) onSubmit();
        }}
        onPasteCapture={(event) => {
          const normalized = event.clipboardData
            .getData("text")
            .trim()
            .replace(/[\s-]/g, "");
          if (!busy && /^\d{6}$/.test(normalized)) {
            event.preventDefault();
            onCode(normalized);
          }
        }}
      >
        <div className="relative [&_input]:cursor-text [&_input+div]:gap-2.5 [&_input+div>span]:rounded-none [&_input+div>span]:border-0 [&_input+div>span]:border-b-2 [&_input+div>span]:border-[#867788] [&_input+div>span]:bg-transparent [&_input+div>span]:text-page-title [&_input+div>span]:shadow-none [&_input+div>span:nth-child(3)]:mr-1 [&_input+div>span:nth-child(4)]:ml-1 [&_input:focus+div>span[data-active=true]]:border-primary [&_input:focus+div>span[data-active=true]]:bg-accent [&_input:focus+div>span[data-selected=true]]:bg-[#ffe5e9]">
          <OtpInput
            value={code}
            onChange={onCode}
            disabled={busy}
            labelClassName="w-fit cursor-text text-control font-medium"
            label={
              transfer
                ? text(locale, "Pairing code", "配对码")
                : text(locale, "Share code", "分享码")
            }
          />
          <span
            className="pointer-events-none absolute top-0 right-0 flex items-center gap-1 text-meta text-muted-foreground"
            aria-hidden="true"
          >
            <Iconify iconify="lucide:pencil" size={13} />
            {text(locale, "Type or paste", "输入或粘贴")}
          </span>
        </div>
        <Button className="min-h-11" disabled={busy || code.length !== 6}>
          {transfer
            ? text(locale, "Request transfer", "请求接收")
            : text(locale, "Open collection", "打开清单")}
          <Iconify
            iconify={busy ? "lucide:loader-circle" : "lucide:arrow-right"}
            className={busy ? "motion-safe:animate-spin" : undefined}
            size={16}
          />
        </Button>
      </DraftForm>
      <Link
        href={transfer ? "/share" : "/transfer"}
        className="mt-3 inline-flex min-h-10 items-center gap-1.5 text-meta font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
      >
        <Iconify
          iconify={transfer ? "lucide:library" : "lucide:arrow-right-left"}
          size={14}
        />
        {transfer
          ? text(locale, "Open a public share code", "打开公开分享码")
          : text(locale, "Use a device pairing code", "使用设备配对码")}
      </Link>
    </section>
  );
}
