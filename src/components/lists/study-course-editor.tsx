import { ChoiceSelect } from "@/components/ui/choice-select";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { useRef, useEffect } from "react";
import { courseQuery } from "@/lib/lists/course-finder";
import type { Study, StudyCourse } from "@/lib/lists/model";
import { text, type Locale } from "@/lib/i18n";
import { semesterLabel } from "@/lib/planning/workspace";
import { periodLabel } from "@/lib/planning/degree-policy";

import { areas } from "@/components/planning/degree-checklist";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
type Version = Study["versions"][number];
export const studyTerms = Array.from({ length: 20 }, (_, i) => 120 + i).flatMap(
  (y) => [2, 4, 8].map((n) => String(y) + n),
);
export function TermChoice({
  value,
  onChange,
  label,
  locale,
}: {
  value: string;
  onChange: (term: string) => void;
  label: string;
  locale: Locale;
}) {
  return (
    <ChoiceSelect
      aria-label={label}
      value={value}
      className="min-h-10 w-full rounded-lg border border-slate-200 bg-white font-medium"
      onValueChange={onChange}
    >
      {studyTerms.map((k) => (
        <option value={k} key={k}>
          {semesterLabel(periodLabel(k), locale)}
        </option>
      ))}
    </ChoiceSelect>
  );
}
const control =
  "block w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-2 text-control text-foreground";
const parseCodes = (value: string) =>
  value
    ? value
        .toUpperCase()
        .split(/[,，]/)
        .map((s) => s.trimStart())
    : [];
export function StudyCourseEditor({
  course: c,
  index: i,
  locale,
  version,
  change,
  close,
  move,
}: {
  course: StudyCourse;
  index: number;
  locale: Locale;
  version: Version;
  change: (patch: Partial<Version>) => void;
  close: () => void;
  move: (term: string) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const period = c.period;
  const when = (term: string, change: (term: string) => void, name: string) => (
    <TermChoice value={term} onChange={change} label={name} locale={locale} />
  );
  const { courses, transfer } = version;
  const external = !!transfer && transfer.code === c.code;
  const target = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const panel = target.current;
    panel?.scrollIntoView({ block: "nearest", behavior: "instant" });
    (panel?.querySelector("input") ?? panel)?.focus({ preventScroll: true });
  }, []);
  function patch(v: Partial<StudyCourse>) {
    change({
      courses: courses.map((a, j) => (i === j ? { ...a, ...v } : a)),
      ...(external &&
        v.code !== undefined && {
          transfer: { ...transfer!, code: v.code },
        }),
    });
  }
  return (
    <div
      ref={target}
      tabIndex={-1}
      className="my-2 grid min-w-0 grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-meta text-slate-700"
    >
      <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2">
        <label>
          {t("Course number", "课程代码")}
          <Input
            className={control}
            value={c.code}
            placeholder="MATH 1151"
            maxLength={c.code.startsWith("@") ? 120 : 24}
            onBlur={(e) => patch({ code: courseQuery(e.target.value) })}
            onChange={(e) => patch({ code: e.target.value.toUpperCase() })}
          />
        </label>
        <label>
          {t("Credits", "学分")}
          <Input
            className={control}
            inputMode="decimal"
            type="text"

            key={i}
            defaultValue={c.hours || ""}
            placeholder="0"
            onChange={(e) =>
              patch({ hours: Number(e.target.value.replace(",", ".")) })
            }
          />
        </label>
      </div>
      <label>
        {t("Course title", "课程名称")}
        <Input
          className={control}
          maxLength={300}
          value={c.title}
          onChange={(e) => patch({ title: e.target.value })}
        />
      </label>
      <label>
        {t("Move to", "移动至")}
        {when(
          period,
          (k) => {
            patch({ period: k, review: true });
            move(k);
          },
          t("Move to", "移动至"),
        )}
      </label>
      <div className="flex flex-wrap items-center gap-1">
        {c.areas.map((a) => (
          <button
            className="inline-flex h-8 items-center gap-1 rounded bg-emerald-100 px-2 font-medium text-emerald-900"
            type="button"
            key={a}
            onClick={() => patch({ areas: c.areas.filter((k) => k !== a) })}
          >
            {a} <Iconify size={14} iconify="lucide:x" />
          </button>
        ))}
        <ChoiceSelect
          aria-label={t("GE area", "通识类别")}
          className="min-w-28 flex-1 bg-white"
          value=""
          onValueChange={(value) => patch({ areas: [...c.areas, value] })}
        >
          <option value="" disabled>
            {t("Add a GE area", "标注通识类别")}
          </option>
          {Object.keys(areas)
            .filter(
              (a) =>
                /^(survey|CIV|S[12]|F[1-8]|T[1-9])$/.test(a) &&
                !c.areas.includes(a),
            )
            .map((a) => (
              <option value={a} key={a}>
                {a} · {t(...areas[a])}
              </option>
            ))}
        </ChoiceSelect>
      </div>
      <label>
        {t("BDP requirement or note", "BDP 要求或备注")}
        <Input
          className={control}
          value={c.requirement}
          maxLength={900}
          onChange={(e) => patch({ requirement: e.target.value })}
        />
      </label>
      {!external && (
        <label>
          {t("Alternatives · comma-separated", "备选课程 · 逗号分隔")}
          <Input
            className={control}
            value={c.options.join(", ")}
            placeholder="MATH 1151, MATH 1161"
            onChange={(e) => patch({ options: parseCodes(e.target.value) })}
          />
        </label>
      )}
      <label>
        {t("Next courses · comma-separated", "后续课程 · 逗号分隔")}
        <Input
          className={control}
          value={c.next.join(", ")}
          onChange={(e) => patch({ next: parseCodes(e.target.value) })}
        />
      </label>
      <div className="flex flex-wrap gap-3 text-control text-foreground">
        <label className="inline-flex min-h-9 items-center gap-1">
          <Switch
            checked={c.review}
            onCheckedChange={(checked) => patch({ review: checked })}
          />
          {t("Needs review", "待复核")}
        </label>
        {!c.code.startsWith("@") && (
          <label className="inline-flex min-h-9 items-center gap-1">
            <Switch
              checked={external}
              disabled={
                !c.code || (!!transfer && !external) || !!c.options.length
              }
              onCheckedChange={(checked) =>
                change({
                  transfer: checked
                    ? { code: c.code, fallback: c.period }
                    : undefined,
                })
              }
            />
            {t("Transfer target", "外修目标")}
            {!!c.options.length &&
              t(" · remove alternatives first", " · 需先移除备选")}
          </label>
        )}
      </div>
      {external && (
        <label>
          {t("OSU fallback term", "校内备选学期")}
          {when(
            transfer.fallback,
            (k) =>
              change({
                transfer: { ...transfer, code: c.code, fallback: k },
              }),
            t("Fallback term", "备选学期"),
          )}
        </label>
      )}
      <div className="flex justify-between gap-2 border-t pt-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-primary"
          onClick={() => {
            change({
              courses: courses.filter((_, j) => i !== j),
              ...(external && { transfer: undefined }),
            });
            close();
          }}
        >
          {t("Remove", "移除课程")}
        </Button>
        <Button type="button" size="sm" onClick={() => close()}>
          {t("Done", "完成")}
        </Button>
      </div>
    </div>
  );
}
