"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Iconify } from "@/components/ui/icons";
import { SectionHeading } from "@/components/ui/page-header";
import { SearchField } from "@/components/ui/search-field";
import { countLabel, text, type Locale } from "@/lib/i18n";
import { pathwayThemes, type PathwaySummary } from "@/lib/lists/pathway-index";
import {
  createLocalTextIndex,
  createLocalTextMatcher,
  isLocalCourseCodeQuery,
} from "@/lib/search/local-text";
import { Cover } from "./shared";
import { OptionMark } from "./pathway-option";

// The same notebook identifies a major in discovery and on every version.
const notebooks: Record<string, [string, string]> = {
  "FINANCE-BS": ["chart-no-axes-combined", "#14605c"],
  "PSYCH-BS": ["brain", "#865098"],
  "CSENG-BS": ["terminal", "#345884"],
  "MARKETG-BS": ["shopping-bag", "#963547"],
  "BIOLOGY-BS": ["microscope", "#527531"],
  "HSPROG-BS": ["heart-pulse", "#a23641"],
  "COMM-BA": ["users", "#a45030"],
  "ACCTING-BS": ["calculator", "#14605c"],
  "MECHENG-BS": ["rocket", "#345884"],
  "POLSCI-BA": ["landmark", "#963547"],
  "NEURO-BS": ["brain", "#14605c"],
  "ECENG-BS": ["circuit-board", "#345884"],
  "NURSING-BS": ["stethoscope", "#a23641"],
  "CHEMENG-BS": ["flask-conical", "#345884"],
  "ECON-BS": ["chart-no-axes-combined", "#865098"],
  "CRIMINO-BA": ["shield-check", "#563e68"],
  "SOCWORK-BS": ["handshake", "#14605c"],
  "SPRTIND-BS": ["trophy", "#a45030"],
  "CPTRINF-BS": ["binary", "#345884"],
  "ANIMSC-BS": ["paw-print", "#527531"],
  "ENGLISH-BA": ["book-marked", "#963547"],
  "ENVSCI-BS": ["leaf", "#527531"],
  "MATH-BS": ["sigma", "#563e68"],
  "LOGMGMT-BS": ["map", "#14605c"],
  "HUMDFS-BS": ["users", "#865098"],
  "INFOSYS-BS": ["database", "#14605c"],
  "INDENG-BS": ["cpu", "#345884"],
  "BIOCHEM-BS": ["dna", "#527531"],
  "INTSTD-BA": ["globe", "#a45030"],
  "HISTORY-BA": ["landmark", "#563e68"],
};

export function PathwayCover({
  code,
  size = 96,
}: {
  code: string;
  size?: number;
}) {
  const [symbol, background] = notebooks[code] ?? ["book-open", "#563e68"];
  return (
    <Cover
      size={size}
      value={{
        kind: "icon",
        icon: "lucide:" + symbol,
        background,
        color: "#fff3d8",
      }}
    />
  );
}

const themeLabels = new Map(pathwayThemes.map((theme) => [theme.id, theme]));
// Rank an exact major abbreviation ahead of unrelated plans containing a
// course in that department. Full course numbers still use subject matching.
const abbreviations: Record<string, string> = {
  "CSENG-BS": "CSE",
  "CPTRINF-BS": "CIS",
  "ECENG-BS": "ECE",
  "INDENG-BS": "ISE",
  "INFOSYS-BS": "MIS",
};
// Translate only a subject immediately before a number. “数学” on its own
// should still find the major, not every program with a calculus requirement.
const subjects: Record<string, string> = {
  数学: "MATH",
  英语: "ENGLISH",
  英文: "ENGLISH",
  历史: "HISTORY",
  物理: "PHYSICS",
  化学: "CHEM",
  生物: "BIOLOGY",
  统计: "STAT",
  经济: "ECON",
  会计: "ACCTMIS",
  计算机: "CSE",
};

type VersionMatch = PathwaySummary["variants"][number] & {
  alternativeFor?: string;
};

