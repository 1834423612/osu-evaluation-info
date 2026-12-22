import { useRef } from "react";
import { PublicationNotice } from "@/components/user-data/publication-notice";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import {
  ShareLinkField,
  copyShareField,
  confirmShareAction,
} from "@/components/sharing/share-link-field";
import { text, type Locale } from "@/lib/i18n";

export function CalendarSubscription({
  id,
  token,
  locale,
  otherClients = false,
  systemLabel,
  intentProof,
  onCopy = (input) =>
    copyShareField(input, locale, { resource: "calendar", id, intentProof }),
}: {
  id: string;
  token: string;
  locale: Locale;
  otherClients?: boolean;
  systemLabel?: string;
  intentProof?: string;
  onCopy?: (input: HTMLInputElement | null) => Promise<unknown>;
}) {
  const field = useRef<HTMLInputElement>(null);
  const url = new URL("/api/calendar/feed.ics", window.location.origin);
  url.search = new URLSearchParams({ id, key: token }).toString();
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <div className="grid min-w-0 gap-2" data-telemetry-private>
      <label className="grid gap-1 text-control font-medium">
        {t("Subscription URL", "订阅地址")}
        <ShareLinkField
          ref={field}
          value={url.href}
          label={t("Subscription URL", "订阅地址")}
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => void onCopy(field.current)}
        >
          <Iconify iconify="lucide:copy" size={14} />
          {t("Copy subscription URL", "复制订阅地址")}
        </Button>
        <Button asChild variant="outline" size="sm">
          <a
            href="https://calendar.google.com/calendar/u/0/r/settings/addbyurl"
            target="_blank"
            rel="noreferrer"
            onClick={() => void onCopy(field.current)}
          >
            Google Calendar <Iconify iconify="lucide:external-link" size={14} />
          </a>
        </Button>
        {otherClients && (
          <>
            <Button asChild variant="outline" size="sm">
              <a
                href="https://outlook.live.com/calendar/0/addfromweb"
                target="_blank"
                rel="noreferrer"
                onClick={() => void onCopy(field.current)}
              >
                Outlook <Iconify iconify="lucide:external-link" size={14} />
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <a
                href={url.href.replace(/^https?:/, "webcal:")}
                onClick={async (event) => {
                  event.preventDefault();
                  const anchor = event.currentTarget;
                  const target = anchor.href;
                  if (
                    (await confirmShareAction(locale, {
                      resource: "calendar",
                      id,
                      channel: "subscribe",
                      intentProof,
                    })) &&
                    anchor.isConnected &&
                    anchor.href === target
                  )
                    window.location.assign(target);
                }}
              >
                <Iconify iconify="lucide:globe2" size={14} />
                {systemLabel ?? t("System calendar", "系统日历")}
              </a>
            </Button>
          </>
        )}
      </div>
      {!otherClients && <PublicationNotice locale={locale} />}
      <p className="m-0 text-meta text-muted-foreground">
        {t(
          "For Google Calendar, copy the subscription URL and paste it into “From URL” in a computer browser.",
          "使用 Google 日历时，请复制订阅地址，在电脑浏览器的「通过网址添加」页面粘贴。",
        )}
      </p>
    </div>
  );
}
