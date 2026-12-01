import { campusOption, localizedCampus, localizedTerm, type Locale } from "@/lib/i18n";
import { Iconify } from "./icons";

export function CampusIcon() {
  return (
    <Iconify
      iconify="lucide:building2"
      size={15}
      className="shrink-0 text-muted-foreground"
      data-campus-icon
      aria-hidden="true"
    />
  );
}

export function CampusLabel({
  value,
  locale,
}: {
  value: string | readonly string[] | null | undefined;
  locale: Locale;
}) {
  if (!value) return null;
  const labels = (typeof value === "string" ? [value] : value).filter(Boolean);
  if (!labels.length) return null;
  return (
    <span
      className="inline-flex max-w-full items-center gap-1 align-middle"
      data-campus-label
    >
      <CampusIcon />
      <span className="min-w-0 wrap-anywhere">
        {labels.map((label) => localizedCampus(label, locale)).join(" / ")}
      </span>
    </span>
  );
}

// Saved contexts and recent searches persist the term and campus as one display string.
export function TermCampusContext({ value, locale }: { value: string; locale: Locale }) {
  const parts = value.split(" · ");
  const last = parts.at(-1)?.trim() ?? "";
  if (parts.length > 2 || (!campusOption(last) && last.toLowerCase() !== "all"))
    return localizedTerm(value, locale);
  return (
    <>
      {parts.length === 2 && parts[0] ? localizedTerm(parts[0], locale) + " · " : null}
      <CampusLabel value={last} locale={locale} />
    </>
  );
}
