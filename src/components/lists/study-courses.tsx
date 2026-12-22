import { ChoiceSelect } from "@/components/ui/choice-select";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { useState } from "react";
import type { Study, StudyCourse, ListGroup } from "@/lib/lists/model";
import { text, type Locale } from "@/lib/i18n";
import { semesterLabel } from "@/lib/planning/workspace";
import { periodLabel } from "@/lib/planning/degree-policy";
import { entryYears } from "@/lib/lists/pathway-comparison";
import { areas } from "@/components/planning/degree-checklist";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
type Version = Study["versions"][number];
const terms = entryYears.flatMap((y) =>
  [2, 4, 8].map((n) => String((y - 1900) * 10 + n)),
);
const control =
  "block w-full min-w-0 rounded-lg border border-[#ded7ce] bg-white px-2 py-2 text-control text-foreground";
const parseCodes = (value: string) =>
  value
    ? value
        .toUpperCase()
        .split(/[,，]/)
        .map((s) => s.trimStart())
    : [];
export function StudyCourses({
  version,
  locale,
  groups,
  change,
}: {
  version: Version;
  locale: Locale;
  groups: ListGroup[];
  change: (v: Partial<Version>) => void;
}) {
  const t = (a: string, b: string) => text(locale, a, b);
  const { courses, transfer } = version;
  const [focused, focus] = useState<number | null>(courses.length ? 0 : null);
  const [period, select] = useState(courses[0]?.period ?? "1268");
  const rows = courses
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.period === period);
  const selected = rows.find(({ i }) => i === focused);
  const available = groups
    .flatMap((g) => g.items)
    .filter(
      (i) => !courses.some((c) => c.code === i.subject + " " + i.catalogNumber),
    );
  const name = (value: string) => semesterLabel(periodLabel(value), locale);
  function move(k: string) {
    select(k);
    focus(null);
  }
  function add(code = "", title = "") {
    change({
      courses: [
        ...courses,
        {
          code,
          title,
          period,
          hours: 0,
          areas: [],
          requirement: "",
          next: [],
          options: [],
          review: false,
        },
      ],
    });
    focus(courses.length);
  }
  const when = (
    value: string,
    onChange: (k: string) => void,
    label: string,
  ) => (
    <ChoiceSelect
      aria-label={label}
      value={value}
      className="w-full bg-white"
      onValueChange={(value) => onChange(value)}
    >
      {[...new Set([...terms, value])].sort().map((k) => (
        <option key={k} value={k}>
          {name(k)}
        </option>
      ))}
    </ChoiceSelect>
  );
  function edit(c: StudyCourse, i: number) {
    const external = !!transfer && transfer.code === c.code;
    function patch(v: Partial<StudyCourse>) {
      change({
        courses: courses.map((a, j) => (i === j ? { ...a, ...v } : a)),
        ...(external &&
          v.code !== undefined && {
            transfer: { code: v.code, fallback: transfer!.fallback },
          }),
      });
    }
    return (
      <div className="grid grid-cols-1 gap-2 rounded-lg bg-[#faf7f2] p-3 text-meta text-muted-foreground">
        <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2">
          <label>
            {t("Course number", "课程代码")}
            <Input
              className={control}
              value={c.code}
              placeholder="MATH 1151"
              maxLength={c.code.startsWith("@") ? 120 : 24}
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
              patch({ period: k });
              select(k);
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
        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              change({
                courses: courses.filter((_, j) => i !== j),
                ...(external && { transfer: undefined }),
              });
              focus(null);
            }}
          >
            {t("Remove", "移除课程")}
          </Button>
          <Button type="button" size="sm" onClick={() => focus(null)}>
            {t("Done", "完成")}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {[...new Set([period, ...courses.map((c) => c.period)])]
          .sort()
          .map((k) => (
            <button
              type="button"
              key={k}
              aria-pressed={period === k}
              className="grid shrink-0 gap-1 rounded-lg border bg-white px-3 py-2 text-left text-meta aria-pressed:border-[#282233] aria-pressed:bg-[#282233] aria-pressed:text-white"
              onClick={() => move(k)}
            >
              {name(k)}
              <b>
                {courses
                  .filter((c) => c.period === k)
                  .reduce((s, c) => s + c.hours, 0)}{" "}
                {t("credits", "学分")}
              </b>
            </button>
          ))}
      </div>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          {when(period, move, t("Editing term", "编排学期"))}
        </div>
        <Button
          variant="outline"
          size="sm"
          type="button"
          disabled={courses.length >= 100}
          onClick={() => add()}
        >
          <Iconify iconify="lucide:plus" />
          {t("Course", "添加课程")}
        </Button>
      </div>
      {!!available.length && (
        <ChoiceSelect
          className="w-full bg-white"
          value=""
          aria-label={t("Add from list", "从课单添加")}
          onValueChange={(value) => {
            const a = available[Number(value)];
            add(a.subject + " " + a.catalogNumber, a.title);
          }}
          disabled={courses.length >= 100}
        >
          <option value="" disabled>
            {t("Add from a course group", "从课程分区添加到本学期")}
          </option>
          {available.map((c, i) => (
            <option key={c.id} value={i}>
              {c.subject} {c.catalogNumber} · {c.title}
            </option>
          ))}
        </ChoiceSelect>
      )}
      <div className="grid min-w-0 grid-cols-1 divide-y">
        {rows.map(({ c, i }) => (
          <button
            type="button"
            className="flex min-h-11 min-w-0 items-center gap-2 px-1 text-left hover:bg-stone-50 aria-pressed:text-primary"
            key={i}
            aria-pressed={i === focused}
            onClick={() => focus(i)}
          >
            <strong className="max-w-[56%] truncate">
              {c.code.startsWith("@")
                ? t("Reserved", "预留")
                : c.code || t("New", "新课程")}
            </strong>
            <span className="min-w-0 flex-1 truncate text-meta">{c.title}</span>
            <span>{c.hours}</span>
            <Iconify iconify="lucide:pencil" size={14} />
          </button>
        ))}
      </div>
      {selected && edit(selected.c, selected.i)}
    </>
  );
}
