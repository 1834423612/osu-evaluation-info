"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import {
  type Locale,
  text,
  localizedTermCode,
  localizedCampus,
} from "@/lib/i18n";
import type { Plan } from "@/lib/planning/model";
import { checkDegree, type DegreeRow } from "@/lib/planning/degree-check";
import { existingStudyRequest } from "@/lib/planning/study-settings";
import { loadStudyCatalog, studyTree } from "@/lib/planning/study-catalog";
import { StudyRouteWarning } from "./study-route-warning";
import { DegreeChecklist } from "./degree-checklist";

type Program = Plan["programs"][number];
type Result = {
  plan: Plan;
  rows: DegreeRow[] | null;
  published?: string;
  route?: string;
};
export function SavedDegreeReview({
  program,
  plan,
  locale,
}: {
  program: Program;
  plan: Plan;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { reference, studyGoal: goal } = program;
  const id = useId();
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      pending.current?.abort();
    },
    [],
  );
  if (!reference || reference.career !== "UGRD") return null;
  const current = result?.plan === plan ? result : undefined;
  const dates = goal
    ? [
        localizedTermCode(goal.entry, locale),
        localizedTermCode(goal.graduation, locale),
      ].join(" – ")
    : null;
  const term = (term: string) => localizedTermCode(term, locale);
  async function recheck() {
    if (!reference) return;
    const controller = new AbortController();
    pending.current?.abort();
    pending.current = controller;
    setOpen(true);
    setBusy(true);
    setResult(undefined);
    try {
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(45000),
      ]);
      const tree = await studyTree(reference, signal);
      const request = existingStudyRequest(plan, tree);
      if (!request) {
        setResult({ plan, rows: [] });
        return;
      }
      const { form, compare, options } = request;
      const fresh = await loadStudyCatalog(tree, form.campus, compare, signal);
      const rows = checkDegree({ tree, plan, ...fresh, options });
      signal.throwIfAborted();
      const route = [
        term(form.start),
        localizedCampus(form.move === form.start ? "COL" : form.campus, locale),
        form.move !== form.start && form.move && term(form.move),
        form.move !== form.start && form.move && localizedCampus("COL", locale),
      ]
        .filter(Boolean)
        .join(" · ");
      setResult({
        plan,
        rows,
        published: fresh.catalog.publishedAt?.slice(0, 10),
        route,
      });
    } catch {
      if (!controller.signal.aborted) setResult({ plan, rows: null });
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <section
      className="border-b border-border bg-[var(--subtle-surface)] px-3 py-2 @min-[640px]:px-5"
      data-saved-degree=""
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="grid gap-0.5 py-1">
          <strong className="text-control font-semibold">
            {t("Beyond the major", "专业以外的要求")}
          </strong>
          <span className="text-meta text-muted-foreground">
            {dates && dates + " · "}
            {t(
              "First-year survey, general education and Ohio civic literacy",
              "入学课、通识与州公民素养",
            )}
          </span>
        </div>
        <Button
          className="min-h-11"
          variant="outline"
          disabled={busy}
          aria-expanded={open}
          aria-controls={id}
          onClick={() => (current?.rows ? setOpen(!open) : void recheck())}
        >
          <Iconify
            iconify={
              open && current?.rows ? "lucide:chevron-up" : "lucide:list-checks"
            }
            size={16}
          />
          {busy
            ? t("Checking…", "核对中…")
            : current?.rows
              ? open
                ? t("Collapse checklist", "收起清单")
                : t("Show checklist", "展开清单")
              : current
                ? t("Retry check", "重新核对")
                : t("Check degree requirements", "核对毕业要求")}
        </Button>
      </div>
      {goal && <StudyRouteWarning plan={plan} route={goal} locale={locale} />}
      <div id={id} hidden={!open} aria-busy={busy}>
        {current?.rows === null && (
          <p role="alert" className="my-2 text-meta text-amber-900">
            {t(
              "This version or catalog could not be verified. Your plan is unchanged.",
              "暂时无法核对该审核版本或课程目录，原方案已保留。",
            )}
          </p>
        )}
        {current?.rows?.length === 0 && (
          <p className="my-2 text-meta">
            {t(
              "This program does not specify a bachelor’s pathway. See the applicable degree audit.",
              "该项目未指定学士学位路径。请核对适用的学位审核。",
            )}
          </p>
        )}
        {current?.rows && !!current.rows.length && (
          <div className="mt-2 border-t border-border py-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-meta text-muted-foreground">
              <span>
                {current.route} · {t("Catalog", "课程目录")} {current.published}
              </span>
              <Button
                variant="link"
                className="min-h-10 px-0"
                onClick={() => void recheck()}
              >
                {t("Check again", "重新核对")}
              </Button>
            </div>
            <DegreeChecklist rows={current.rows} locale={locale} />
          </div>
        )}
        {!busy && !current && (
          <p role="status" className="my-2 text-meta">
            {t(
              "Plan changed. Check again for updated results.",
              "方案已更改，请重新核对。",
            )}
          </p>
        )}
      </div>
    </section>
  );
}
