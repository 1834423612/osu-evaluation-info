"use client";
import { useId } from "react";
import { text, type Locale, localizedCampus } from "@/lib/i18n";
import { Iconify } from "@/components/ui/icons";
import { semesterLabel } from "@/lib/planning/workspace";
import {
  periodLabel,
  type StudyPlan,
  type StudyInput,
  type StudyIssue,
} from "@/lib/planning/reference-solver";

function issueText(issue: StudyIssue, locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  return {
    condition: t("Conditions to verify", "需复核适用条件"),
    check: t("Additional check", "附加核查"),
    unavailable: t(
      "Not enough eligible choices in this catalog and time range",
      "当前目录及时间范围内可用选项不足",
    ),
    manual: t("Requires individual review", "需人工确认"),
    duplicate: t("Overlapping choice or exclusion", "选项重复或互斥"),
    capacity: t(
      "No feasible term found within these limits",
      "在现有条件下未找到可行学期",
    ),
    prior: t("Review prerequisite alternatives", "请复核先修选项"),
    standing: t("Credits required before this course", "修读前需累计学分"),
    unknown_load: t(
      "Existing credits unknown. This term stays unchanged.",
      "已有课程学分不明，保留该学期原状",
    ),
    locked: t(
      "Existing plan or registration, completion unconfirmed",
      "已安排或注册，尚未确认完成",
    ),
    campus: t("Check campus availability", "请核对校区"),
    alternative: t(
      "Unselected alternative. Choose it in the group or remove it before adding here.",
      "备选组内尚未选用。请先在组内选定，或从组内移出后再排课。",
    ),
    load_conflict: t(
      "Credits or level differ from the catalog. Check the semester before adding courses.",
      "学分或学段与目录不一致，请核对后再向该学期添加课程。",
    ),
    outside: t(
      "Outside this preview. Include the term to check this planned course.",
      "本次未包含该学期。请扩大范围或纳入暑期后再核对这门计划课。",
    ),
    optional: t("Conditional group", "按条件适用"),
    limit: t(
      "Too many combinations. Check this group separately.",
      "组合过多，请单独核对这组要求。",
    ),
  }[issue.kind];
}

