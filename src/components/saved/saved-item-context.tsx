import { TermCampusContext } from "@/components/ui/campus-label";
import type { Locale } from "@/lib/i18n";
import { itemContext, type ExchangeItem } from "@/lib/saved/exchange";

export function SavedItemContext({ item, locale }: { item: ExchangeItem; locale: Locale }) {
  const value = itemContext(item);
  return item.kind === "course" || item.kind === "section"
    ? <TermCampusContext value={value} locale={locale} />
    : value;
}
