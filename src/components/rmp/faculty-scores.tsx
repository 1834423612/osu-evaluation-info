import { text, type Locale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { RmpProfile } from "@/lib/rmp/library-types";
import { rating, percentage } from "./library-shared";
import { Stat } from "@/components/ui/workspace-panel";

export function QualityStars({ value }: { value: number }) {
  return (
    <span aria-hidden="true" className="flex gap-0.5 text-[#de900f]">
      {Array.from({ length: 5 }, (_, i) => (
        <span
          className="relative size-3.5 bg-[#e9e2d7] [clip-path:polygon(50%_0%,65%_32%,100%_38%,75%_63%,81%_100%,50%_82%,19%_100%,25%_63%,0%_38%,35%_32%)]"
          key={i}
        >
          <span
            className="absolute inset-y-0 left-0 bg-current"
            style={{
              width: Math.min(100, Math.max(0, (value - i) * 100)) + "%",
            }}
          />
        </span>
      ))}
    </span>
  );
}

export function FacultyScores({
  profile,
  locale,
  heading = false,
}: {
  profile: RmpProfile;
  locale: Locale;
  heading?: boolean;
}) {
  const quality = rating(profile.quality);
  const difficulty = rating(profile.difficulty);
  const again = percentage(profile.wouldTakeAgain);
  const label = (title: React.ReactNode, graph?: React.ReactNode) => (
    <>
      <span className="block">{title}</span>
      {graph}
    </>
  );
  return (
    <dl
      className={cn(
        "d-stats grid min-w-0 grid-flow-row grid-cols-3 items-start gap-x-2 overflow-visible tabular-nums [&_dd]:order-first [&_dt]:flex [&_dt]:flex-col [&_dt]:gap-1 [&>.d-stat]:flex [&>.d-stat]:flex-col [&>.d-stat]:items-start [&>.d-stat]:gap-0.5 [&>.d-stat]:border-0 [&>.d-stat]:p-0",
        heading &&
          "bg-transparent text-[#fff7e1] [&_dd]:text-page-title [&_dt]:text-[#d0ece2] [&_small]:text-[#d0ece2]",
        !heading && "@min-[960px]/roster:[&_dt>span:first-child]:sr-only",
      )}
    >
      <Stat
        label={label(
          text(
            locale,
            heading ? "RMP overall" : "RMP quality",
            heading ? "RMP 均分" : "RMP 评分",
          ),
          !heading && quality !== "—" && (
            <QualityStars value={profile.quality!} />
          ),
        )}
        value={quality}
        unit={quality === "—" ? undefined : "/5"}
      />
      <Stat
        label={label(
          text(locale, "Difficulty", "难度"),
          !heading && difficulty !== "—" && (
            <span
              aria-hidden="true"
              className="flex h-3.5 w-18 items-center gap-0.5"
            >
              {Array.from({ length: 5 }, (_, i) => (
                <span
                  key={i}
                  className="h-1.5 flex-1 overflow-hidden rounded-[2px] bg-[#e9e2d7]"
                >
                  <span
                    className="block h-full bg-[#8761ae]"
                    style={{
                      width:
                        Math.min(
                          100,
                          Math.max(0, (profile.difficulty! - i) * 100),
                        ) + "%",
                    }}
                  />
                </span>
              ))}
            </span>
          ),
        )}
        value={difficulty}
        unit={difficulty === "—" ? undefined : "/5"}
      />
      <Stat
        label={label(
          locale === "zh" ? (
            "愿意再选"
          ) : (
            <>
              <span className="sr-only">Would </span>Take again
            </>
          ),
          !heading && again !== "—" && (
            <span aria-hidden="true" className="flex h-3.5 w-18 items-center">
              <span className="h-1.5 w-full overflow-hidden rounded-full bg-[#e9e2d7]">
                <span
                  className="block h-full rounded-full bg-[#207a6d]"
                  style={{ width: again }}
                />
              </span>
            </span>
          ),
        )}
        value={again}
      />
    </dl>
  );
}
