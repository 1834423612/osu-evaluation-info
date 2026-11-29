import { brand } from "@/lib/brand";
import type { Locale } from "@/lib/i18n";
export function BrandWordmark({ locale }: { locale: Locale }) {
  const name = brand.names[locale];
  return (
    <span
      className="inline-block text-[22px] leading-none font-bold tracking-[-0.03em] whitespace-nowrap text-foreground"
      lang={locale === "zh" ? "zh-CN" : "en"}
    >
      {name.slice(0, -2)}
      <span className="text-primary">{name.slice(-2)}</span>
    </span>
  );
}