function matchingVersions(
  program: PathwaySummary,
  theme: string,
  courseMatch: ((code: string) => boolean) | null,
): VersionMatch[] {
  const candidates = theme
    ? program.variants.filter((v) => v.theme === theme)
    : program.variants;
  if (!courseMatch) return candidates;
  // Course membership can differ by version, including the term-specific
  // choices for a GE requirement. An option is never applied by a search.
  const codes = new Set(program.courses.filter(courseMatch));
  const required: VersionMatch[] = [];
  const alternatives: VersionMatch[] = [];
  for (const version of candidates) {
    if (version.courses.some((code) => codes.has(code))) {
      required.push(version);
      continue;
    }
    for (const [original, options] of Object.entries(version.options)) {
      if (!options.some((code) => codes.has(code))) continue;
      alternatives.push({ ...version, alternativeFor: original });
      break;
    }
  }
  return [...required, ...alternatives];
}

function PathwayResult({
  locale,
  program,
  versions,
  filters,
}: {
  locale: Locale;
  program: PathwaySummary;
  versions: VersionMatch[];
  filters: Record<string, string>;
}) {
  const name = text(locale, program.title, program.titleZh);
  const option = (v: VersionMatch) => {
    if (v.alternativeFor)
      return (
        <span className="block text-meta text-primary">
          {text(
            locale,
            `Alternative to ${v.alternativeFor}`,
            `${v.alternativeFor} 的备选课`,
          )}
        </span>
      );
    if (!v.hosts.length) return null;
    const online = [
      ...new Set(v.hosts.filter((h) => h.online).map((h) => h.school)),
    ];
    return (
      <span className="block text-meta text-primary">
        {online.length
          ? text(locale, "Fully online", "当期纯线上") +
            " · " +
            online.join(" / ")
          : text(locale, "Other terms only", "仅有其他学期记录")}
      </span>
    );
  };
  const destination = (variant: string) => ({
    pathname: `/lists/pathways/${program.code}`,
    query: { variant, ...filters },
  });
  const cover = <PathwayCover code={program.code} size={56} />;
  if (versions.length > 1 && (filters.major || filters.theme))
    return (
      <li
        className={`min-w-0 border-t border-[#e8e1d8] pb-3 ${filters.major ? "col-span-full" : ""}`}
      >
        <div className="flex items-center gap-3 py-3">
          {cover}
          <div>
            <h3 className="text-card-title font-semibold wrap-anywhere">
              {name}
            </h3>
            <p className="text-meta text-muted-foreground">
              {countLabel(locale, versions.length, "plan", "plans", "份课单")}
            </p>
          </div>
        </div>
        <div
          className={`grid gap-2 ${filters.major ? "sm:grid-cols-2 lg:grid-cols-3" : ""}`}
        >
          {versions.map((v) => (
            <Link
              key={v.id}
              href={destination(v.id)}
              prefetch={false}
              className="group flex min-h-16 items-center gap-3 rounded-xl border border-[#e1e2e7] bg-white p-3 text-control leading-snug font-semibold wrap-anywhere transition-colors hover:border-[#a7a3c4] hover:bg-[#f8f7ff] focus-visible:outline-2 focus-visible:outline-ring"
            >
              <OptionMark theme={v.theme} />
              <span className="min-w-0 flex-1">
                <span className="sr-only">{name} </span>
                {!filters.theme && v.id !== "standard" && (
                  <span className="mb-0.5 block text-meta font-normal text-muted-foreground">
                    {themeLabels.get(v.theme)?.[locale]}
                  </span>
                )}
                {text(locale, v.title, v.titleZh)}
                {option(v)}
              </span>
              <Iconify
                iconify="lucide:chevron-right"
                className="shrink-0 text-muted-foreground motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"
                size={16}
              />
            </Link>
          ))}
        </div>
      </li>
    );
  const [version] = versions;
  return (
    <li
      className={
        filters.pathways
          ? "min-w-0 border-t border-[#e8e1d8]"
          : "w-[78%] min-w-0 shrink-0 snap-start sm:w-[42%] md:w-auto"
      }
    >
      <Link
        href={destination(version.id)}
        prefetch={false}
        className="group flex h-full min-w-0 items-center gap-3 py-3 pr-1 hover:bg-[#f7f2e9] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        {cover}
        <span className="grid min-w-0 gap-0.5 wrap-anywhere">
          <span className="text-card-title font-semibold text-pretty group-hover:text-primary">
            {name}
          </span>
          <span className="text-meta text-muted-foreground">
            {text(locale, version.title, version.titleZh)}
            {versions.length > 1 &&
              " + " +
                countLabel(
                  locale,
                  versions.length - 1,
                  "variation",
                  "variations",
                  "个衍生方案",
                )}
            {option(version)}
          </span>
        </span>
      </Link>
    </li>
  );
}

