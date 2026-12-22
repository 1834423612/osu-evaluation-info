import { ChoiceSelect } from "@/components/ui/choice-select";
import { Input, Textarea } from "@/components/ui/input";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { campusOptions, text, type Locale } from "@/lib/i18n";
import { studySchema, type ListContent, type Study } from "@/lib/lists/model";
import { studyFrom } from "@/lib/lists/study";
import type { PathwaySummary } from "@/lib/lists/pathway-index";
import { StudyCourses } from "./study-courses";
type Props = {
  content: ListContent;
  update: (value: Partial<ListContent>) => void;
  locale: Locale;
};
const inputStyle =
  "mt-1 block w-full min-w-0 rounded-lg border border-[#ded7ce] bg-white px-2.5 py-2 text-control font-normal text-foreground focus-visible:outline-primary";
const lines = (s: string) => s.split("\n");
export function StudyEditor({ content, update, locale }: Props) {
  const t = (a: string, b: string) => text(locale, a, b);
  const [programs, setPrograms] = useState<PathwaySummary[]>();
  const [program, setProgram] = useState("");
  const [busy, loading] = useState(false);
  const [error, report] = useState(false);
  const [view, setView] = useState<"courses" | "settings" | "rules">("courses");
  const [selected, select] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const data = content.study;
  async function request(importing = false) {
    loading(true);
    report(false);
    try {
      const r = await fetch(
        "/api/pathways" +
          (importing ? "?major=" + encodeURIComponent(program) : ""),
      );
      if (!r.ok) throw Error("offline");
      const result = await r.json();
      if (!importing) setPrograms(result.programs);
      else {
        const study = studySchema.parse(studyFrom(result.program, locale));
        update({
          study,
          ...(!content.title.trim() && {
            title: t(result.program.title, result.program.titleZh),
          }),
          ...(!content.major && {
            major: t(result.program.title, result.program.titleZh),
          }),
        });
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
    update({ study });
    select(0);
    setView("courses");
  }
  const heading = (
    <h2 className="inline-flex items-center gap-2 text-card-title font-semibold">
      <Iconify iconify="lucide:calendar-days" />
      {t("Semester plans", "分学期编排")}
    </h2>
  );
  const failure = error && (
    <p role="alert" className="text-destructive">
      {t(
        "Could not load. Retry or start blank.",
        "加载失败，请重试或从空白开始。",
      )}
    </p>
  );
  if (!data)
    return (
      <section className="my-4 grid gap-2 rounded-xl border border-[#ded7ce] bg-[#fcfaf6] p-3 text-control sm:p-4">
        {heading}
        <p className="text-meta text-muted-foreground">
          {t(
            "Add a credit chart, alternatives and versions to compare.",
            "按学期看学分、设备选课、比较多个版本。",
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            type="button"
            variant="outline"
            disabled={busy}
            onClick={create}
          >
            <Iconify iconify="lucide:plus" />
            {t("Blank plan", "空白方案")}
          </Button>
          {!programs ? (
            <Button
              variant="ghost"
              size="sm"
              type="button"
              disabled={busy}
              onClick={() => void request()}
            >
              {t("Use a major template", "使用专业模板")}
              <Iconify iconify="lucide:chevron-right" />
            </Button>
          ) : (
            <>
              <ChoiceSelect
                aria-label={t("Major template", "专业模板")}
                className="min-h-10 min-w-0 flex-1 rounded-lg border bg-white px-2"
                disabled={busy}
                value={program}
                onValueChange={(value) => setProgram(value)}
              >
                <option value="">{t("Select major", "选择专业")}</option>
                {programs.map((p) => (
                  <option key={p.code} value={p.code}>
                    {t(p.title, p.titleZh)} · {p.variants.length}
                  </option>
                ))}
              </ChoiceSelect>
              <Button
                size="sm"
                type="button"
                disabled={busy || !program}
                onClick={() => void request(true)}
              >
                {busy
                  ? t("Loading…", "载入中…")
                  : t("Import versions", "导入版本")}
              </Button>
            </>
          )}
        </div>
        {failure}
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
  return (
    <section className="my-4 grid min-w-0 grid-cols-1 gap-3 rounded-xl border border-[#ddd6cd] bg-white px-3 py-4 text-control sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {heading}
        <span className="text-meta text-muted-foreground">
          {data.program} · {versions.length} {t("versions", "个版本")}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ChoiceSelect
          className="h-10 min-w-0 flex-1 rounded-lg border bg-[#fcfaf7] px-2"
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
          {t("Duplicate", "复制版本")}
        </Button>
        <Button
          type="button"
          size="icon"
          aria-label={t("Remove version", "删除版本")}
          variant="ghost"
          onClick={() => setConfirm(!confirm)}
        >
          <Iconify iconify="lucide:x" />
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
      <div className="flex gap-4 border-b">
        {(["courses", "rules", "settings"] as const).map((tab, i) => (
          <button
            key={tab}
            type="button"
            aria-pressed={view === tab}
            className="min-h-10 border-b-2 border-transparent text-meta font-medium text-muted-foreground aria-pressed:border-primary aria-pressed:text-primary"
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
      {view === "courses" && (
        <StudyCourses
          key={index}
          version={version}
          locale={locale}
          groups={content.groups}
          change={change}
        />
      )}
      {view === "rules" && (
        <>
          <label>
            {t("Version name", "版本名称")}
            <Input
              className={inputStyle}
              maxLength={100}
              value={version.name}
              onChange={(e) => change({ name: e.target.value })}
            />
          </label>
          <label>
            {t("Who this helps and why", "适合谁，如何安排")}
            <Textarea
              className={inputStyle}
              value={version.note}
              maxLength={1600}
              onChange={(e) => change({ note: e.target.value })}
            />
          </label>
          {(["checks", "gaps"] as const).map((k) => (
            <label key={k}>
              {k === "checks"
                ? t("Program checks · one per line", "专业核对 · 每行一条")
                : t("Open questions · one per line", "待确认要求 · 每行一条")}
              <Textarea
                className={inputStyle}
                rows={4}
                value={version[k].join("\n")}
                onChange={(e) => change({ [k]: lines(e.target.value) })}
              />
            </label>
          ))}
        </>
      )}
      {view === "settings" && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <label>
              {t("Campus", "校区")}
              <ChoiceSelect
                value={data.campus}
                className="mt-1 w-full bg-white"
                onValueChange={(value) =>
                  edit({ campus: value as Study["campus"] })
                }
              >
                {campusOptions.map((c) => (
                  <option value={c.value.toUpperCase()} key={c.value}>
                    {c[locale]}
                  </option>
                ))}
              </ChoiceSelect>
            </label>
            <label>
              {t("Degree minimum", "学分目标")}
              <Input
                className={inputStyle}
                inputMode="decimal"
                type="text"

                defaultValue={data.minimum || ""}
                placeholder={t("Optional", "选填")}
                onChange={(e) => edit({ minimum: Number(e.target.value) })}
              />
            </label>
          </div>
          <label>
            {t("Track", "专业方向")}
            <Input
              className={inputStyle}
              maxLength={280}
              value={data.track}
              onChange={(e) => edit({ track: e.target.value })}
            />
          </label>
          <label>
            {t("BDP edition", "BDP 版本")}
            <Input
              className={inputStyle}
              maxLength={60}
              placeholder="AU2024"
              value={data.versionLabel}
              onChange={(e) => edit({ versionLabel: e.target.value })}
            />
          </label>
          <label>
            {t("Assumptions", "编排前提")}
            <Textarea
              className={inputStyle}
              value={data.assumptions}
              maxLength={4000}
              onChange={(e) => edit({ assumptions: e.target.value })}
            />
          </label>
          <label>
            {t(
              "Source links · one HTTPS address per line",
              "依据链接 · 每行一条 HTTPS 地址",
            )}
            <Textarea
              className={inputStyle}
              rows={4}
              value={data.sources.join("\n")}
              onChange={(e) =>
                edit({ sources: e.target.value ? lines(e.target.value) : [] })
              }
            />
          </label>
        </>
      )}
      {!validation.success && (
        <p
          tabIndex={-1}
          id="study-invalid"
          className="scroll-mt-40 rounded-lg bg-orange-50 p-2 text-meta text-orange-900"
        >
          {issue[0] === "sources"
            ? t("Check each HTTPS source address.", "请检查每行 HTTPS 链接。")
            : issue[0] === "versions"
              ? versions[issueAt]?.name +
                " · " +
                (typeof issue[3] === "number"
                  ? t("Row ", "第 ") + (issue[3] + 1) + t(" · ", " 行 · ")
                  : "") +
                t(
                  "Check version name, course numbers, credit hours and duplicates. Include at least one course.",
                  "请检查版本名、课号、学分及重复选项，至少安排一门课。",
                )
              : t(
                  "Check shared fields or reduce to 300 distinct courses.",
                  "请核对共用信息，课程总数不超过 300 门。",
                )}
        </p>
      )}
    </section>
  );
}
