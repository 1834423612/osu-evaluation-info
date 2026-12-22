import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import type { Variant } from "@/lib/lists/pathway-schedule";
import { pathwayThemes } from "@/lib/lists/pathway-index";

type Option = Pick<Variant, "id" | "theme" | "title" | "titleZh">;

export function optionLabel(v: Option, locale: Locale) {
  if (v.theme === "transfer")
    return text(
      locale,
      v.title
        .replace(/^(Online )?summer /i, "")
        .replace(
          "Online business statistics after calculus",
          "Business statistics",
        ),
      v.titleZh.replace(/^.*暑期(外修|在线修)/, ""),
    );
  const theme = pathwayThemes.find((t) => t.id === v.theme);
  return theme?.[locale] ?? text(locale, v.title, v.titleZh);
}

export function OptionMark({
  theme,
  size = 36,
}: {
  theme: string;
  size?: number;
}) {
  const icon =
    theme === "standard"
      ? "lucide:calendar-days"
      : theme === "math"
        ? "lucide:calculator"
        : theme === "writing"
          ? "lucide:pen-tool"
          : theme === "science"
            ? "lucide:flask-conical"
            : theme === "history"
              ? "lucide:landmark"
              : theme === "light"
                ? "lucide:leaf"
                : theme === "work"
                  ? "lucide:briefcase-business"
                  : "lucide:monitor";
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={
        "inline-grid shrink-0 place-items-center rounded-[10px] " +
        (theme === "standard"
          ? "bg-[#f0edfb] text-[#6141ad]"
          : theme === "math"
            ? "bg-[#e3eeff] text-[#2859b7]"
            : theme === "writing"
              ? "bg-[#ffe7ed] text-[#ab3358]"
              : theme === "science"
                ? "bg-[#dcf4f8] text-[#106b80]"
                : theme === "light"
                  ? "bg-[#d9f6e6] text-[#0a7655]"
                  : theme === "work"
                    ? "bg-[#fdefd2] text-[#93500d]"
                    : theme === "history"
                      ? "bg-[#fce6d3] text-[#a24a0b]"
                      : "bg-[#dcf4f0] text-[#086f69]")
      }
    >
      <Iconify iconify={icon} size={Math.round(size * 0.56)} strokeWidth={2} />
    </span>
  );
}

export function seasonLabel(key: string, locale: Locale) {
  return key.endsWith("8")
    ? text(locale, "AU", "秋")
    : key.endsWith("2")
      ? text(locale, "SP", "春")
      : text(locale, "SU", "夏");
}
export function shortTerm(key: string, locale: Locale) {
  const season = seasonLabel(key, locale),
    yy = key.slice(1, 3);
  return locale === "zh" ? yy + season : season + yy;
}