export function PathwayShelf({ locale }: { locale: Locale }) {
  const [index, setIndex] = useState<PathwaySummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const t = (en: string, zh: string) => text(locale, en, zh);
  useEffect(() => {
    const request = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/pathways", {
          cache: "no-store",
          signal: request.signal,
        });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (
          !data.release ||
          !Array.isArray(data.programs) ||
          !data.programs.length
        )
          throw Error();
        if (!request.signal.aborted) setIndex(data.programs);
      } catch {
        if (!request.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => request.abort();
  }, [attempt]);

  if (index) return <PublishedShelf locale={locale} pathwayIndex={index} />;
  return (
    <section id="pathways" className="mb-3 border-b border-[#d7d1ca] py-4">
      <SectionHeading>{t("Major pathways", "专业课单")}</SectionHeading>
      {failed ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 text-control"
        >
          {t("Major pathways couldn’t load.", "专业课单暂时无法加载。")}
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          >
            <Iconify iconify="lucide:refresh-cw" />
            {t("Try again", "重试")}
          </Button>
        </div>
      ) : (
        <div role="status" className="grid gap-3 py-3">
          <span className="sr-only">
            {t("Loading pathways", "正在加载专业课单")}
          </span>
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-20 rounded-xl bg-slate-100 motion-safe:animate-pulse"
            />
          ))}
        </div>
      )}
    </section>
  );
}

