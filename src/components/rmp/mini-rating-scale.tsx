import { text, type Locale } from "@/lib/i18n";

export function MiniRatingScale({ label, value, count, tone, locale }: {
  label: string; value: number | null; count: number | null; tone: "blue" | "amber"; locale: Locale;
}) {
  const valid = value != null && Number.isFinite(value);
  return <span className={`we-mini-rating we-mini-rating-${tone}`}>
    <span className="we-mini-rating-heading"><span>{label}</span><strong>{value?.toFixed(2) ?? "—"}</strong><small>/ 5</small></span>
    {valid ? <span className="we-mini-scale" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, value / 5 * 100))}%` }} /></span>
      : <span className="we-mini-missing">{text(locale, "No score available", "暂无评分")}</span>}
    <small>{count === null ? text(locale, "Rating count unavailable", "评分条数未提供") : text(locale, `${count.toLocaleString(locale === "zh" ? "zh-CN" : "en-US")} ratings`, `${count.toLocaleString(locale === "zh" ? "zh-CN" : "en-US")} 条评分`)}</small>
  </span>;
}