function Issues({
  items,
  locale,
  open = false,
  heading,
}: {
  items: StudyIssue[];
  locale: Locale;
  open?: boolean;
  heading: string;
}) {
  if (!items.length) return null;
  return (
    <details
      open={open}
      className="min-w-0 rounded-md border border-border bg-card px-3"
    >
      <summary className="cursor-pointer py-3 text-control font-medium">
        {heading} · {items.length}
      </summary>
      <ul className="m-0 grid max-h-80 list-none divide-y divide-border overflow-auto p-0 text-control">
        {items.map((i, k) => (
          <li key={k} className="grid gap-0.5 py-2 wrap-anywhere">
            <strong className="font-medium">{i.title}</strong>
            <span className="text-meta text-muted-foreground">
              {issueText(i, locale)}
              {i.detail && " · " + i.detail}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function StudyPreview({
  preview,
  input,
  locale,
}: {
  preview: StudyPlan;
  input: StudyInput;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const term = (code: string) => semesterLabel(periodLabel(code), locale);
  const { tree, catalog, options } = input;
  const id = useId();
  const nodes = new Map(tree.nodes.map((n) => [n.path, n]));
  const courses = new Map(
    catalog.offerings.map((o) => [o.code + "|" + o.term, o]),
  );
  const count = preview.picks.filter((p) => p.credits !== null).length;
  const limits = preview.picks.filter((p) => p.review.length > 0);
  const campus = localizedCampus(catalog.campus.toLowerCase(), locale);
  const credits = (n: number) => Number(n.toFixed(3));
  const creditLabel = (n: number) =>
    credits(n) + t(credits(n) === 1 ? " credit" : " credits", " 学分");
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-muted-foreground">
        <span className="font-medium text-foreground">
          {campus} · {tree.version.label}
        </span>
        <span>
          {t("Catalog published ", "目录发布于 ")}
          {catalog.publishedAt?.slice(0, 10)}
        </span>
        {tree.program.career === "UGRD" && (
          <a
            className="text-[#155e55] underline underline-offset-2"
            target="_blank"
            rel="noreferrer"
            href="https://registrar.osu.edu/policies-information/university-policy/buckeyes-guide-to-academic-policies/"
          >
            {t("Starting credits ", "起始学分 ")}
            {preview.priorCredits} · {t("Standing rules", "年级规则")} ↗
          </a>
        )}
      </div>
      <div
        className="grid gap-2 border-y border-border py-3 text-control"
        role="status"
      >
        <div className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
          <span>
            <strong className="text-[#195c4c]">{count}</strong>{" "}
            {t("in published terms", "门可加入草案")}
          </span>
          <span>
            <strong>{preview.picks.length - count}</strong>{" "}
            {t("forecasts", "门预测")}
          </span>
          <span>
            <strong>{preview.matched.length}</strong>{" "}
            {t("already on record", "门在方案中")}
          </span>
        </div>
        <span className="text-meta leading-relaxed text-muted-foreground">
          {t(
            "One program only. Check other degree requirements and section times separately. This is not a graduation audit.",
            "仅覆盖本项目。其他学位要求和班次时间需另行核对，结果不代表毕业审核。",
          )}
          {preview.limited &&
            t(
              " Search was bounded. A better combination may exist.",
              " 搜索量有上限，可能存在更合适的组合。",
            )}
        </span>
      </div>
      <Issues
        items={preview.gaps}
        locale={locale}
        heading={t("Unplaced or unresolved", "未排入或待解决")}
        open
      />
      <Issues
        items={preview.checks}
        locale={locale}
        heading={t("Conditions and existing plans", "规则条件及已有安排")}
      />
      {!!limits.length && (
        <details className="rounded-md border border-border bg-card px-3 text-control">
          <summary className="cursor-pointer py-3 font-medium text-amber-800">
            {t("Course conditions to review", "需核对课程条件")} ·{" "}
            {limits.length}
          </summary>
          <ul className="m-0 grid max-h-72 list-none divide-y divide-border overflow-auto p-0">
            {limits.map((p) => (
              <li className="grid gap-1 py-2 wrap-anywhere" key={p.code}>
                <strong className="font-semibold">{p.code}</strong>
                {p.review.map((s, i) => (
                  <span className="text-meta text-muted-foreground" key={i}>
                    {s}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </details>
      )}
      {preview.terms.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="flex flex-wrap justify-between gap-1 bg-[#eaf3f0] px-3 py-2 text-meta font-medium text-[#245747]">
            <span>
              {t("Term load", "学期负荷")} · {t("Cap ", "上限 ")}
              {options.limit}
            </span>
            <span>{t("Includes existing work", "含已安排课程")}</span>
          </div>
          <div className="grid min-w-0 gap-2 border-b border-border px-3 py-3">
            <div
              role="group"
              data-floating-obstacle
              aria-label={t("Jump to a semester", "跳转到学期")}
              className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,3.375rem),1fr))] gap-1 pb-1"
            >
              {preview.terms.map((row) => {
                const known = Math.max(
                  0,
                  Math.min(100, (row.knownCredits / options.limit) * 100),
                );
                const extra = Math.max(
                  0,
                  Math.min(
                    100 - known,
                    ((row.load - row.knownCredits) / options.limit) * 100,
                  ),
                );
                const name = term(row.term);
                const value = row.blocked
                  ? t("Kept unchanged", "保持原状")
                  : credits(row.load);
                const label = [
                  name,
                  t("Known credits", "已知学分") +
                    " " +
                    credits(row.knownCredits),
                  extra > 0
                    ? t("Including forecast", "含预测负荷") + " " + value
                    : null,
                  row.heavy > 0
                    ? t("Demanding", "吃力课程") + " " + row.heavy
                    : null,
                  row.blocked ? value : null,
                ]
                  .filter(Boolean)
                  .join(" · ");
                const season =
                  row.term[3] === "2"
                    ? t("SP", "春")
                    : row.term[3] === "4"
                      ? t("SU", "夏")
                      : t("AU", "秋");
                return (
                  <button
                    type="button"
                    key={row.term}
                    aria-controls={id + row.term}
                    title={label}
                    aria-label={label}
                    onClick={() => {
                      const node = document.getElementById(id + row.term);
                      node?.focus({ preventScroll: true });
                      node?.scrollIntoView({ block: "start" });
                    }}
                    className="group grid min-w-0 cursor-pointer justify-items-center gap-1 rounded-md p-1 text-center text-meta tabular-nums hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  >
                    <span
                      className={
                        row.load > options.limit
                          ? "font-semibold text-destructive"
                          : "font-medium"
                      }
                    >
                      {row.blocked ? "—" : value}
                    </span>
                    <span
                      aria-hidden="true"
                      className="flex h-14 w-6 flex-col-reverse overflow-hidden rounded-sm bg-muted group-hover:ring-1 group-hover:ring-foreground"
                    >
                      <span
                        className="w-full bg-[#397a69]"
                        style={{ height: known + "%" }}
                      />
                      <span
                        className="w-full bg-[#c18c44]"
                        style={{ height: extra + "%" }}
                      />
                    </span>
                    <span className="whitespace-nowrap text-muted-foreground">
                      {locale === "en"
                        ? season + " " + row.term.slice(1, 3)
                        : row.term.slice(1, 3) + " " + season}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-sm bg-[#397a69]" />
                {t("Known credits", "已知学分")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-sm bg-[#c18c44]" />
                {t("Forecast load only", "仅预测负荷")}
              </span>
              <span className="ml-auto">
                {t("Select a term for details", "选择学期查看明细")}
              </span>
            </div>
          </div>
          <div className="divide-y divide-border">
            {preview.terms.map((row) => {
              const items = preview.picks.filter((p) => p.term === row.term);
              const estimated = !catalog.terms.includes(row.term);
              const known = Math.max(
                0,
                Math.min(100, (row.knownCredits / options.limit) * 100),
              );
              const extra = Math.max(
                0,
                Math.min(
                  100 - known,
                  ((row.load - row.knownCredits) / options.limit) * 100,
                ),
              );
              return (
                <section
                  key={row.term}
                  id={id + row.term}
                  tabIndex={-1}
                  className="grid min-w-0 scroll-mt-[calc(var(--app-header-height)+6rem)] gap-2 px-3 py-3 focus:bg-[var(--subtle-surface)] focus:outline-2 focus:-outline-offset-2 focus:outline-ring"
                  aria-label={term(row.term)}
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h4 className="m-0 mr-auto flex flex-wrap items-center gap-2 text-control font-semibold">
                      {term(row.term)}
                      {estimated && (
                        <span className="text-meta font-normal text-amber-800">
                          {t("Unpublished", "未发布")}
                        </span>
                      )}
                    </h4>
                    {row.heavy > 0 && (
                      <span className="text-meta text-[#774912]">
                        {t("Demanding ", "吃力课程 ")}
                        {row.heavy}
                      </span>
                    )}
                    <span
                      data-floating-obstacle
                      className="text-meta font-medium tabular-nums"
                    >
                      {row.blocked
                        ? t("Kept unchanged", "保持原状")
                        : estimated && items.length
                          ? t("Est. load ", "预估负荷 ") + credits(row.load)
                          : creditLabel(row.knownCredits)}
                    </span>
                  </div>
                  <div
                    className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted"
                    aria-hidden="true"
                  >
                    <div
                      className="h-full bg-[#428575]"
                      style={{ width: known + "%" }}
                    />
                    <div
                      className="h-full bg-[#ce9f60]"
                      style={{ width: extra + "%" }}
                    />
                  </div>
                  {row.locked > 0 && (
                    <span className="text-meta text-muted-foreground">
                      {t("Already on plan ", "原计划 ")}
                      {creditLabel(row.locked)}
                    </span>
                  )}
                  <div className="grid min-w-0 gap-0.5">
                    {items.map((p) => {
                      const course = courses.get(p.code + "|" + p.observedTerm);
                      const node = nodes.get(p.path);
                      return (
                        <details
                          className="group min-w-0 rounded-md open:bg-[var(--subtle-surface)]"
                          key={p.code}
                        >
                          <summary className="flex min-h-10 cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 px-1 py-1 text-control hover:bg-muted [&::-webkit-details-marker]:hidden">
                            <Iconify
                              iconify="lucide:chevron-right"
                              size={14}
                              className="shrink-0 group-open:rotate-90"
                            />
                            <span className="font-medium">{p.code}</span>
                            {p.heavy && (
                              <span className="text-meta text-amber-800">
                                {t("Demanding", "吃力")}
                              </span>
                            )}
                            {p.review.length > 0 && (
                              <span className="text-meta text-muted-foreground">
                                {t("Review", "待核")}
                              </span>
                            )}
                            <span className="ml-auto text-meta tabular-nums">
                              {p.credits === null
                                ? t("Forecast", "预测")
                                : creditLabel(p.credits)}
                            </span>
                          </summary>
                          <div className="grid min-w-0 gap-1 px-3 pt-1 pb-3 text-meta leading-relaxed wrap-anywhere">
                            <strong>{course?.title}</strong>
                            {p.minimumPrior !== undefined && (
                              <span>
                                {t(
                                  "Needs " +
                                    p.minimumPrior +
                                    " credits beforehand. Later terms assume earlier courses are passed.",
                                  "修读前需满 " +
                                    p.minimumPrior +
                                    " 学分。后续学期按此前安排均顺利修完估算。",
                                )}
                              </span>
                            )}
                            {p.introductory && (
                              <span>
                                {t(
                                  "Prioritized early as an introductory seminar.",
                                  "导论课程优先安排在前期。",
                                )}
                              </span>
                            )}
                            <span>
                              {node?.parent
                                ? nodes.get(node.parent)?.title + " · "
                                : ""}
                              {node?.title}
                            </span>
                            {p.prerequisites.length > 0 && (
                              <span>
                                {t("Relevant courses", "相关课程")} ·{" "}
                                {p.prerequisites.join(", ")}
                              </span>
                            )}
                            <span>
                              {t("Catalog basis", "目录依据")} ·{" "}
                              {term(p.observedTerm)} · {campus}
                            </span>
                            {course?.rules.map((r, i) => (
                              <span key={i} className="text-muted-foreground">
                                {r.text}
                              </span>
                            ))}
                          </div>
                        </details>
                      );
                    })}
                  </div>
                  {!row.locked && !items.length && !row.blocked && (
                    <p className="m-0 text-meta text-muted-foreground">
                      {estimated && !options.forecast
                        ? t("Forecast disabled", "未启用预测")
                        : t("No new placement", "未安排新课")}
                    </p>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      )}
      {!!preview.matched.length && (
        <details className="text-control">
          <summary className="cursor-pointer py-2">
            {t("Matches in this plan", "当前方案匹配项")} ·{" "}
            {preview.matched.length}
          </summary>
          <p className="text-meta wrap-anywhere text-muted-foreground">
            {preview.matched.map((n) => n.code).join(", ")}
          </p>
          <p className="text-meta text-muted-foreground">
            {t(
              "A match is only a suggested use of a course. Only confirmed links count toward plan progress.",
              "匹配仅表示可能适用。方案进度只计入已确认的关联。",
            )}
          </p>
        </details>
      )}
      <p className="m-0 text-meta leading-relaxed text-muted-foreground">
        {t(
          "Green shows known credits. Gold reserves workload from the latest matching season. Forecasts are excluded from credits and saved courses.",
          "绿色表示已知学分，金色按最近同季目录预留负荷。预测课程不计入学分，也不会加入方案。",
        )}
      </p>
    </>
  );
}
