import { ChoiceSelect } from "@/components/ui/choice-select";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import type { Variant } from "@/lib/lists/pathway-schedule";
import { optionLabel } from "./pathway-option";

export type Pair = [string, string];
export function ComparisonTray({
  locale,
  variants,
  pair,
  active,
  update,
  compare,
  close,
}: {
  locale: Locale;
  variants: Variant[];
  pair: Pair;
  active: boolean;
  update: (pair: Pair) => void;
  compare: () => void;
  close: () => void;
}) {
  const t = (a: string, b: string) => text(locale, a, b);
  const count = pair.filter(Boolean).length;
  return (
    <div className="sticky top-[var(--app-header-height)] z-30 -my-1.5 min-w-0 bg-background py-1.5">
      <div
        role="group"
        aria-label={t("Selected plans", "已选方案")}
        data-comparison-tray
        data-floating-obstacle
        className="mx-auto flex h-14 w-full max-w-full min-w-0 items-center gap-1 rounded-2xl bg-[#282233] px-1.5 py-2 text-meta text-white shadow-[0_6px_18px_#28223326] max-sm:grid max-sm:h-[88px] max-sm:grid-cols-[minmax(0,1fr)_auto_2rem] max-sm:py-1.5 sm:w-fit sm:gap-2 sm:px-3"
      >
        <span
          className="shrink-0 px-1 font-medium text-[#ffe1a0] max-sm:col-start-2 max-sm:row-start-1 max-sm:text-center sm:pr-2"
          aria-live="polite"
        >
          <span className="max-[380px]:sr-only">{t("Selected", "已选")} </span>
          {count}/2
        </span>
        {pair.map((id, i) => {
          const slot = i ? "B" : "A";
          const replace = (value: string) =>
            update(i ? [pair[0], value] : [value, pair[1]]);
          return (
            <div
              key={slot}
              className={
                "flex h-9 min-w-0 flex-1 items-center rounded-full border pl-1 max-sm:col-start-1 sm:max-w-56 sm:min-w-36 sm:flex-auto " +
                (id
                  ? "border-white/40 bg-white/5"
                  : "border-dashed border-[#f9dc94]/70")
              }
            >
              <span
                aria-hidden
                className={
                  "inline-grid size-5 shrink-0 place-items-center rounded-full font-semibold text-[#282233] sm:size-6 " +
                  (i ? "bg-[#d3c5ff]" : "bg-[#94e5d0]")
                }
              >
                {slot}
              </span>
              <ChoiceSelect
                aria-label={t("Select plan ", "选择方案 ") + slot}
                value={id}
                onValueChange={(value) => {
                  if (value) replace(value);
                }}
                className="h-8! min-h-8! min-w-0 flex-1 gap-0.5 border-none bg-transparent px-1! py-0! text-meta! text-white! hover:bg-white/10 sm:px-2! [&_svg]:text-white [&_svg]:opacity-80"
              >
                <option value="" disabled>
                  {t("Select", "选择")}
                </option>
                {variants.map((v) => (
                  <option
                    key={v.id}
                    value={v.id}
                    disabled={pair[1 - i] === v.id}
                  >
                    {optionLabel(v, locale)}
                  </option>
                ))}
              </ChoiceSelect>
              {id && (
                <button
                  type="button"
                  aria-label={t("Remove plan ", "移除方案 ") + slot}
                  className="inline-grid h-8 w-6 shrink-0 place-items-center rounded-full text-white/85 hover:bg-white/15 sm:w-8"
                  onClick={() => replace("")}
                >
                  <Iconify iconify="lucide:x" size={14} />
                </button>
              )}
            </div>
          );
        })}
        {active ? (
          <a
            href="#plan-differences"
            className="inline-flex h-9 shrink-0 items-center rounded-lg bg-[#ffdf98] px-2 font-semibold text-[#282233] max-sm:col-span-2 max-sm:col-start-2 max-sm:row-start-2 max-sm:justify-center sm:px-3"
          >
            {t("Changes", "差异")}
          </a>
        ) : (
          <button
            type="button"
            disabled={count !== 2}
            className="inline-flex h-9 shrink-0 items-center rounded-lg bg-[#ffdf98] px-2 font-semibold text-[#282233] disabled:bg-white/15 disabled:text-white/70 max-sm:col-span-2 max-sm:col-start-2 max-sm:row-start-2 max-sm:justify-center sm:px-3"
            onClick={compare}
          >
            {t("Compare", "对比")}
          </button>
        )}
        <button
          type="button"
          className="inline-grid size-8 shrink-0 place-items-center rounded-full hover:bg-white/15 max-sm:col-start-3 max-sm:row-start-1"
          onClick={close}
          aria-label={t("Exit comparison", "退出对比")}
        >
          <Iconify iconify="lucide:x" />
        </button>
      </div>
    </div>
  );
}
