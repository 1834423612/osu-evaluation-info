"use client";
import { CampusSelect } from "@/components/ui/campus-select";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { localizedCampus, text, type Locale } from "@/lib/i18n";
import type { Plan } from "@/lib/planning/model";
import {
  parseCampus,
  pinnedCampus,
  type Destination,
} from "@/lib/planning/reference-placement";
import { planningHorizon, periodLabel } from "@/lib/planning/reference-profile";
import { termOrder } from "@/lib/planning/schedule";
import { semesterCatalogCode } from "@/lib/planning/simulation";
import {
  nextSemester,
  semesterCampus,
  semesterLabel,
} from "@/lib/planning/workspace";

export function ReferenceTarget({
  locale,
  plan,
  target,
  change,
}: {
  locale: Locale;
  plan: Plan;
  target: Destination;
  change: (next: Destination) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const terms = [
    ...new Set([
      ...plan.schedule.terms,
      target.term,
      ...planningHorizon(semesterCatalogCode(nextSemester()), 12, true).map(
        periodLabel,
      ),
    ]),
  ].sort(termOrder);
  const pinned = pinnedCampus(plan, target.term);
  return (
    <div
      className="flex max-w-full min-w-0 flex-wrap items-center gap-2 text-meta text-muted-foreground"
      role="group"
      aria-label={t("Course destination", "课程加入位置")}
    >
      <span>{t("Add to", "加入到")}</span>
      <ChoiceSelect
        aria-label={t("Target semester", "目标学期")}
        value={target.term}
        className="h-10 min-w-0 bg-card"
        onValueChange={(term) =>
          change({ term, campus: semesterCampus(plan, term) })
        }
      >
        {terms.map((term) => (
          <option key={term} value={term}>
            {semesterLabel(term, locale)}
          </option>
        ))}
      </ChoiceSelect>
      {pinned ? (
        <span className="inline-flex min-h-10 flex-wrap items-center gap-x-1 wrap-anywhere">
          {localizedCampus(pinned.toLowerCase(), locale)} ·{" "}
          {t("From plan", "沿用规划校区")}
        </span>
      ) : (
        <CampusSelect
          locale={locale}
          className="h-10 min-w-0 bg-card"
          aria-label={t("Target campus", "目标校区")}
          value={target.campus}
          onValueChange={(value) =>
            change({ ...target, campus: parseCampus(value) })
          }
        />
      )}
    </div>
  );
}
