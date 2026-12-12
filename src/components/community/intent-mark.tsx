import { AlertCircle, Check, Pencil } from "@/components/ui/icons";
import type { Tag } from "@/lib/community/model";
import { text, type Locale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function intentLabel(tag: Tag, locale: Locale) {
  if (tag === "recommend") return text(locale, "Recommend", "推荐");
  if (tag === "caution") return text(locale, "Heads-up", "避雷");
  return text(locale, "Advice", "建议");
}

// Only the choice of message type determines this stamp. No user or device
// identifier ever affects its shape, color, or orientation.
export function IntentMark({
  tag,
  small = false,
}: {
  tag: Tag;
  small?: boolean;
}) {
  const good = tag === "recommend",
    caution = tag === "caution";
  const Icon = good ? Check : caution ? AlertCircle : Pencil;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-grid shrink-0 place-items-center align-middle",
        small ? "size-6" : "size-8 sm:size-10",
        good ? "text-white" : caution ? "text-[#861837]" : "text-[#604016]",
      )}
    >
      <svg
        className="absolute inset-0 size-full"
        viewBox="0 0 40 40"
        fill="none"
      >
        {good ? (
          <path
            d="M20 1 24 5 30 4 31 10 37 13 35 19 39 24 33 28 33 34 26 34 21 39 16 35 9 36 8 30 2 27 5 21 1 16 7 12 7 6 14 6Z"
            fill="#087266"
          />
        ) : caution ? (
          <>
            <path
              d="M17 4Q20 0 23 4L39 31Q41 36 35 36H5Q-1 36 1 31Z"
              fill="#ffb7b2"
            />
            <path
              d="M5 36H35"
              stroke="#ce4f63"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </>
        ) : (
          <g transform="rotate(-8 20 20)">
            <path d="M4 4H36V28L27 37H4Z" fill="#ffd16d" />
            <path d="M27 37V28H36Z" fill="#c88225" />
          </g>
        )}
      </svg>
      <Icon
        className={cn(
          small ? "relative size-3.5" : "relative max-sm:size-4",
          caution ? "translate-y-[16%]" : !good ? "-rotate-6" : "",
        )}
        size={small ? 13 : good ? 23 : 19}
        strokeWidth={good ? 3 : 2.3}
      />
    </span>
  );
}
