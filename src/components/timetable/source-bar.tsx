"use client";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Iconify } from "@/components/ui/icons";
import type { Plan } from "@/lib/planning/model";
import { registeredTerms, type Timetable } from "@/lib/calendar/timetable";
import { timetablePath, type timetableSource } from "@/lib/timetable/source";
import { text, type Locale } from "@/lib/i18n";

export function SourceBar({
  workspace,
  scope,
  locale,
  table,
}: {
  workspace: Plan;
  scope: ReturnType<typeof timetableSource>;
  locale: Locale;
  table?: Timetable;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { id, preview, term, plan } = scope;
  const planned = table?.courses.filter((c) => c.registered === false).length;
  const available = workspace.scenarios ?? [];
  const open = (path: string) => window.history.replaceState(null, "", path);
  function choose(value: string) {
    const next = value === "main" ? null : value.slice(5);
    const target =
      next === null ? workspace : available.find((s) => s.id === next)?.plan;
    const keep =
      target && term && registeredTerms(target, next !== null).includes(term);
    open(timetablePath(next, keep ? term : undefined));
  }
  return (
    <section
      data-timetable-source
      className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-control"
    >
      <div className="flex min-w-0 items-center gap-2 max-sm:w-full">
        <span className="inline-flex shrink-0 items-center gap-1.5 text-meta font-medium text-muted-foreground">
          <Iconify iconify="lucide:layers" size={16} />
          {t("Plan", "规划来源")}
        </span>
        <ChoiceSelect
          aria-label={t("Plan source", "规划来源")}
          value={!plan ? "missing" : id === null ? "main" : "plan:" + id}
          className="min-h-10 min-w-0 rounded-xl bg-white font-semibold disabled:opacity-100 max-sm:flex-1 sm:max-w-[355px] disabled:[&_svg]:hidden"
          title={scope.title}
          disabled={!available.length && !!plan}
          onValueChange={choose}
        >
          {!plan && (
            <option value="missing" disabled>
              {t("Unavailable plan", "方案不可用")}
            </option>
          )}
          <option value="main">{t("Main plan", "主规划")}</option>
          {available.map((s) => (
            <option key={s.id} value={"plan:" + s.id}>
              {s.title}
            </option>
          ))}
        </ChoiceSelect>
      </div>
      {plan && (
        <div
          role="group"
          aria-label={t("Course scope", "显示范围")}
          className="flex rounded-xl bg-[#ede9e4] p-0.5 max-sm:w-full"
        >
          {[false, true].map((include) => (
            <button
              key={String(include)}
              type="button"
              aria-pressed={preview === include}
              className="min-h-9 flex-1 rounded-[10px] px-3 text-meta font-semibold whitespace-nowrap text-slate-600 hover:text-foreground aria-pressed:bg-white aria-pressed:text-primary aria-pressed:shadow-sm"
              onClick={() => {
                if (include !== preview) open(timetablePath(id, term, include));
              }}
            >
              {include
                ? t("Include planned", "含计划课预排")
                : t("Registered only", "仅已注册")}
            </button>
          ))}
        </div>
      )}
      {plan && !scope.canPublish && (
        <p className="text-meta text-pretty text-slate-600" role="status">
          <strong className="font-medium text-[#584193]">
            {id !== null
              ? t("Independent plan", "独立方案")
              : t("Preview", "预排")}
            {preview && planned !== undefined && (
              <span className="ml-2 inline-flex items-center gap-1">
                <span
                  aria-hidden="true"
                  className="size-3 rounded-[3px] border border-dashed border-current"
                />
                {t(planned + " planned", planned + " 门未注册")}
              </span>
            )}
          </strong>
          {" · "}
          {t(
            "Live sharing uses registered courses in the main plan only.",
            "实时分享与订阅仅适用于主规划的已注册课程。",
          )}
        </p>
      )}
    </section>
  );
}
