import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { SearchField } from "@/components/ui/search-field";
import { text, type Locale } from "@/lib/i18n";
import {
  degreeDestinations,
  programStage,
  transitionOrigin,
} from "@/lib/planning/program-stage";
import { transitionBlock } from "@/lib/planning/transition-policy";
import type { RefProgram } from "@/lib/planning/reference-model";
import type { Plan } from "@/lib/planning/model";
import {
  explorationDirectory as snapshot,
  explorationFields,
  explorationMatch,
} from "@/lib/planning/exploration-fields";
import { isBachelorProgram } from "@/lib/planning/degree-policy";

const labels: Record<string, [string, string]> = {
  EXPLORING: ["All fields", "全部方向"],
  "AID-PRE": ["Arts & creativity", "艺术与创意"],
  "BCC-PRE": ["Behavior & culture", "行为与文化"],
  "EDUPUB-PRE": ["Education & public service", "教育与公共服务"],
  "HLTHPR-PRE": ["Health Professions", "健康职业"],
  "MIEXPL-PRE": ["Management & industry", "管理与产业"],
  "SCITEC-PRE": ["Science & technology", "科学与技术"],
};
export const fieldLabel = (code: string, locale: Locale) =>
  Object.hasOwn(labels, code) ? text(locale, ...labels[code]) : code;
export function FieldLinks({ code, locale }: { code: string; locale: Locale }) {
  const fields = explorationFields(code);
  if (!fields.length) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-meta">
      {text(locale, "Related EXP areas", "关联探索方向")}
      {fields.map((f) => (
        <a
          key={f.code}
          href={f.source}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-card px-2 text-[#494172] underline underline-offset-4"
        >
          {fieldLabel(f.code, locale)}
          {f.kind === "related" && text(locale, " · suggested", " · 建议")}{" "}
          <Iconify iconify="lucide:arrow-up-right" size={14} />
        </a>
      ))}
    </div>
  );
}

type Props = {
  programs: RefProgram[];
  locale: Locale;
  plan: Plan;
  select: (p: RefProgram) => void;
};
const nursing: Record<string, [string, string]> = {
  "NURSING-BS": ["Traditional BSN", "传统护理本科"],
  "RNNURS-BS": ["RN to BSN", "注册护士升本科"],
  "ACCLNUR-BS": ["Accelerated BSN", "加速护理本科"],
  "LPNNURS-BS": ["LPN to BSN", "执业护士转本科"],
  "NUR-PRE": ["Pre-Nursing", "护理预专业"],
};
export function routeAlias(code: string, locale: Locale) {
  const item = nursing[code];
  return item ? text(locale, ...item) : "";
}
export function programKeywords(p: RefProgram) {
  const track = snapshot.tracks.find((item) => item.code === p.code);
  return [
    routeAlias(p.code, "zh"),
    routeAlias(p.code, "en"),
    ...(track
      ? [
          track.name,
          fieldLabel(p.code, "zh"),
          fieldLabel(p.code, "en"),
          "EXP 未定专业 探索方向 Exploring",
        ]
      : []),
  ];
}
export function CurrentStage({ plan, programs, locale, select }: Props) {
  const t = (a: string, b: string) => text(locale, a, b);
  const origin = transitionOrigin(plan);
  const p = programs.find(
    (item) => item.code === (origin?.code ?? "EXPLORING"),
  );
  if (!p) return null;
  return (
    <button
      type="button"
      data-current-stage=""
      onClick={() => select(p)}
      className="mb-2 flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg bg-[#efedf9] px-3 py-2 text-start text-control text-[#494172] transition-colors hover:bg-[#e6e1f6] focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Iconify iconify="lucide:compass" size={19} />
      <span className="min-w-0 flex-1 wrap-anywhere">
        {origin ? (
          <>
            <strong>{p.code}</strong>
            {" · "}
            {t(
              "Current track. Choose a degree to plan without changing your record.",
              "当前是过渡阶段，选择目标专业试排会保留原学籍。",
            )}
          </>
        ) : (
          t("Undecided? Explore degree options", "专业还没定？看看可选方向")
        )}
      </span>
      <Iconify iconify="lucide:chevron-right" size={16} />
    </button>
  );
}

