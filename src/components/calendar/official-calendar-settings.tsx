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
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span id="official-format-label" className="text-control font-medium">
          {t("Official calendar dates", "官方校历日期")}
        </span>
        <ToggleGroup
          type="single"
          size="sm"
          value={presentation.mode}
          aria-labelledby="official-format-label"
          aria-describedby="official-format-scope"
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
            {t("Summary language", "摘要语言")}
            <ChoiceSelect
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
      </div>
      <p
        id="official-format-scope"
        className="mt-1 mb-0 text-meta text-muted-foreground"
      >
        {t(
          "Applies to all your calendars and ICS exports. Shared links and subscriptions update after calendar sync.",
          "适用于你的所有日历和 ICS 导出。日历同步后，分享链接和订阅会使用新设置。",
        )}
      </p>
    </div>
  );
}
