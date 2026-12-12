import { Popover } from "radix-ui";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { OfficialCalendarPresentation } from "@/lib/calendar/model";
import type { Locale } from "@/lib/i18n";

export function OfficialCalendarSettings({
  presentation,
  locale,
  onChange,
}: {
  presentation: OfficialCalendarPresentation;
  locale: Locale;
  onChange: (next: OfficialCalendarPresentation) => void;
}) {
  const t = (en: string, zh: string) => (locale === "zh" ? zh : en);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 max-sm:gap-x-1">
      <span id="official-format-label" className="text-meta font-semibold">
        {t("Official calendar dates", "官方校历日期")}
      </span>
      <ToggleGroup
        type="single"
        size="sm"
        value={presentation.mode}
        aria-labelledby="official-format-label"
        onValueChange={(mode) => {
          if (mode === "concise" || mode === "original")
            onChange({ ...presentation, mode });
        }}
      >
        <ToggleGroupItem value="concise">
          {t("Concise", "简明")}
        </ToggleGroupItem>
        <ToggleGroupItem value="original">
          {t("OSU original", "OSU 原文")}
        </ToggleGroupItem>
      </ToggleGroup>
      {presentation.mode === "concise" && (
        <label className="inline-flex flex-wrap items-center gap-2 text-meta text-muted-foreground">
          <span className="max-sm:sr-only">
            {t("Summary language", "摘要语言")}
          </span>
          <ChoiceSelect
            className="border-0 bg-transparent px-1 text-meta font-semibold hover:bg-muted"
            aria-label={t("Summary language", "摘要语言")}
            value={presentation.locale}
            onValueChange={(language) => {
              if (language === "en" || language === "zh")
                onChange({ ...presentation, locale: language });
            }}
          >
            <option value="en">English</option>
            <option value="zh">简体中文</option>
          </ChoiceSelect>
        </label>
      )}
      <Popover.Root>
        <Popover.Trigger asChild>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t("How date settings apply", "校历设置适用范围")}
            className="text-muted-foreground"
          >
            <Iconify iconify="lucide:info" size={16} />
          </Button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            collisionPadding={12}
            sideOffset={6}
            aria-label={t("How date settings apply", "校历设置适用范围")}
            className="z-[8505] w-[min(20rem,calc(100vw-24px))] rounded-xl border border-border bg-card p-4 text-control text-foreground shadow-md"
          >
            {t(
              "Applies to all your calendars and ICS exports. Shared links and subscriptions update after calendar sync.",
              "适用于你的所有日历和 ICS 导出。日历同步后，分享链接和订阅会使用新设置。",
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
