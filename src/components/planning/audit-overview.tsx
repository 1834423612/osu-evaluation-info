import { useMemo } from "react";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import {
  auditPrograms,
  isAuditSupplement,
  programCatalog,
  programRole,
} from "@/lib/planning/audit-groups";
import type { Plan } from "@/lib/planning/model";
import { programKey } from "@/lib/planning/programs";
import { semesterLabel } from "@/lib/planning/workspace";
import { AuditRole, AuditSections } from "./audit-identity";

type Program = Plan["programs"][number];

// A declaration and a BDP what-if can share a code. Avoid merging either
// across different versions. Hiding is still a per-code preference.
function overviewRows(plan: Plan) {
  const rows = new Map<string, Program>();
  const detailed = new Set(plan.requirements.map((rule) => rule.programId));
  for (const p of plan.programs) {
    if (isAuditSupplement(p) || (!p.code && !p.title)) continue;
    const key = programKey(plan, p, false);
    const previous = rows.get(key);
    if (
      !previous ||
      (detailed.has(p.id) &&
        (!detailed.has(previous.id) ||
          auditPrograms(plan, p).length > auditPrograms(plan, previous).length))
    )
      rows.set(key, p);
  }
  // A semester plan often repeats a degree without its catalog year.
  // Suppress a heading only when one compatible audit can explain it.
  const programs = [...rows.values()].filter((p) => {
    if (detailed.has(p.id) || !p.code || p.reference) return true;
    const role = programRole(plan, p);
    if (role !== "declared" && role !== "intended") return true;
    const catalog = programCatalog(plan, p);
    const matches = [...rows.values()].filter(
      (other) =>
        detailed.has(other.id) &&
        other.code === p.code &&
        programRole(plan, other) === role &&
        (!p.appliedVersion || other.appliedVersion === p.appliedVersion) &&
        (!catalog || programCatalog(plan, other) === catalog),
    );
    return matches.length !== 1;
  });
  const order = {
    declared: 0,
    intended: 1,
    unknown: 2,
    reference: 3,
    supplement: 4,
  };
  return programs.sort(
    (a, b) => order[programRole(plan, a)] - order[programRole(plan, b)],
  );
}

export function AuditOverview({
  plan,
  locale,
  setHidden,
}: {
  plan: Plan;
  locale: Locale;
  setHidden: (code: string, hidden: boolean) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const rows = useMemo(() => overviewRows(plan), [plan]);
  const hidden =
    plan.hiddenPrograms?.filter((code) => rows.some((p) => p.code === code)) ??
    [];
  const visible = rows.filter((p) => !p.code || !hidden.includes(p.code));
  return (
    <div data-telemetry-private className="my-3 grid min-w-0 gap-2">
      {visible.map((p) => {
        const catalog = programCatalog(plan, p);
        const repeat =
          !!p.code && visible.some((q) => q.id !== p.id && p.code === q.code);
        const version = [
          p.appliedVersion ?? p.reference?.label,
          repeat && catalog && semesterLabel(catalog, locale),
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <div
            key={p.id}
            className="flex min-w-0 items-start gap-3 border-b border-border/70 px-1 py-2 last:border-0"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <AuditRole plan={plan} program={p} locale={locale} />
                <strong className="text-control font-semibold wrap-anywhere">
                  {p.title || p.code}
                </strong>
                {version && (
                  <span className="text-meta text-muted-foreground">
                    {version}
                  </span>
                )}
              </div>
              {programRole(plan, p) === "intended" &&
              !plan.requirements.some((r) => r.programId === p.id) ? (
                <p className="mt-1 text-meta text-muted-foreground">
                  {t(
                    "Import Planned to see the requirements for this program.",
                    "导入 Planned 报告查看该专业要求。",
                  )}
                </p>
              ) : (
                <AuditSections plan={plan} program={p} locale={locale} />
              )}
            </div>
            {p.code && (
              <Button
                variant="ghost"
                size="icon"
                className="shrink-0 text-muted-foreground"
                aria-label={
                  repeat
                    ? t(
                        `Hide all versions of ${p.code}`,
                        `隐藏 ${p.code} 的所有版本`,
                      )
                    : t(
                        `Hide program ${p.title ?? p.code}`,
                        `隐藏专业 ${p.title ?? p.code}`,
                      )
                }
                onClick={() => setHidden(p.code!, true)}
              >
                <Iconify iconify="lucide:eye-off" size={15} />
              </Button>
            )}
          </div>
        );
      })}
      {!!hidden.length && (
        <ChoiceSelect
          aria-label={t("Show hidden programs", "显示已隐藏专业")}
          value=""
          onValueChange={(code) => setHidden(code, false)}
        >
          <option value="">{t("Show hidden program…", "恢复显示专业…")}</option>
          {hidden.map((code) => (
            <option key={code} value={code}>
              {rows.find((p) => p.code === code)?.title ?? code}
            </option>
          ))}
        </ChoiceSelect>
      )}
    </div>
  );
}
