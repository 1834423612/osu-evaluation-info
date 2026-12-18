"use client";
import { useEffect, useMemo, useState } from "react";
import { createLocalTextIndex } from "@/lib/search/local-text";
import { splitCourseCode } from "@/lib/search/analyzer";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { CampusSelect } from "@/components/ui/campus-select";
import { SearchField } from "@/components/ui/search-field";
import type { Locale } from "@/lib/i18n";
import type { Plan } from "@/lib/planning/model";
import type {
  EducationIndex,
  EducationResults,
  Scope,
} from "@/lib/planning/education-model";
import { refCodeParts } from "@/lib/planning/reference-model";
import { EducationRules, categoryLabel, termLabel } from "./education-rules";
import { EducationRow, roleLabel } from "./education-row";

type Props = {
  locale: Locale;
  plan: Plan;
  onCourse: (
    course: { subject: string; number: string },
    term: string,
    campus: string,
  ) => void;
};
function useEducation<T>(url: string) {
  const [request, setRequest] = useState(0);
  const [state, setState] = useState<{
    url: string;
    request: number;
    result?: T;
  }>();
  useEffect(() => {
    if (!url) return;
    const control = new AbortController();
    fetch(url, {
      signal: AbortSignal.any([control.signal, AbortSignal.timeout(20000)]),
      credentials: "omit",
      cache: "no-store",
    })
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then((result) => {
        if (!control.signal.aborted) setState({ url, request, result });
      })
      .catch(() => {
        if (!control.signal.aborted) setState({ url, request });
      });
    return () => control.abort();
  }, [url, request]);
  const current =
    state?.url === url && state.request === request ? state : null;
  return {
    result: current?.result,
    failed: !!current && !current.result,
    retry: () => setRequest((n) => n + 1),
  };
}
const endpoint = "/api/planning/education?view=";
export function EducationBrowser({ locale, plan, onCourse }: Props) {
  const t = (en: string, zh: string) => (locale === "zh" ? zh : en);
  const index = useEducation<EducationIndex>(endpoint + "index");
  const [scope, setScope] = useState<Scope>("UG");
  const [chosen, setChosen] = useState("F1");
  const [campus, setCampus] = useState("COL");
  const [selected, setSelected] = useState("");
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState(12);
  const data = index.result;
  const list = data?.lists.find((l) => l.scope === scope);
  const options =
    data?.categories
      .filter((c) => !list || list.categories.includes(c.id))
      .sort((a, b) => "SFTHC".indexOf(a.id[0]) - "SFTHC".indexOf(b.id[0])) ??
    [];
  const category =
    options.find((c) => c.id === chosen) ?? options.find((c) => c.id === "F1");
  const term = data?.terms.includes(selected)
    ? selected
    : (data?.terms[0] ?? "");
  const url =
    category && (term || list)
      ? endpoint +
        "courses&" +
        new URLSearchParams({
          scope,
          category: category.id,
          term: term || "none",
          campus,
        })
      : "";
  const { result, failed, retry } = useEducation<EducationResults>(url);
  const { roles, codes, descriptions } = useMemo(() => {
    const rows = result?.rows ?? [];
    return {
      roles: Array.from(new Set(rows.map((r) => r.role))),
      // A full course code must refer to the row itself, even when the
      // description or paired lab lists another course with a similar code.
      codes: createLocalTextIndex(rows, (r) => [r.code ?? ""]),
      descriptions: createLocalTextIndex(rows, (r) => [
        r.title ?? "",
        r.code ?? "",
        r.line ?? "",
        r.partner ?? "",
      ]),
    };
  }, [result]);
  const planned = new Set(
    plan.semesters.flatMap((s) =>
      s.courses
        .filter(
          (c) =>
            c.kind === "course" &&
            c.subject &&
            c.number &&
            c.evidenceRole !== "option" &&
            ["planned", "completed", "in-progress"].includes(c.status),
        )
        .map((c) => c.subject + " " + c.number),
    ),
  );
  const { subjectInput, number } = splitCourseCode(query);
  const exactCode =
    /^[a-z&]+$/i.test(subjectInput) &&
    /^\d{4}(?:\.\d{1,2})?[a-z]?$/i.test(number);
  const shown = (exactCode ? codes : descriptions)
    .filter(query)
    .filter(
      (r) =>
        (!role || role === r.role) &&
        (!filter ||
          (filter === "active" && r.state === "published") ||
          (filter === "tag" && r.tag === true) ||
          (filter === "plan" && !!r.code && planned.has(r.code)) ||
          (filter === "pair" && r.partner)),
    )
    .sort(
      (a, b) =>
        Number(b.state === "published") - Number(a.state === "published") ||
        Number(b.tag === true) - Number(a.tag === true),
    );
  function clear() {
    setRole("");
    setQuery("");
    setFilter("");
    setLimit(12);
  }
  const selectClass = "min-h-11 w-full";
  const field =
    "grid min-w-0 content-start gap-1 text-meta font-medium text-muted-foreground";
  const currentTerm = term
    ? t("Catalog term", "目录学期")
    : t("Catalog unavailable", "目录暂不可用");
  return (
    <section
      aria-label={t("General Education", "通识教育")}
      data-telemetry-private=""
      className="min-w-0 space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5"
    >
      <header>
        <h2 className="text-section-title font-bold">
          {t("General Education", "通识教育")}
        </h2>
        <p className="mt-1 text-control text-muted-foreground">
          {t(
            "Check courses against the published catalog. A listing or tag does not award GE credit.",
            "按已发布目录核对课程。清单或标签只供核查，不代表已获通识认定。",
          )}
        </p>
      </header>
      {index.failed ? (
        <div role="alert">
          {t("GE reference unavailable.", "通识参考库暂不可用。")}{" "}
          <Button variant="outline" onClick={index.retry}>
            {t("Retry", "重试")}
          </Button>
        </div>
      ) : !data || !category ? (
        <p role="status">{t("Loading requirements…", "正在读取规则…")}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <label className={field + " col-span-2 sm:col-span-1"}>
              {t("Reference", "参考范围")}
              <ChoiceSelect
                value={scope}
                onValueChange={(s) => {
                  setScope(s as Scope);
                  clear();
                }}
                className={selectClass}
              >
                <option value="UG">
                  {t("University catalog tags", "校级目录标签")}
                </option>
                {data.lists.map((l) => (
                  <option key={l.scope} value={l.scope}>
                    {t("Arts and Sciences", "文理学院")} · {l.scope}
                  </option>
                ))}
              </ChoiceSelect>
            </label>
            <label className={field + " col-span-2 sm:col-span-1"}>
              {t("GE category", "通识类别")}
              <ChoiceSelect
                value={category.id}
                onValueChange={(s) => {
                  setChosen(s);
                  clear();
                }}
                className={selectClass}
              >
                {options.map((c) => (
                  <option key={c.id} value={c.id}>
                    {categoryLabel(c, locale)}
                  </option>
                ))}
              </ChoiceSelect>
            </label>
            <label className={field}>
              {currentTerm}
              <ChoiceSelect
                value={term}
                disabled={!term}
                onValueChange={(s) => {
                  setSelected(s);
                  setLimit(12);
                }}
                className={selectClass}
              >
                {data.terms.map((code) => (
                  <option key={code} value={code}>
                    {termLabel(code, locale)}
                  </option>
                ))}
              </ChoiceSelect>
            </label>
            <label className={field}>
              {t("Campus", "校区")}
              <CampusSelect
                locale={locale}
                className={selectClass}
                disabled={!term}
                value={campus}
                onValueChange={(s) => {
                  setCampus(s);
                  setLimit(12);
                }}
              />
            </label>
          </div>
          <div className="space-y-2">
            <h3 className="text-card-title font-semibold">
              {categoryLabel(category, locale)}
            </h3>
            <EducationRules
              locale={locale}
              index={data}
              scope={scope}
              category={category.id}
            />
          </div>
          {!term && (
            <p className="text-control" role="status">
              {t(
                "No complete catalog publication. College guides can still be read.",
                "暂无完整发布的课程目录，仍可查阅学院指南。",
              )}
            </p>
          )}
          {failed ? (
            <div role="alert">
              {t("Could not load these courses.", "未能加载此组课程。")}{" "}
              <Button variant="outline" onClick={retry}>
                {t("Retry", "重试")}
              </Button>
            </div>
          ) : url && !result ? (
            <p role="status">{t("Checking offerings…", "正在核对开课…")}</p>
          ) : (
            result && (
              <>
                {term && !result.publishedAt ? (
                  <p role="status">
                    {t(
                      "No verified catalog for this term and campus.",
                      "此学期与校区暂无可核对的开课快照。",
                    )}
                  </p>
                ) : (
                  result.publishedAt && (
                    <p className="text-meta text-muted-foreground">
                      {t("Catalog published", "目录发布于")}{" "}
                      {new Date(result.publishedAt).toLocaleDateString(
                        locale === "zh" ? "zh-CN" : "en-US",
                        { timeZone: "America/New_York" },
                      )}{" "}
                      · {t("Undergraduate", "本科")} · {campus}
                      {!result.tagsAvailable &&
                        t(" · Tag data unavailable", " · 标签数据不可用")}
                    </p>
                  )
                )}
                {(scope !== "UG" || result.tagsAvailable) && (
                  <>
                    <div className="flex flex-wrap gap-2">
                      <SearchField
                        appearance="field"
                        className="min-h-11 min-w-0 flex-[2_1_15rem]"
                        aria-label={t("Filter courses", "筛选课程")}
                        placeholder={t("Course code or title", "课程号或名称")}
                        value={query}
                        onValueChange={(s) => {
                          setQuery(s);
                          setLimit(12);
                        }}
                      />
                      <ChoiceSelect
                        aria-label={t("Filter by evidence", "按依据筛选")}
                        value={filter}
                        onValueChange={(s) => {
                          setFilter(s);
                          setLimit(12);
                        }}
                        className="min-h-11 flex-1 basis-32"
                      >
                        <option value="">{t("All entries", "全部条目")}</option>
                        <option value="plan">
                          {t("In my plan", "我的计划中")}
                        </option>
                        {list && (
                          <option value="active">
                            {t("Offered", "本期开课")}
                          </option>
                        )}
                        {list && (
                          <option value="tag">
                            {t("Tag observed", "有对应标签")}
                          </option>
                        )}
                        {list && (
                          <option value="pair">
                            {t("With partner", "有搭配课")}
                          </option>
                        )}
                      </ChoiceSelect>
                      {roles.length > 1 && (
                        <ChoiceSelect
                          aria-label={t("Course role", "课程角色")}
                          value={role}
                          className="min-h-11 flex-1 basis-32"
                          onValueChange={(s) => {
                            setRole(s);
                            setLimit(12);
                          }}
                        >
                          <option value="">{t("All roles", "全部角色")}</option>
                          {roles.map((r) => (
                            <option value={r} key={r}>
                              {roleLabel(r, locale)}
                            </option>
                          ))}
                        </ChoiceSelect>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-meta text-muted-foreground">
                      <span role="status">
                        {t(`${shown.length} entries`, `${shown.length} 条`)}
                      </span>
                      {(role || filter || query) && (
                        <Button variant="ghost" size="sm" onClick={clear}>
                          {t("Clear filters", "清空筛选")}
                        </Button>
                      )}
                    </div>
                    {shown.length === 0 ? (
                      <p className="text-control">
                        {t(
                          "No matching entries. Try another filter, category or campus.",
                          "没有匹配条目，请尝试其他筛选条件、类别或校区。",
                        )}
                      </p>
                    ) : (
                      <ul className="divide-y border-y">
                        {shown.slice(0, limit).map((row) => (
                          <EducationRow
                            key={row.key}
                            row={row}
                            guide={list?.url}
                            locale={locale}
                            planned={!!row.code && planned.has(row.code)}
                            open={(code) => {
                              const course = refCodeParts(code);
                              if (course && term)
                                onCourse(course, term, campus);
                            }}
                          />
                        ))}
                      </ul>
                    )}
                    {limit < shown.length && (
                      <Button
                        variant="outline"
                        onClick={() => setLimit(limit + 12)}
                      >
                        {t("Show more", "显示更多")}
                      </Button>
                    )}
                  </>
                )}
              </>
            )
          )}
        </>
      )}
    </section>
  );
}
