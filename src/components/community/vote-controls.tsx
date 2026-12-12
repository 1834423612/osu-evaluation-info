import { Button } from "@/components/ui/button";
import { ThumbsDown, ThumbsUp } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import type { Votes } from "@/lib/community/model";

export type OfficialVotes = { up: number | null; down: number | null };
const choices = [
  { value: 1, field: "up", Icon: ThumbsUp },
  { value: -1, field: "down", Icon: ThumbsDown },
] as const;

export function VoteControls({
  locale,
  official,
  votes,
  busy,
  submit,
  label,
  comment = false,
}: {
  locale: Locale;
  official?: OfficialVotes;
  votes?: Votes;
  busy: boolean;
  submit: (value: Votes["mine"]) => void;
  label: string;
  comment?: boolean;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <>
      {official && (
        <div
          role="group"
          aria-label={t(
            "Feedback recorded on RMP (read only)",
            "RMP 原站反馈（只读）",
          )}
          title={t("RMP counts · Read only", "RMP 原站数量 · 仅展示")}
          className="flex min-h-8 items-center gap-2.5 pr-1 text-meta text-muted-foreground tabular-nums"
        >
          <span>{t("RMP", "RMP 原站")}</span>
          {choices.map(({ field, Icon }) => (
            <span
              key={field}
              role="img"
              className="inline-flex items-center gap-1"
              aria-label={
                (field === "up"
                  ? t("Thumbs up", "赞同")
                  : t("Thumbs down", "不赞同")) +
                " " +
                (official[field] ?? t("unknown", "未知"))
              }
            >
              <Icon size={14} />
              {official[field] ?? "—"}
            </span>
          ))}
        </div>
      )}
      <div
        role="group"
        aria-label={t("Community votes on ", "本站投票 · ") + label}
        className="inline-flex min-h-9 items-center gap-0.5 text-meta text-muted-foreground tabular-nums"
      >
        {!comment && (
          <span className="mr-1 font-medium text-foreground">
            {t("WahO!", "本站")}
          </span>
        )}
        {choices.map(({ value, field, Icon }) => {
          const selected = votes?.mine === value;
          const action =
            field === "up"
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
              className="gap-1 tabular-nums has-[>svg]:px-2 aria-pressed:bg-accent aria-pressed:text-primary"
              disabled={busy || !votes}
              onClick={() => submit(selected ? 0 : value)}
              aria-label={action + " · " + count}
              aria-pressed={selected}
              title={action}
            >
              <Icon size={16} />
              {count}
            </Button>
          );
        })}
      </div>
    </>
  );
}
