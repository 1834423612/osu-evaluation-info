import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import type { ProgramPin } from "@/lib/planning/program-directory";
import type { RefProgram } from "@/lib/planning/reference-model";
import { routeAlias } from "./exploration-hub";

const types: Record<string, [string, string, string]> = {
  major: ["Major", "lucide:graduation-cap", "bg-[#e1f2ec] text-[#15594e]"],
  secondary_major: [
    "Second major",
    "lucide:layers",
    "bg-[#eee9fb] text-[#59438b]",
  ],
  minor: ["Minor", "lucide:book-open", "bg-[#e5efff] text-[#285183]"],
  pre_major: ["Pre-major", "lucide:sprout", "bg-[#fcf0d4] text-[#735116]"],
  undecided: ["Undecided", "lucide:compass", "bg-muted text-foreground"],
  concentration: [
    "Concentration",
    "lucide:target",
    "bg-[#fbe9e7] text-[#87392f]",
  ],
  certificate: ["Certificate", "lucide:award", "bg-[#f1ebf2] text-[#613c6e]"],
  course_of_study: [
    "Course of study",
    "lucide:bookmark",
    "bg-muted text-foreground",
  ],
};

export function categoryLabel(category: string) {
  return types[category]?.[0] ?? category.replaceAll("_", " ");
}

export function ProgramResult({
  program: p,
  pin,
  recent,
  locale,
  onSelect,
}: {
  program: RefProgram;
  pin?: ProgramPin;
  recent: boolean;
  locale: Locale;
  onSelect: (program: RefProgram) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [, icon, tone] = types[p.category] ?? [
    "",
    "lucide:book-open",
    "bg-muted text-foreground",
  ];
  const emphasis =
    pin === "declared"
      ? "border-[#579b8b] bg-[#eff9f5] hover:bg-[#e3f4ed]"
      : pin
        ? "border-[#9bb8df] bg-[#f1f6fe] hover:bg-[#e7f0fd]"
        : "border-border bg-card hover:bg-[#f8f6ef]";
  return (
    <button
      id={"ref-program-" + p.id}
      data-program-pin={pin}
      data-program-type={p.category}
      type="button"
      onClick={() => onSelect(p)}
      className={
        "group grid min-w-0 cursor-pointer grid-cols-[minmax(0,1fr)_auto] content-start items-center gap-x-2 gap-y-1.5 rounded-xl border px-3.5 py-3 text-start transition-colors hover:border-[#38736c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring @min-[560px]/ref:px-4 " +
        emphasis
      }
    >
      <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-meta font-semibold">
        <span
          className={
            "inline-flex items-center gap-1.5 rounded-md px-2 py-1 " + tone
          }
        >
          <Iconify iconify={icon} size={16} />
          {t(categoryLabel(p.category), p.categoryZh)}
        </span>
        <span className="font-medium wrap-anywhere text-muted-foreground">
          {p.code}
        </span>
        {pin && (
          <span
            className={
              "inline-flex items-center gap-1 " +
              (pin === "declared" ? "text-[#166553]" : "text-[#285183]")
            }
          >
            <Iconify
              iconify={pin === "declared" ? "lucide:badge-check" : "lucide:pin"}
              size={16}
            />
            {pin === "declared"
              ? t("Declared in BDP", "BDP 已申报")
              : pin === "intended"
                ? t("Intended", "意向专业")
                : t("In this plan", "已加入本方案")}
          </span>
        )}
        {recent && (
          <span className="inline-flex items-center gap-1 font-medium text-muted-foreground">
            <Iconify iconify="lucide:history" size={14} />
            {t("Last viewed", "上次查看")}
          </span>
        )}
      </span>
      <strong className="text-card-title font-semibold wrap-anywhere group-hover:text-[#165c59]">
        {routeAlias(p.code, locale) || p.title}
      </strong>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-meta wrap-anywhere text-muted-foreground">
        <span className="me-auto">
          {[p.college, p.degree ?? p.career].filter(Boolean).join(" · ")}
        </span>
        {p.hold ? (
          <span className="font-semibold text-amber-800">
            {t("On hold", "暂缓")}
          </span>
        ) : (
          <span>
            {t("Versions", "版本")} {p.versions.length}
          </span>
        )}
        {p.examples > 0 && (
          <span>
            {t("Examples", "示例")} {p.examples}
          </span>
        )}
      </span>
      <Iconify
        iconify="lucide:chevron-right"
        size={18}
        className="col-start-2 row-span-3 row-start-1 text-muted-foreground group-hover:text-[#165c59]"
      />
    </button>
  );
}
