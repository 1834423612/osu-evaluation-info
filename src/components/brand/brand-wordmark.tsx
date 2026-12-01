import { brand } from "@/lib/brand";
import type { Locale } from "@/lib/i18n";
export function BrandWordmark({
  locale,
  compact = false,
}: {
  locale: Locale;
  compact?: boolean;
}) {
  const name = brand.names[locale];
  return (
    <span
      className={`inline-block leading-none font-bold tracking-[-0.03em] whitespace-nowrap text-foreground ${compact ? "text-[clamp(18px,2vw,22px)]" : "text-[22px]"}`}
      lang={locale === "zh" ? "zh-CN" : "en"}
    >
      {name.slice(0, -2)}
      <span className="text-primary">{name.slice(-2)}</span>
    </span>
  );
}
