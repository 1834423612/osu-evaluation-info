import { Button } from "@/components/ui/button";
import { ArrowUp } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import type { Votes } from "@/lib/community/model";
import { cn } from "@/lib/utils";

export type OfficialVotes = { up: number | null; down: number | null };
const choices = [
  { value: 1, field: "up" },
  { value: -1, field: "down" },
] as const;

export function VoteControls({
  locale,
  official,
  votes,
  busy,
  submit,
  label,
}: {
  locale: Locale;
  official?: OfficialVotes;
  votes?: Votes;
  busy: boolean;
  submit: (value: Votes["mine"]) => void;
  label: string;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <>
      {official && (
        <div
          role="group"
          data-source="rmp"
          aria-label={t(
            "Feedback recorded on RMP (read only)",
            "RMP 原站反馈（只读）",
          )}
          className="flex basis-full flex-wrap items-baseline gap-x-3 gap-y-1 text-meta text-muted-foreground tabular-nums"
        >
          <span>{t("RMP · Read only", "RMP 原站 · 只读")}</span>
          <span>
            {t("Upvotes", "赞")} {official.up ?? "—"}
          </span>
          <span>
            {t("Downvotes", "踩")} {official.down ?? "—"}
          </span>
        </div>
      )}
      <div
        role="group"
        aria-label={t("Community votes on ", "投票 · ") + label}
        className="inline-flex max-w-full flex-wrap items-center gap-1 text-meta tabular-nums"
      >
        {official && (
          <span className="mr-1 font-medium text-foreground">
            {t("WahO!", "本站")}
          </span>
        )}
        {choices.map(({ value, field }) => {
          const selected = votes?.mine === value;
          const up = field === "up";
          const action = up
            ? selected
              ? t("Undo upvote", "取消点赞")
              : t("Upvote", "点赞")
            : selected
              ? t("Undo downvote", "取消点踩")
              : t("Downvote", "点踩");
          const count = votes?.[field] ?? "—";
          return (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              key={field}
              className={cn(
                "group/vote min-w-10 gap-1 rounded-md border border-border bg-card text-meta font-semibold tabular-nums transition-colors has-[>svg]:px-2 motion-reduce:transition-none max-sm:min-h-11 max-sm:min-w-11",
                up
                  ? "text-[#13675c] hover:bg-[#deeee7] hover:text-[#075c51] aria-pressed:bg-[#096557] aria-pressed:text-white"
                  : "text-[#96374d] hover:bg-[#fce6e8] hover:text-[#8e2140] aria-pressed:bg-[#a4284a] aria-pressed:text-white",
              )}
              disabled={busy || !votes}
              onClick={() => submit(selected ? 0 : value)}
              aria-label={action + " · " + count}
              aria-pressed={selected}
              title={action}
            >
              <ArrowUp
                aria-hidden
                className={cn(
                  "size-4 motion-safe:transition-transform motion-safe:duration-150",
                  up
                    ? "motion-safe:group-hover/vote:-translate-y-0.5"
                    : "rotate-180 motion-safe:group-hover/vote:translate-y-0.5",
                )}
                strokeWidth={selected ? 3 : 2.1}
              />
              {count}
            </Button>
          );
        })}
      </div>
    </>
  );
}
