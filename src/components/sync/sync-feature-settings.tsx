"use client";
import { FeatureSyncStatus } from "./feature-sync-status";
import { useState } from "react";
import {
  Bookmark,
  CalendarDays,
  Route,
  Check,
  Pause,
} from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { syncFeatures, type SyncFeature } from "@/lib/sync/features";
import { setFeatureSync } from "@/lib/sync/client";
import type { SyncState } from "@/lib/sync/model";
import { text, type Locale } from "@/lib/i18n";
import { notify } from "@/lib/notify";
export function SyncFeatureSettings({
  state,
  account,
  locale,
}: {
  state: SyncState | null;
  account: string;
  locale: Locale;
}) {
  const [busy, setBusy] = useState(false);
  const settings = syncFeatures(state ?? {});
  const features: {
    key: SyncFeature;
    en: string;
    zh: string;
    Icon: typeof Bookmark;
  }[] = [
    {
      key: "favorites",
      en: "Favorites & folders",
      zh: "收藏与分类",
      Icon: Bookmark,
    },
    { key: "planning", en: "Academic plans", zh: "学期规划", Icon: Route },
    {
      key: "calendars",
      en: "Calendars & subscriptions",
      zh: "日历与订阅",
      Icon: CalendarDays,
    },
  ];
  return (
    <fieldset className="mt-5 min-w-0 space-y-1 border-0 p-0" disabled={busy}>
      <legend className="mb-1 text-control font-semibold text-foreground">
        {text(locale, "Sync on this device", "此设备的同步内容")}
      </legend>
      <p className="pb-3 text-body text-muted-foreground">
        {text(
          locale,
          "Choose what this device syncs. Pausing keeps existing data on both sides.",
          "选择此设备需要同步的功能。暂停会保留本机与云端的现有数据。",
        )}
      </p>
      {features.map(({ key, en, zh, Icon }) => (
        <div
          className="flex min-w-0 items-center gap-3 border-t border-border py-3"
          key={key}
        >
          <Icon
            size={18}
            className="shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1 text-body font-medium break-words text-foreground">
            {text(locale, en, zh)}
          </span>
          {key !== "favorites" && (
            <FeatureSyncStatus feature={key} locale={locale} conflictsOnly />
          )}
          <Button
            role="switch"
            aria-checked={!!state?.enabled && settings[key]}
            aria-label={text(locale, en, zh)}
            variant="outline"
            size="sm"
            className="min-w-24 shrink-0"
            disabled={!state?.initialized || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await setFeatureSync(
                  account,
                  key,
                  !(state?.enabled && settings[key]),
                );
              } catch {
                notify(
                  text(
                    locale,
                    "Could not save sync settings.",
                    "未能保存同步设置。",
                  ),
                  "error",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {state?.enabled && settings[key] ? (
              <Check size={13} />
            ) : (
              <Pause size={13} />
            )}{" "}
            {state?.enabled && settings[key]
              ? text(locale, "On", "已开启")
              : text(locale, "Paused", "已暂停")}
          </Button>
        </div>
      ))}
    </fieldset>
  );
}