export function ExplorationHub({
  programs,
  program,
  locale,
  select,
  plan,
}: Props & { program: RefProgram }) {
  const t = (a: string, b: string) => text(locale, a, b);
  const [query, setQuery] = useState("");
  const [limit, show] = useState(6);
  const [area, setArea] = useState(program.code);
  const track = snapshot.tracks.find((x) => x.code === area);
  const offered = useMemo(
    () => new Set(degreeDestinations(programs, "EXPLORING").map((p) => p.id)),
    [programs],
  );
  const results = useMemo(() => {
    const all = programs.filter(isBachelorProgram);
    const related = degreeDestinations(programs, program.code);
    const suggested = new Set(related.map((p) => p.id));
    const exact = query.trim().toLowerCase();
    const score = (p: RefProgram) => {
      const linked = explorationMatch(p.code, area);
      return (
        Number(
          [
            p.title,
            p.code,
            routeAlias(p.code, "en"),
            routeAlias(p.code, "zh"),
          ].some((str) => exact && str.toLowerCase() === exact),
        ) *
          32 +
        (track
          ? linked === "listed"
            ? 8
            : linked === "related"
              ? 4
              : 0
          : Number(suggested.has(p.id)) * 8) +
        Number(offered.has(p.id)) * 2
      );
    };
    const terms = query.toLowerCase().trim().split(/\s+/);
    return all
      .filter((p) => {
        if (
          !exact &&
          track &&
          area !== "EXPLORING" &&
          !explorationMatch(p.code, area)
        )
          return false;
        const text = [
          p.title,
          p.fullName,
          p.code,
          p.college,
          ...programKeywords(p),
        ]
          .join(" ")
          .toLowerCase();
        return terms.every((q) => text.includes(q));
      })
      .sort((a, b) => score(b) - score(a) || a.title.localeCompare(b.title));
  }, [query, track, area, program, programs, offered]);
  const isPre = programStage(program) === "pre";
  const { firstYear, honorsOrAthlete, change } = snapshot.timeline;
  return (
    <section
      data-exploration-hub=""
      className="mb-4 grid min-w-0 gap-3 rounded-xl border border-[#cfc9e9] bg-[#f6f4fc] p-3 @min-[680px]/ref:p-4"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e3ddf9] text-[#55438c]">
          <Iconify iconify="lucide:compass" size={23} />
        </span>
        <div className="min-w-0">
          <h3 className="m-0 text-card-title font-semibold text-[#403568]">
            {isPre
              ? t("Plan beyond the pre-major", "从预专业规划到正式专业")
              : t("Choose a degree to try", "选择想试排的毕业专业")}
          </h3>
          <p className="m-0 mt-1 text-control text-[#544f68]">
            {program.code} ·{" "}
            {t(
              "This is a starting point. Previewing another program leaves your OSU record intact.",
              "这是当前阶段，不能单独授予学位。试排其他专业不会更改学籍。",
            )}
          </p>
          {track && (
            <details className="mt-1 text-control text-[#494172]">
              <summary className="cursor-pointer py-1.5 font-medium">
                {t("EXP time limits & first courses", "探索期限与入门课")}
              </summary>
              <p className="m-0 max-w-prose">
                {t(
                  "Count spring and autumn from when you joined EXP.",
                  "从进入 EXP 的学期起算，暑期不计。",
                )}{" "}
                {t("First year", "普通新生")} {firstYear} ·{" "}
                {t("Honors or athletes", "荣誉或校队新生")} {honorsOrAthlete} ·{" "}
                {t(
                  "Entering through a major change, campus change or transfer",
                  "转专业、转校区或转学进入",
                )}{" "}
                {change} {t("terms", "学期")}
              </p>
              <div className="my-2 flex flex-wrap gap-2">
                {Object.entries(snapshot.survey).map(([key, s]) => (
                  <a
                    key={key}
                    className="inline-flex min-h-10 items-center gap-1 rounded-md bg-card px-2 text-meta underline underline-offset-4"
                    href={s.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {key === "firstYear"
                      ? t("First year", "新生")
                      : key === "transfer"
                        ? t("Transfer", "外校转入")
                        : t("Campus change", "转校区")}{" "}
                    · {s.course} {s.optional ? t("(optional)", "（可选）") : ""}{" "}
                    <Iconify iconify="lucide:arrow-up-right" size={14} />
                  </a>
                ))}
              </div>
              <p className="my-1">
                <a
                  href={snapshot.urls.undecided}
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-4"
                >
                  {t("OSU admission guidance", "OSU 招生说明")}
                  <Iconify
                    iconify="lucide:arrow-up-right"
                    size={14}
                    className="inline"
                  />
                </a>{" "}
                ·{" "}
                {t(
                  "International applicants cannot declare EXP or undecided at admission.",
                  "国际申请人入学申请时不能申报 EXP 或未定专业。",
                )}
              </p>
              <a
                className="inline-flex min-h-10 items-center gap-1 underline underline-offset-4"
                target="_blank"
                rel="noreferrer"
                href={track.url}
              >
                {track.name}
                <Iconify iconify="lucide:arrow-up-right" size={14} />
              </a>
            </details>
          )}
        </div>
      </div>
      {track && (
        <div
          className="flex max-w-full flex-wrap gap-1.5"
          role="group"
          aria-label={t("Browse EXP areas", "按探索方向浏览")}
        >
          {snapshot.tracks.map((x) => (
            <Button
              key={x.code}
              data-track-code={x.code}
              variant="outline"
              aria-pressed={x.code === area}
              className="min-h-10 rounded-full px-3 text-meta aria-pressed:border-[#514676] aria-pressed:bg-[#514676] aria-pressed:text-white"
              onClick={() => {
                setArea(x.code);
                setQuery("");
                show(6);
              }}
            >
              {fieldLabel(x.code, locale)}
            </Button>
          ))}
        </div>
      )}
      <label className="grid min-w-0 gap-1 text-meta font-medium text-[#494172]">
        {t("Search all bachelor’s degrees", "搜索所有本科专业")}
        <SearchField
          appearance="field"
          autoComplete="off"
          value={query}
          onValueChange={(s) => {
            setQuery(s);
            show(6);
          }}
          placeholder={t(
            "Search by major, code or college",
            "搜索专业名称、代码或学院",
          )}
        />
      </label>
      <div className="grid min-w-0 gap-2 @min-[660px]/ref:grid-cols-2 @min-[1050px]/ref:grid-cols-3">
        {results.slice(0, limit).map((p) => {
          const blocked = transitionBlock(plan, p);
          const fields = explorationFields(p.code);
          return (
            <button
              type="button"
              key={p.id}
              data-target-code={p.code}
              onClick={() => select(p)}
              className="grid min-h-16 min-w-0 cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 rounded-lg border border-[#ddd9ec] bg-card px-3 py-2.5 text-start hover:border-[#706495] focus-visible:ring-2 focus-visible:ring-ring"
            >
              <strong className="text-control wrap-anywhere">
                {routeAlias(p.code, locale) || p.title}
              </strong>
              <Iconify
                iconify="lucide:arrow-up-right"
                size={16}
                className="row-span-2 text-[#55438c]"
              />
              <span className="text-meta wrap-anywhere text-muted-foreground">
                {p.code} ·{" "}
                {blocked
                  ? t("First-year entry only", "限入学新生")
                  : !offered.has(p.id)
                    ? t("View requirements only", "仅查看要求")
                    : p.college}
              </span>
              {fields.length > 0 && (
                <span className="col-span-full flex flex-wrap gap-1 text-meta text-[#55438c]">
                  {fields.map((f) => (
                    <span
                      data-field-code={f.code}
                      key={f.code}
                      className="rounded-md bg-[#f2f0fa] px-1.5 py-0.5"
                    >
                      {fieldLabel(f.code, locale)}
                      {f.kind === "related" && t(" · suggested", " · 建议")}
                    </span>
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {!results.length && (
        <p role="status" className="m-0 text-control">
          {t(
            "No available bachelor’s degree matches. Try another name or code.",
            "未匹配到可排的本科专业，请换名称或专业代码试试。",
          )}
        </p>
      )}
      {results.length > limit && (
        <Button variant="ghost" onClick={() => show(limit + 12)}>
          {t("More degrees", "更多专业")} · {limit} / {results.length}
        </Button>
      )}
    </section>
  );
}
