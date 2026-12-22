import { useEffect, useRef, useState } from "react";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { campusOptions, text, type Locale } from "@/lib/i18n";
import { studySchema, type ListContent, type Study } from "@/lib/lists/model";
import { studyFrom } from "@/lib/lists/study";
import type { PathwaySummary } from "@/lib/lists/pathway-index";
import type { Pathway } from "@/lib/lists/pathway-schedule";
import { StudyCourses } from "./study-courses";
import { StudySettings } from "./study-settings";

type Props = {
  content: ListContent;
  update: (value: Partial<ListContent>) => void;
  locale: Locale;
};
async function readProgram(
  code: string,
  signal?: AbortSignal,
): Promise<Pathway> {
  const response = await fetch(
    "/api/pathways?major=" + encodeURIComponent(code),
    { signal },
  );
  if (!response.ok) throw Error("unavailable");
  const { program } = await response.json();
  if (program?.code !== code) throw Error("unknown_program");
  return program;
}
export function StudyEditor({ content, update, locale }: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const data = content.study;
  const [view, setView] = useState<"courses" | "settings" | "rules">("courses");
  const [selected, select] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [programs, setPrograms] = useState<PathwaySummary[]>();
  const [program, setProgram] = useState("");
  const [reference, remember] = useState<Pathway>();
  const [busy, loading] = useState(false);
  const [error, report] = useState(false);
  const latest = useRef(content);
  useEffect(() => {
    latest.current = content;
  }, [content]);
  const code = data?.program;
  useEffect(() => {
    if (!code || reference?.code === code) return;
    const controller = new AbortController();
    readProgram(code, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) remember(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) report(true);
      });
    return () => controller.abort();
  }, [code, reference?.code]);
  async function request() {
    loading(true);
    report(false);
    try {
      if (!programs) {
        const response = await fetch("/api/pathways");
        if (!response.ok) throw Error("unavailable");
        const list = await response.json();
        if (!list.programs?.length) throw Error("empty");
        setPrograms(list.programs);
        return;
      }
      const source = await readProgram(program);
      const current = latest.current;
      if (current.study !== data) return;
      const study = data
        ? {
            ...data,
            program: source.code,
            versionLabel: source.versionLabel,
            minimum: data.minimum || source.minimum,
            track: data.track || t(source.track, source.trackZh),
            sources: data.sources.length ? data.sources : source.sources,
          }
        : studySchema.parse(studyFrom(source, locale));
      remember(source);
      update({
        study,
        ...(!current.title.trim() && {
          title: t(source.title, source.titleZh),
        }),
        ...(!current.major && { major: t(source.title, source.titleZh) }),
      });
      if (!data) {
        select(0);
        setView("courses");
      }
    } catch {
      report(true);
    } finally {
      loading(false);
    }
  }
  function create() {
    const study: Study = {
      program: "",
      minimum: 0,
      versionLabel: "",
      campus: "COL",
      track: "",
      sources: [],
      assumptions: "",
      versions: [
        {
          name: t("Main plan", "主方案"),
          note: "",
          checks: [],
          gaps: [],
          courses: [],
        },
      ],
    };
    update({
      study,
      ...(!content.title.trim() && {
        title: t("My semester plan", "我的学期规划"),
      }),
    });
    select(0);
    setView("courses");
  }

  const heading = (
    <h2 className="flex items-center gap-2 text-card-title font-semibold text-slate-900">
      <Iconify
        iconify="lucide:calendar-days"
        className="text-teal-700"
        size={19}
      />
      {t("Semester plans", "分学期编排")}
    </h2>
  );
  const chooseProgram = (
    <>
      {programs ? (
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2">
          <ChoiceSelect
            aria-label={t("Major template", "专业模板")}
            className="min-h-11 min-w-32 flex-1 rounded-xl border-slate-200 bg-white"
            disabled={busy}
            value={program}
            onValueChange={setProgram}
          >
            <option value="">{t("Select major", "选择专业")}</option>
            {programs.map((p) => (
              <option key={p.code} value={p.code}>
                {t(p.title, p.titleZh)} · {p.variants.length}
              </option>
            ))}
          </ChoiceSelect>
          <Button
            type="button"
            size="sm"
            className="min-h-11 bg-teal-800 text-white hover:bg-teal-900"
            disabled={busy || !program}
            onClick={() => void request()}
          >
            {busy
              ? t("Loading…", "载入中…")
              : data
                ? t("Use program", "使用专业")
                : t("Import versions", "导入版本")}
          </Button>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-left font-medium text-teal-800 hover:bg-teal-100 disabled:opacity-50"
          onClick={() => void request()}
        >
          <Iconify iconify="lucide:library-big" size={17} />
          {busy
            ? t("Loading…", "载入中…")
            : data
              ? t("Select program", "选择专业")
              : t("Use a major template", "使用专业模板")}
          <Iconify iconify="lucide:chevron-right" size={16} />
        </button>
      )}
      {error && (
        <p role="alert" className="text-meta text-amber-900">
          {t(
            "Program data is unavailable. You can still search for courses.",
            "专业资料暂不可用，仍可直接搜索课程。",
          )}
        </p>
      )}
    </>
  );
  if (!data)
    return (
      <section
        data-study-entry=""
        className="my-5 grid min-w-0 grid-cols-1 gap-2 rounded-2xl border border-teal-100 bg-gradient-to-br from-teal-50 via-white to-sky-50 p-4 text-control sm:p-5"
      >
        {heading}
        <p className="text-control text-slate-600">
          {t(
            "Choose a semester, then search by course number, title or instructor.",
            "选好学期，输入课号、课程名或教师即可添加。",
          )}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button
            type="button"
            size="sm"
            disabled={busy}
            className="min-h-11 rounded-lg bg-teal-800 px-3 text-white hover:bg-teal-900"
            onClick={create}
          >
            <Iconify iconify="lucide:plus" />
            {t("Blank plan", "空白方案")}
          </Button>
          {chooseProgram}
        </div>
      </section>
    );
  const versions = data.versions,
    index = Math.min(selected, versions.length - 1),
    version = versions[index];
  const edit = (patch: Partial<Study>) =>
    update({ study: { ...data, ...patch } });
  const change = (patch: Partial<typeof version>) =>
    edit({
      versions: versions.map((v, i) => (i === index ? { ...v, ...patch } : v)),
    });
  const validation = studySchema.safeParse(data);
  const issue = validation.error?.issues[0].path ?? [];
  const issueAt = typeof issue[1] === "number" ? issue[1] : 0;

  const count = version.courses.length;
  const termCount = new Set(version.courses.map((c) => c.period)).size;
  const total = +version.courses
    .reduce((sum, c) => sum + (Number.isFinite(c.hours) ? c.hours : 0), 0)
    .toFixed(2);
  return (
    <section
      data-study-editor=""
      className="my-5 grid min-w-0 grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-gradient-to-b from-[#eff8f7] to-slate-50 p-3 text-control sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {heading}
        {view === "courses" && (
          <label className="inline-flex min-w-0 items-center gap-1.5 text-meta text-slate-600">
            <Iconify
              iconify="lucide:map-pin"
              size={15}
              className="max-[360px]:hidden"
            />
            <ChoiceSelect
              className="min-h-9 rounded-lg border-slate-200 bg-white"
              aria-label={t("Planning campus", "编排校区")}
              value={data.campus}
              onValueChange={(v) =>
                edit({
                  campus: v as Study["campus"],
                  versions: versions.map((a) => ({
                    ...a,
                    courses: a.courses.map((c) => ({ ...c, review: true })),
                  })),
                })
              }
            >
              {campusOptions.map((c) => (
                <option key={c.value} value={c.value.toUpperCase()}>
                  {c[locale]}
                </option>
              ))}
            </ChoiceSelect>
          </label>
        )}
      </div>
      {(count > 0 || data.program) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-meta text-slate-600">
          {data.program && (
            <span>
              {data.program} {data.versionLabel}
            </span>
          )}
          {count > 0 && (
            <span className="text-meta text-slate-600 tabular-nums">
              {termCount} {t(termCount === 1 ? "term" : "terms", "个学期")} ·{" "}
              {count} {t(count === 1 ? "course" : "courses", "门课")} ·{" "}
              <strong className="text-teal-800">
                {total} {t("credits", "学分")}
              </strong>
            </span>
          )}
        </div>
      )}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-1.5">
        <ChoiceSelect
          className="min-h-10 w-full min-w-0 rounded-lg border-slate-200 bg-white px-2 text-slate-800"
          aria-label={t("Edit version", "编辑版本")}
          value={index}
          onValueChange={(value) => {
            select(+value);
            setConfirm(false);
          }}
        >
          {versions.map((v, i) => (
            <option key={i} value={i}>
              {i + 1}. {v.name}
            </option>
          ))}
        </ChoiceSelect>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={versions.length >= 16}
          onClick={() => {
            edit({
              versions: [
                ...versions,
                {
                  ...version,
                  name: version.name.slice(0, 90) + t(" copy", " 副本"),
                },
              ],
            });
            select(versions.length);
            setConfirm(false);
          }}
        >
          <Iconify iconify="lucide:copy" />
          <span className="max-[360px]:sr-only">
            {t("Duplicate", "复制版本")}
          </span>
        </Button>
        <Button
          type="button"
          size="icon"
          aria-label={t("Remove version", "删除版本")}
          variant="ghost"
          onClick={() => setConfirm(!confirm)}
        >
          <Iconify iconify="lucide:trash2" />
        </Button>
      </div>
      {confirm && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-rose-50 p-2">
          <span>
            {versions.length === 1
              ? t(
                  "Remove semester plans from this list?",
                  "移除本课单的学期编排？",
                )
              : t("Delete this version?", "删除当前版本？")}
          </span>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              const remaining = versions.filter((_, i) => i !== index);
              if (remaining.length) edit({ versions: remaining });
              else update({ study: undefined });
              select(0);
              setConfirm(false);
            }}
          >
            {t("Remove", "确认删除")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setConfirm(false)}
          >
            {t("Cancel", "取消")}
          </Button>
        </div>
      )}
      <div className="flex min-w-0 gap-2 overflow-x-auto border-b border-slate-200 sm:gap-5">
        {(["courses", "rules", "settings"] as const).map((tab, i) => (
          <button
            key={tab}
            type="button"
            aria-pressed={view === tab}
            className="min-h-11 flex-1 border-b-2 border-transparent px-0.5 text-meta leading-tight font-medium text-slate-600 hover:text-teal-700 aria-pressed:border-teal-700 aria-pressed:text-teal-800 sm:flex-none sm:text-control"
            onClick={() => setView(tab)}
          >
            {
              [
                t("Schedule", "课程安排"),
                t("Version & checks", "版本与要求"),
                t("Shared settings", "共用信息"),
              ][i]
            }
          </button>
        ))}
      </div>

      {view === "courses" ? (
        <>
          <StudyCourses
            key={index}
            version={version}
            study={data}
            reference={reference}
            term={content.term}
            locale={locale}
            groups={content.groups}
            change={change}
          />
        </>
      ) : (
        <StudySettings
          locale={locale}
          view={view}
          version={version}
          data={data}
          change={change}
          edit={edit}
          programChoice={chooseProgram}
        />
      )}
      {!validation.success && (
        <p
          tabIndex={-1}
          id="study-invalid"
          className={
            count === 0
              ? "sr-only focus:not-sr-only focus:scroll-mt-48"
              : "scroll-mt-48 rounded-lg bg-orange-50 p-2 text-meta text-orange-900"
          }
        >
          {issue[0] === "sources"
            ? t(
                "Check the HTTPS links in Shared settings.",
                "请检查共用信息里的 HTTPS 依据链接。",
              )
            : issue[0] === "versions" && versions[issueAt]
              ? versions[issueAt].name +
                " · " +
                (!versions[issueAt].courses.length
                  ? t("Add a course to save this plan.", "请先添加一门课程。")
                  : (typeof issue[3] === "number"
                      ? t("Row ", "第 ") + (issue[3] + 1) + t(" · ", " 行 · ")
                      : "") +
                    t(
                      "Check the course number, title, credits and duplicate choices.",
                      "请核对课号、名称、学分和重复选项。",
                    ))
              : t(
                  "Check shared settings and the 300-course limit.",
                  "请核对共用信息与 300 门课程上限。",
                )}
        </p>
      )}
    </section>
  );
}