function PublishedShelf({
  locale,
  pathwayIndex,
}: {
  locale: Locale;
  pathwayIndex: PathwaySummary[];
}) {
  const featured = pathwayIndex.filter((p) =>
    ["FINANCE-BS", "PSYCH-BS", "CSENG-BS"].includes(p.code),
  );
  const hostNames = new Set(
    pathwayIndex.flatMap((p) =>
      p.variants.flatMap((v) => v.hosts.map((h) => h.school)),
    ),
  );

  const search = useMemo(
    () =>
      createLocalTextIndex(pathwayIndex, (p) => [
        [p.title, p.titleZh, abbreviations[p.code]].join(" "),
        p.code,
        p.college,
        ...p.courses,
      ]),
    [pathwayIndex],
  );
  const t = (en: string, zh: string) => text(locale, en, zh);
  const field = useRef<HTMLInputElement>(null);
  const params = useSearchParams();
  const [filters, setFilters] = useState(() => ({
    expanded: params.get("pathways") === "all",
    major: pathwayIndex.find((p) => p.code === params.get("major"))?.code ?? "",
    theme: pathwayThemes.find((v) => v.id === params.get("theme"))?.id ?? "",
    host:
      params.get("theme") === "transfer" &&
      (params.get("host") === "online" ||
        hostNames.has(params.get("host") ?? ""))
        ? params.get("host")!
        : "",
    q: params.get("q")?.slice(0, 120) ?? "",
  }));
  const { expanded, major, theme, q, host } = filters;
  const filtered = !!(major || theme || q);
  const query = q
    .trim()
    .normalize("NFKC")
    .replace(
      /^([\p{Script=Han}]+)\s*(?=\d)/u,
      (match, subject) => subjects[subject] ?? match,
    );
  const matches = expanded
    ? search.search(query).filter((p) => !major || p.code === major)
    : featured;
  const courseMatch =
    !expanded || !query
      ? null
      : isLocalCourseCodeQuery(query)
        ? createLocalTextMatcher(query)
        : /^\d{4,5}(?:\.\d{1,3})?[a-z]{0,2}$/i.test(query)
          ? (code: string) => code.endsWith(" " + query.toUpperCase())
          : null;
  // Keep the overview to one entry per major. An explicit major or scenario
  // opens every matching version, including distinct summer course choices.
  const results = matches.flatMap((program) => {
    const versions = matchingVersions(
      program,
      expanded ? theme : "",
      courseMatch,
    ).filter(
      (v) =>
        !expanded ||
        !host ||
        v.hosts.some((h) => (host === "online" ? h.online : h.school === host)),
    );
    return versions.length ? [{ program, versions }] : [];
  });

  function selection(value: typeof filters): Record<string, string> {
    if (!value.expanded) return {};
    return {
      pathways: "all",
      ...(value.major ? { major: value.major } : {}),
      ...(value.theme ? { theme: value.theme } : {}),
      ...(value.q ? { q: value.q } : {}),
      ...(value.host ? { host: value.host } : {}),
    };
  }
  function update(change: Partial<typeof filters>) {
    const next = { ...filters, ...change };
    if (next.theme !== "transfer") next.host = "";
    setFilters(next);
    const url = new URL(window.location.href);
    for (const key of ["pathways", "major", "theme", "q", "host"])
      url.searchParams.delete(key);
    for (const [key, value] of Object.entries(selection(next)))
      url.searchParams.set(key, value);
    window.history.replaceState(null, "", url);
  }
  const routeFilters = selection(filters);
  return (
    <section
      aria-labelledby="pathways-heading"
      id="pathways"
      className="mb-3 w-full min-w-0 scroll-mt-28 border-b border-[#d7d1ca] pt-1 pb-3 sm:pt-2 sm:pb-4"
    >
      <SectionHeading
        className="mb-0 max-sm:pr-5"
        actions={
          <Button
            variant="link"
            className="min-h-11 px-0!"
            aria-expanded={expanded}
            aria-controls="pathway-choices"
            onClick={() => update({ expanded: !expanded })}
          >
            {expanded
              ? t("Show fewer", "收起")
              : t(
                  `View all ${pathwayIndex.length}`,
                  `查看全部 ${pathwayIndex.length} 个专业`,
                )}
            <Iconify
              iconify={expanded ? "lucide:chevron-up" : "lucide:chevron-down"}
            />
          </Button>
        }
      >
        <span id="pathways-heading">{t("Major pathways", "专业课单")}</span>
      </SectionHeading>
      <p
        className={`text-control text-muted-foreground ${expanded ? "" : "max-sm:hidden"}`}
      >
        {t(
          "Find a four-year example by subject preparation, course load or summer transfer plans.",
          "按学科基础、学期负担或暑期外修需求，比较四年课单示例。",
        )}
      </p>
      <div id="pathway-choices">
        {expanded && (
          <>
            <div className="mt-3 grid min-w-0 grid-cols-2 items-end gap-2 md:grid-cols-[1.4fr_1fr_1fr] md:gap-4">
              <label className="col-span-2 grid min-w-0 gap-1 text-meta font-medium md:col-span-1">
                {t("Major or course number", "专业或课程号")}
                <span className="flex min-h-11 cursor-text items-center gap-2 rounded-md border border-[#968b86] bg-card px-3 focus-within:ring-2 focus-within:ring-primary">
                  <Iconify
                    iconify="lucide:search"
                    className="shrink-0 text-muted-foreground"
                    size={18}
                  />
                  <SearchField
                    ref={field}
                    className="min-w-0 flex-1 self-stretch bg-transparent text-base font-normal outline-none! sm:text-control"
                    value={q}
                    onValueChange={(q) => update({ q })}
                    maxLength={120}
                    placeholder={t(
                      "Program name or course number",
                      "专业名称或课程编号",
                    )}
                  />
                </span>
              </label>
              <div className="grid min-w-0 gap-1">
                <label
                  className="text-meta font-medium"
                  htmlFor="pathway-major"
                >
                  {t("Major", "专业")}
                </label>
                <ChoiceSelect
                  id="pathway-major"
                  className="min-h-11! w-full justify-between"
                  value={major}
                  onValueChange={(major) => update({ major })}
                >
                  <option value="">{t("All majors", "全部专业")}</option>
                  {pathwayIndex.map((p) => (
                    <option key={p.code} value={p.code}>
                      {t(p.title, p.titleZh)}
                    </option>
                  ))}
                </ChoiceSelect>
              </div>
              <div className="grid min-w-0 gap-1">
                <label
                  className="text-meta font-medium"
                  htmlFor="pathway-theme"
                >
                  {t("Scenario", "选课情景")}
                </label>
                <ChoiceSelect
                  id="pathway-theme"
                  className="min-h-11! w-full justify-between"
                  value={theme}
                  onValueChange={(theme) => update({ theme })}
                >
                  <option value="">{t("All scenarios", "全部情景")}</option>
                  {pathwayThemes.map((v) => (
                    <option key={v.id} value={v.id}>
                      {t(v.en, v.zh)}
                    </option>
                  ))}
                </ChoiceSelect>
              </div>
            </div>
            {theme === "transfer" && (
              <div className="mt-2 grid min-w-0 gap-2 sm:grid-cols-[auto_19rem_1fr] sm:items-center">
                <label htmlFor="host-section" className="text-meta font-medium">
                  {t("Host sections", "外校班次")}
                </label>
                <ChoiceSelect
                  id="host-section"
                  className="min-h-11! w-full justify-between"
                  value={host}
                  onValueChange={(host) => update({ host })}
                >
                  <option value="">
                    {t("All section records", "全部班次记录")}
                  </option>
                  <option value="online">
                    {t("This term, fully online only", "仅看当期纯线上")}
                  </option>
                  {[...hostNames].map((s) => (
                    <option key={s} value={s}>
                      {s} {t("· all terms", "· 所有学期")}
                    </option>
                  ))}
                </ChoiceSelect>
                <p className="text-meta text-muted-foreground">
                  {t(
                    "School filters include drafts and other terms. Verify approval and exam arrangements.",
                    "按学校筛选含草案和跨学期记录，请核对抵免与考试方式。",
                  )}
                </p>
              </div>
            )}
            <div className="mt-2 flex min-h-11 items-center justify-between gap-2 text-control">
              <span
                role="status"
                className="text-muted-foreground tabular-nums"
              >
                {results.length
                  ? countLabel(
                      locale,
                      results.length,
                      "major",
                      "majors",
                      "个专业",
                    )
                  : t("No matching pathways", "没有匹配的专业课单")}
              </span>
              {filtered && (
                <Button
                  variant="link"
                  className="min-h-11 px-0!"
                  onClick={(event) => {
                    update({ major: "", theme: "", q: "" });
                    if (event.detail === 0) field.current?.focus();
                  }}
                >
                  {t("Clear filters", "清空筛选")}
                </Button>
              )}
            </div>
          </>
        )}
        <ul
          className={
            expanded
              ? "grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3"
              : "mt-1 flex snap-x [scrollbar-width:thin] gap-x-5 overflow-x-auto overscroll-x-contain md:grid md:grid-cols-3"
          }
        >
          {results.map(({ program, versions }) => (
            <PathwayResult
              key={program.code}
              program={program}
              versions={versions}
              locale={locale}
              filters={routeFilters}
            />
          ))}
        </ul>
      </div>
    </section>
  );
}
