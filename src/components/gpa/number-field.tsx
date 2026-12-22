import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { text, type Locale } from "@/lib/i18n";

// Keep incomplete edits as strings. A blank GPA must never become a zero.
export function numberValue(
  raw: string,
  min: number,
  max: number,
  integer = false,
) {
  const normalized = raw.trim().replace(",", ".");
  if (!/^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(normalized)) return null;
  const value = Number(normalized);
  if (value < min || value > max || (integer && !Number.isInteger(value)))
    return null;
  return value;
}

export function NumberField({
  locale,
  label,
  value,
  change,
  min,
  max,
  step,
  integer = false,
}: {
  locale: Locale;
  label: string;
  value: string;
  change: (next: string) => void;
  min: number;
  max: number;
  step: number;
  integer?: boolean;
}) {
  const id = useId();
  const n = numberValue(value, min, max, integer);
  const t = (en: string, zh: string) => text(locale, en, zh);
  function adjust(delta: number) {
    change(
      String(
        Number(Math.max(min, Math.min(max, (n ?? min) + delta)).toFixed(3)),
      ),
    );
  }
  return (
    <div className="grid min-w-0 content-end gap-1.5">
      <label htmlFor={id} className="text-control font-medium">
        {label}
      </label>
      <div className="flex min-w-0 items-center rounded-lg border border-[#968b86] bg-card px-0.5 has-[[aria-invalid=true]]:border-destructive">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="h-10"
          aria-label={t("Decrease ", "减少") + label}
          disabled={n === min}
          onClick={() => adjust(-step)}
        >
          <Iconify iconify="lucide:minus" />
        </Button>
        <Input
          id={id}
          inputMode={integer ? "numeric" : "decimal"}
          autoComplete="off"
          value={value}
          maxLength={9}
          onChange={(e) => change(e.target.value)}
          className="min-h-11 flex-1 border-0 bg-transparent px-0 text-center font-medium tabular-nums max-sm:px-0"
          aria-invalid={n === null}
          aria-describedby={n === null ? id + "-error" : undefined}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="h-10"
          aria-label={t("Increase ", "增加") + label}
          disabled={n === max}
          onClick={() => adjust(step)}
        >
          <Iconify iconify="lucide:plus" />
        </Button>
      </div>
      {n === null && (
        <span id={id + "-error"} className="text-meta text-destructive">
          {t("Enter ", "请输入 ")}
          {min}–{max}
          {integer
            ? t(" (whole numbers)", " 的整数")
            : t(" (up to 3 decimals)", "，最多 3 位小数")}
        </span>
      )}
    </div>
  );
}
