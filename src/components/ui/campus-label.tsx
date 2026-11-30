import { localizedCampus, type Locale } from "@/lib/i18n";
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
