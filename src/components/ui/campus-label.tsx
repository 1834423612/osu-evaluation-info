import {
  campusOption,
  localizedCampus,
  localizedTerm,
  type Locale,
} from "@/lib/i18n";
import { Iconify } from "./icons";

const campusGlyphs = {
  col: "landmark",
  lma: "leaf",
  mns: "trees",
  mrn: "sunrise",
  nwk: "library-big",
  wst: "sprout",
} as const;

export function CampusIcon({ value }: { value: string }) {
  const campus = campusOption(value);
  const glyph = campus
    ? campusGlyphs[campus.value]
    : !value || value.toLowerCase() === "all"
      ? "globe2"
      : "map-pin";
  return (
    <Iconify
      iconify={`lucide:${glyph}`}
      size={15}
      className="shrink-0 text-muted-foreground"
      data-campus-icon={campus?.value ?? value.toLowerCase()}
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
      className="inline-flex max-w-full flex-wrap items-center gap-x-1 align-middle"
      data-campus-label
    >
      {labels.map((label, index) => (
        <span key={label} className="inline-flex min-w-0 items-center gap-1">
          {index > 0 && <span aria-hidden="true">/</span>}
          <CampusIcon value={label} />
          <span className="min-w-0 wrap-anywhere">
            {localizedCampus(label, locale)}
          </span>
        </span>
      ))}
    </span>
  );
}

export function renderCampusIcon(value: string) {
  return <CampusIcon value={value} />;
}

// Saved contexts and recent searches persist the term and campus as one display string.
export function TermCampusContext({
  value,
  locale,
}: {
  value: string;
  locale: Locale;
}) {
  const parts = value.split(" · ");
  const last = parts.at(-1)?.trim() ?? "";
  if (parts.length > 2 || (!campusOption(last) && last.toLowerCase() !== "all"))
    return localizedTerm(value, locale);
  return (
    <>
      {parts.length === 2 && parts[0]
        ? localizedTerm(parts[0], locale) + " · "
        : null}
      <CampusLabel value={last} locale={locale} />
    </>
  );
}
