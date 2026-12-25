import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import type { StudyAssessment, Finding } from "@/lib/planning/study-assessment";
import { periodLabel, type StudyPlan } from "@/lib/planning/reference-solver";
import { semesterLabel } from "@/lib/planning/workspace";
import type { ReviewJump } from "./study-review-panel";

export function StudyRiskList({
  model,
  preview,
  locale,
  jump,
  show,
  review,
}: {
  model: StudyAssessment;
  preview: StudyPlan;
  locale: Locale;
  jump: ReviewJump;
  show: (finding: Finding) => string;
  review: () => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const label = (term: string) => semesterLabel(periodLabel(term), locale);
  const order = { block: 0, risk: 1, review: 2, info: 3 };
  const priorities = [...model.findings].sort(
    (a, b) =>
      order[a.severity] - order[b.severity] ||
      Number(!!b.courses.length) - Number(!!a.courses.length),
  );
  const top = priorities.filter(
    (f, i) =>
      priorities.findIndex((other) => other.code === f.code) === i &&
      f.severity !== "info",
  );
  const timing =
    preview.search && !preview.blockedByExisting
      ? preview.timing
          ?.filter(
            (row) =>
              row.unlocks.length &&
              preview.picks.some((p) => p.code === row.code),
          )
          .sort(
            (a, b) =>
              a.offerings - b.offerings || b.unlocks.length - a.unlocks.length,
          )[0]
      : null;
  const at = timing && preview.picks.find((p) => p.code === timing.code)?.term;
  const actions = top.slice(0, timing ? 2 : 3);
  if (!actions.length && !timing) return null;
  const style =
    "flex min-h-11 w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-md px-1 py-1.5 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring";
  return (
    <ul className="m-0 grid min-w-0 divide-y divide-border border-t border-border">
      {timing && at && model.coverage !== "invalid" && (
        <li>
          <button
            data-review-timing=""
            type="button"
            className={style}
            onClick={(event) =>
              jump("timing", event.currentTarget, timing.code)
            }
          >
            <span>
              <strong className="font-semibold">{timing.code}</strong> ·{" "}
              {label(at)} ·{" "}
              <span className="text-muted-foreground">
                {t(
                  timing.unlocks.length + " later courses depend on it",
                  timing.unlocks.length + " 门后续课依赖它",
                )}
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 font-medium text-primary">
              {t("Compare", "试算")}
              <Iconify iconify="lucide:chevron-right" size={16} />
            </span>
          </button>
        </li>
      )}
      {actions.map((f) => {
        const row = model.ledger.occurrences.find(
          (r) =>
            f.courses.includes(r.code) &&
            (!f.terms.length || f.terms.includes(r.term)),
        );
        const code = row?.code ?? f.courses[0];
        const at = row?.term ?? f.terms[0];
        return (
          <li key={f.id}>
            <button
              type="button"
              className={style}
              onClick={(event) =>
                row ? jump(row.term, event.currentTarget, row.code) : review()
              }
            >
              <span>
                {code && <strong className="font-semibold">{code} · </strong>}
                {at && label(at) + " · "}
                {show(f)}
              </span>
              <Iconify
                iconify="lucide:chevron-right"
                size={16}
                className="shrink-0 text-muted-foreground"
              />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
