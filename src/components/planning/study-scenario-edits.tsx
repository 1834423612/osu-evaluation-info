"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { localizedTermCode, text, type Locale } from "@/lib/i18n";
import {
  studyPools,
  updateEdits,
  type StudyEdit,
} from "@/lib/planning/study-adjustments";
import { homeFor } from "@/lib/planning/study-campus";
import type { StudyDiff } from "@/lib/planning/study-diff";
import type {
  Proposal,
  StudyInput,
  StudyPlan,
} from "@/lib/planning/reference-solver";

type Props = {
  input: StudyInput;
  preview: StudyPlan;
  locale: Locale;
  edits: StudyEdit[];
  busy: boolean;
  apply: (edits: StudyEdit[]) => void;
};
const control =
  "min-h-11 w-full min-w-0 rounded-md border border-border bg-card px-2 py-1.5 text-control text-foreground focus-visible:outline-2 focus-visible:outline-ring";
function place(input: StudyInput, pick: Proposal, from = pick.term): StudyEdit {
  return {
    kind: "place",
    code: pick.code,
    term: pick.term,
    from,
    campus: pick.campus ?? homeFor(input, pick.term),
  };
}

export function LockControls({
  input,
  preview,
  locale,
  edits,
  busy,
  apply,
}: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const label = (period: string) => localizedTermCode(period, locale);
  const [course, setCourse] = useState("");
  const [pin, setPin] = useState("place");
  const [period, keepThrough] = useState("");
  const choices = useMemo(
    () =>
      preview.picks.toSorted(
        (a, b) => a.term.localeCompare(b.term) || a.code.localeCompare(b.code),
      ),
    [preview],
  );
  const pools = useMemo(() => studyPools(input, preview), [input, preview]);
  const pick = choices.find((p) => p.code === course) ?? choices[0];
  const pool = pick && pools.get(pick.code);
  const method = pin === "pool" && !pool ? "place" : pin;
  const possible = [...new Set(choices.map((p) => p.term))].slice(0, -1);
  const through = possible.includes(period) ? period : possible[0];
  const commit = () => {
    if (!pick) return;
    const next: StudyEdit =
      method === "pool" && pool
        ? { kind: "pool", path: pool.path, codes: pool.active }
        : method === "term"
          ? { kind: "term", code: pick.code, term: pick.term }
          : method === "campus"
            ? {
                kind: "campus",
                code: pick.code,
                campus: pick.campus ?? homeFor(input, pick.term),
              }
            : place(input, pick);
    apply(updateEdits(edits, next, pool));
  };
  const keep = () => {
    if (!through) return;
    const next = choices
      .filter((p) => p.term <= through)
      .reduce((prev, p) => updateEdits(prev, place(input, p)), edits);
    apply(next);
  };
  return (
    <fieldset
      disabled={busy}
      className="m-0 grid min-w-0 gap-3 border-0 border-t border-border px-0 pt-3 pb-0"
    >
      <p className="m-0 text-meta text-muted-foreground">
        {t(
          "Locks apply only to this preview. Existing courses stay fixed.",
          "锁定只影响本次试算，已有课程保持不动。",
        )}
      </p>
      {pick && (
        <>
          <div className="grid min-w-0 gap-2 @min-[590px]/comparison:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <label className="grid min-w-0 gap-1 text-meta font-medium">
              {t("Suggested course", "建议课程")}
              <select
                data-lock-course=""
                className={control}
                value={pick.code}
                onChange={(e) => setCourse(e.target.value)}
              >
                {choices.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.code} · {label(p.term)} ·{" "}
                    {p.campus ?? homeFor(input, p.term)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 gap-1 text-meta font-medium">
              {t("Keep fixed", "锁定范围")}
              <select
                data-lock-kind=""
                className={control}
                value={method}
                onChange={(e) => setPin(e.target.value)}
              >
                <option value="place">
                  {t("Course, term and campus", "课程、学期和校区")}
                </option>
                <option value="term">
                  {t("Course and term", "课程和学期")}
                </option>
                <option value="campus">
                  {t("Course and campus", "课程和校区")}
                </option>
                {pool && (
                  <option value="pool">{t("Elective group", "选修组")}</option>
                )}
              </select>
            </label>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 self-end"
              data-lock-try=""
              onClick={commit}
            >
              <Iconify iconify="lucide:lock" size={15} />
              {t("Test lock", "锁定试算")}
            </Button>
          </div>
          {method === "pool" && pool && (
            <p className="m-0 text-meta">
              {pool.title} · {pool.active.join(", ")}
            </p>
          )}
        </>
      )}
      {!!possible.length && (
        <div className="grid min-w-0 gap-2 @min-[500px]/comparison:grid-cols-[minmax(0,1fr)_auto]">
          <label className="grid min-w-0 gap-1 text-meta font-medium">
            {t("Keep all suggestions through", "保留到以下学期（含）")}
            <select
              data-lock-through=""
              className={control}
              value={through}
              onChange={(e) => keepThrough(e.target.value)}
            >
              {possible.map((term) => (
                <option key={term} value={term}>
                  {label(term)}
                </option>
              ))}
            </select>
          </label>
          <Button
            type="button"
            variant="outline"
            data-lock-future=""
            className="min-h-11 self-end"
            onClick={keep}
          >
            {t("Replan later terms", "仅重排此后学期")}
          </Button>
        </div>
      )}
      {edits.some((e) => e.kind !== "draft") && (
        <ul className="m-0 grid min-w-0 list-none divide-y divide-border p-0">
          {edits.map((e, i) => {
            if (e.kind === "draft") return null;
            const target = e.kind === "pool" ? e.codes.join(", ") : e.code;
            const scope =
              e.kind === "pool"
                ? t("Elective group", "选修组")
                : [
                    e.kind !== "campus" && label(e.term),
                    e.kind !== "term" && e.campus,
                  ]
                    .filter(Boolean)
                    .join(" · ");
            return (
              <li
                key={i}
                data-active-lock={e.kind}
                className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 text-meta"
              >
                <span className="min-w-0 wrap-anywhere">
                  <strong>{target}</strong> · {scope}
                </span>
                <button
                  type="button"
                  className="min-h-11 cursor-pointer px-1 text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
                  onClick={() => apply(edits.filter((_, index) => index !== i))}
                >
                  {t("Restore automatic", "恢复自动")}
                  <span className="sr-only"> {target}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}

export function PartialAdoption({
  input,
  preview,
  locale,
  edits,
  busy,
  apply,
  option,
  diff,
}: Props & { option: StudyPlan; diff: StudyDiff }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [chosen, choose] = useState<string[]>([]);
  const codes = new Set(
    [...diff.moved, ...diff.campusChanged, ...diff.added].map((r) => r.code),
  );
  const choices = option.picks.filter((p) => codes.has(p.code));
  const list = choices.filter((c) => chosen.includes(c.code));
  const recompute = () => {
    const pools = studyPools(input, option);
    let next = edits;
    for (const p of list) {
      const pool = pools.get(p.code);
      if (pool && diff.added.some((c) => c.code === p.code)) {
        next = updateEdits(
          next,
          { kind: "pool", path: pool.path, codes: pool.active },
          pool,
        );
      }
      const prior = preview.picks.find((c) => c.code === p.code);
      next = updateEdits(next, place(input, p, prior?.term));
    }
    apply(next);
  };
  if (!choices.length) return null;
  return (
    <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0">
      <legend className="text-meta font-medium">
        {t("Test individual placements", "选取部分安排试算")}
      </legend>
      <div className="grid max-h-52 min-w-0 gap-x-2 overflow-auto @min-[580px]/comparison:grid-cols-2">
        {choices.map((p) => (
          <label
            key={p.code}
            className="flex min-h-11 cursor-pointer items-center gap-2 text-meta tabular-nums"
          >
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-primary"
              checked={chosen.includes(p.code)}
              onChange={(e) =>
                choose(
                  e.target.checked
                    ? [...chosen, p.code]
                    : chosen.filter((c) => c !== p.code),
                )
              }
            />
            {p.code} · {localizedTermCode(p.term, locale)} ·{" "}
            {p.campus ?? homeFor(input, p.term)}
          </label>
        ))}
      </div>
      <p className="mt-0 mb-2 text-meta text-muted-foreground">
        {t(
          "Rechecks the whole plan. An elective swap may also change its group.",
          "会重新核对整份方案。更换选修课可能会同时调整所在的选修组。",
        )}
      </p>
      <Button
        type="button"
        variant="outline"
        disabled={!list.length}
        data-adopt-selection=""
        onClick={recompute}
      >
        {t("Recalculate selection", "按所选安排重算")} · {list.length}
      </Button>
    </fieldset>
  );
}
