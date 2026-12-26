import {
  officialRatingPaint,
  ratingPaint,
} from "@/lib/evaluations/rating-palette";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { SearchField } from "@/components/ui/search-field";
import { Input } from "@/components/ui/input";
import { Iconify } from "@/components/ui/icons";
import { SubjectMark } from "@/components/planning/semester-visuals";
import { fetchCatalogResource } from "@/lib/catalog/browser-transport";
import { isDevSandbox } from "@/lib/development/sandbox";
import { rmpPreviews } from "@/lib/rmp/preview-client";
import { text, type Locale } from "@/lib/i18n";
import { semesterLabel } from "@/lib/planning/workspace";
import { periodLabel } from "@/lib/planning/degree-policy";
import {
  availableHours,
  courseQuery,
  findStudyCourses,
  historicalCourse,
  structuredCode,
  studySelection,
  supplementCourse,
  type CourseRecords,
  type StudyHit,
} from "@/lib/lists/course-finder";
import type {
  Study,
  StudyCourse,
  ListGroup,
  ListItem,
} from "@/lib/lists/model";
import { courseKey } from "@/lib/lists/sections";
import type { Pathway } from "@/lib/lists/pathway-schedule";

type Props = {
  locale: Locale;
  period: string;
  study: Study;
  version: Study["versions"][number];
  reference?: Pathway;
  groups: ListGroup[];
  initialSource?: ListItem;
  add: (course: StudyCourse, source?: ListItem) => void;
  manual: (code: string, title: string, source?: ListItem) => void;
};
type SearchResults = Awaited<ReturnType<typeof findStudyCourses>>;

async function readCatalog(path: string, signal: AbortSignal) {
  const response = await fetchCatalogResource(path, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
  });
  if (!response.ok) throw Error("unavailable");
  return response.json();
}
async function recordsFor(
  codes: string[],
  signal: AbortSignal,
): Promise<CourseRecords | null> {
  const eligible = codes.filter((code) =>
    /^[A-Z0-9]{1,16} [A-Z0-9.]{1,16}$/.test(code),
  );
  if (!eligible.length) return null;
  try {
    const response = await fetch(
      "/api/pathways?" + new URLSearchParams({ courses: eligible.join(",") }),
      { signal: AbortSignal.any([signal, AbortSignal.timeout(3500)]) },
    );
    if (!response.ok) return null;
    const data = await response.json();
    return data?.meta?.campus && data?.catalog ? data : null;
  } catch {
    return null;
  }
}

function useResults(
  campus: string,
  term: string,
  query: string,
  attempt: number,
) {
  const [last, show] = useState<{ key: string; result: SearchResults }>();
  const key = JSON.stringify([campus, term, query, attempt]);
  useEffect(() => {
    if (query.length < 2) return;
    const controller = new AbortController();
    const signal = controller.signal;
    const scope = { campus, term, query };
    function publish(result: SearchResults) {
      if (!signal.aborted) show({ key, result });
    }
    async function load() {
      const exact = structuredCode(query);
      const backup = exact ? recordsFor([exact], signal) : null;
      const initial = await findStudyCourses(
        scope,
        readCatalog,
        signal,
        !isDevSandbox(),
      );
      if (signal.aborted) return;
      if (initial.items.length) publish(initial);
      const records = await (backup ??
        recordsFor(
          initial.items.map((a) => a.code),
          signal,
        ));
      if (signal.aborted) return;
      const historical =
        records && !initial.items.length && historicalCourse(scope, records);
      const result = {
        ...initial,
        items: historical
          ? [historical]
          : records
            ? initial.items.map((hit) => supplementCourse(hit, records))
            : initial.items,
      };
      publish(result);
      // Request only aggregate course histories. Names are always from the catalog roster.
      const items = await Promise.all(
        result.items.map(async (hit) => {
          const [subject, catalogNumber] = hit.code.split(" ");
          if (!/^[A-Z]+$/.test(subject) || !/^\d/.test(catalogNumber))
            return hit;
          const rating = await rmpPreviews.request({
            subject,
            catalogNumber,
            campus,
            usernames: [],
            instructorScope: "course-history",
          });
          return rating?.status === "available" &&
            rating.identityBasis === "verified" &&
            rating.difficulty != null
            ? { ...hit, difficulty: rating.difficulty }
            : hit;
        }),
      );
      publish({ ...result, items });
    }
    const timer = setTimeout(
      () =>
        void load().catch(() =>
          publish({ items: [], more: false, unavailable: true }),
        ),
      300,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, campus, term, query]);
  return last?.key === key ? last.result : undefined;
}

function Result({
  hit,
  study,
  period,
  version,
  locale,
  reference,
  add,
}: Props & { hit: StudyHit }) {
  const t = (a: string, b: string) => text(locale, a, b);
  const [choice, setChoice] = useState("");
  const hours = availableHours(hit, choice);
  const existing = version.courses.find((c) => c.code === hit.code);
  const option = version.courses.find((c) => c.options.includes(hit.code));
  const when = (value: string) => semesterLabel(periodLabel(value), locale);
  const creditRange =
    hit.min === hit.max ? String(hit.min) : hit.min + "–" + hit.max;
  const course = studySelection(
    hit,
    hours ?? 0,
    period,
    study,
    reference,
    version,
  );
  const historical = hit.observed !== period || hit.source === "archive";
  return (
    <li
      data-study-hit={hit.code}
      className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1.5 px-2.5 py-3 sm:px-3"
    >
      <div className="flex min-w-0 items-start gap-2">
        <span className="hidden sm:inline-flex">
          <SubjectMark subject={hit.code.split(" ")[0]} size={32} />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <strong className="font-semibold text-slate-950">{hit.code}</strong>
            <span className="text-meta font-medium whitespace-nowrap text-slate-700 tabular-nums">
              {creditRange} {t("cr", "学分")}
            </span>
          </div>
          <span className="block leading-snug wrap-anywhere text-slate-700">
            {hit.title}
          </span>
          {!!hit.instructors.length && (
            <p className="mt-0.5 text-meta wrap-anywhere text-muted-foreground">
              {hit.instructors.slice(0, 3).join(", ")}
              {hit.instructors.length > 3
                ? " +" + (hit.instructors.length - 3)
                : ""}
            </p>
          )}
        </div>
      </div>
      {existing || option ? (
        <span className="max-w-24 text-right text-meta text-muted-foreground">
          {existing
            ? t("In ", "已在 ") + when(existing.period)
            : t("Alternative", "已有备选")}
        </span>
      ) : (
        <Button
          type="button"
          className="min-h-10 bg-teal-800 text-white hover:bg-teal-900"
          size="sm"
          disabled={hours === null}
          aria-label={t("Add ", "添加 ") + hit.code}
          onClick={() => add(course)}
        >
          <Iconify iconify="lucide:plus" size={16} />
          {t("Add", "添加")}
        </Button>
      )}
      <div className="col-span-full flex flex-wrap items-baseline gap-x-3 gap-y-1 text-meta text-slate-600 sm:pl-10">
        <span className={historical ? "text-amber-800" : "text-teal-800"}>
          {historical
            ? t("History", "历史目录")
            : hit.source === "live"
              ? t("OSU live", "OSU 实时")
              : t("Catalog index", "目录索引")}{" "}
          · {when(hit.observed)}
        </span>
        {course.areas.length > 0 && (
          <span>GE · {course.areas.join(" / ")}</span>
        )}
        {course.requirement && <span>BDP · {study.versionLabel}</span>}
        {hit.metrics
          .filter((m) => m.instrument === "SEI" || m.instrument === "SSLE")
          .map((m) => (
            <span
              key={m.instrument}
              title={
                m.lastTerm +
                " · " +
                m.responseCount +
                t(" responses", " 份回答")
              }
              style={officialRatingPaint(m.instrument)}
              className="rounded bg-[var(--rating-soft)] px-1 whitespace-nowrap text-[var(--rating-ink)]"
            >
              {m.instrument} {m.score.toFixed(1)}/5
            </span>
          ))}
        {hit.difficulty != null && (
          <span
            style={ratingPaint("difficulty")}
            className="rounded bg-[var(--rating-soft)] px-1 text-[var(--rating-ink)]"
          >
            {t("RMP difficulty", "RMP 难度")} {hit.difficulty.toFixed(1)}/5
          </span>
        )}
      </div>
      {historical && (
        <p className="col-span-full text-meta text-amber-800 sm:pl-10">
          {t(
            "Offering in the selected term needs review.",
            "所选学期是否开课仍待核对。",
          )}
        </p>
      )}
      {!option && !existing && hit.min !== hit.max && (
        <label className="col-span-full flex flex-wrap items-center gap-2 text-meta sm:pl-10">
          {t("Choose credits", "选择学分")} ({creditRange})
          <Input
            aria-label={hit.code + " " + t("credits", "学分")}
            inputMode="decimal"
            maxLength={5}
            className="w-20"
            value={choice}
            aria-invalid={!!choice && hours === null}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (hours !== null) add(course);
              }
            }}
            onChange={(e) => setChoice(e.target.value)}
          />
        </label>
      )}
    </li>
  );
}

export function StudyFinder(props: Props) {
  const { locale, study, version, period, manual, add, groups } = props;
  const t = (a: string, b: string) => text(locale, a, b);
  const [raw, write] = useState(
    props.initialSource ? courseKey(props.initialSource) : "",
  );
  const [retry, again] = useState(0);
  const [pendingGroup, pick] = useState(props.initialSource?.id ?? "");
  const field = useRef<HTMLInputElement>(null);
  const query = courseQuery(raw);
  const result = useResults(study.campus, period, query, retry);
  const available = groups
    .flatMap((g) => g.items)
    .filter(
      (item) =>
        !version.courses.some(
          (c) =>
            c.code === courseKey(item) || c.options.includes(courseKey(item)),
        ),
    );
  const chosen = available.find((item) => item.id === pendingGroup);
  const label = t("Course number, title or instructor", "课号、课程名称或教师");
  function reset() {
    write("");
    pick("");
    field.current?.focus();
  }
  return (
    <div className="grid min-w-0 grid-cols-1 gap-2" data-study-search="">
      <label className="flex min-h-12 min-w-0 cursor-text items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-slate-500 focus-within:border-teal-700 focus-within:ring-2 focus-within:ring-teal-700/15">
        <Iconify iconify="lucide:search" size={18} className="shrink-0" />
        <SearchField
          ref={field}
          aria-label={label}
          placeholder={t("Code, title or teacher", "课号、课程名或教师")}
          value={raw}
          maxLength={100}
          className="h-11 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground sm:text-control [&::-webkit-search-cancel-button]:hidden"
          onValueChange={(v) => {
            write(v);
            pick("");
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown" && result?.items.length) {
              e.preventDefault();
              e.currentTarget
                .closest("[data-study-search]")
                ?.querySelector<HTMLElement>(
                  "[data-study-hit] :is(button,input):enabled",
                )
                ?.focus();
            }
            if (e.key === "Enter") {
              e.preventDefault();
              if (result?.unavailable) again((n) => n + 1);
              else {
                const exact = result?.items.find(
                  (hit) => hit.code === structuredCode(query),
                );
                if (exact) {
                  const row = Array.from(
                    e.currentTarget
                      .closest("[data-study-search]")
                      ?.querySelectorAll<HTMLElement>("[data-study-hit]") ?? [],
                  ).find((el) => el.dataset.studyHit === exact.code);
                  const variable = row?.querySelector("input");
                  if (variable) variable.focus();
                  else
                    row
                      ?.querySelector<HTMLButtonElement>("button:enabled")
                      ?.click();
                }
              }
            }
            if (e.key === "Escape" && raw) {
              e.preventDefault();
              e.stopPropagation();
              reset();
            }
          }}
        />
        {raw && (
          <button
            type="button"
            className="flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-muted"
            aria-label={t("Clear course search", "清空课程搜索")}
            onClick={reset}
          >
            <Iconify iconify="lucide:x" size={16} />
          </button>
        )}
      </label>
      {query.length >= 2 && (
        <div className="grid min-w-0 grid-cols-1 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {!result ? (
            <p role="status" className="p-3 text-meta text-muted-foreground">
              {t("Searching courses…", "正在查找课程…")}
            </p>
          ) : result.items.length ? (
            <>
              <ul
                aria-label={t("Matching courses", "匹配课程")}
                className="max-h-[min(55dvh,27rem)] divide-y divide-slate-100 overflow-y-auto overscroll-contain"
              >
                {result.items.map((hit) => (
                  <Result
                    key={query + hit.code}
                    {...props}
                    hit={hit}
                    add={(course) => {
                      add(course, chosen);
                      reset();
                    }}
                  />
                ))}
              </ul>
              {result.more && (
                <p className="border-t px-3 py-2 text-meta text-muted-foreground">
                  {t(
                    "More matches available. Add a name or course number to narrow the list.",
                    "还有更多匹配结果，补充名称或课号可缩小范围。",
                  )}
                </p>
              )}
            </>
          ) : (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 p-3 text-meta text-muted-foreground"
            >
              {result.unavailable
                ? t(
                    "The catalog is unavailable. Your plan is unchanged.",
                    "暂时无法查询目录，已有课程已保留。",
                  )
                : t(
                    "No matches. Try a course number or a different term.",
                    "未找到匹配课程，试试课号或切换学期。",
                  )}
              {result.unavailable && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => again((n) => n + 1)}
                >
                  {t("Retry", "重试")}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {chosen && (
          <p className="basis-full text-meta text-muted-foreground">
            {t(
              "Adding the matching course moves it here with its note and rating.",
              "添加同一门课后，原分区中的课程、批注和评分会一起移到这里。",
            )}
          </p>
        )}
        {!!available.length && (
          <ChoiceSelect
            className="min-w-32 flex-1 rounded-lg border border-slate-200 bg-white"
            aria-label={t("Move from group", "从分区移入")}
            value={pendingGroup}
            onValueChange={(id) => {
              const item = available.find((c) => c.id === id);
              if (item) {
                write(item.subject + " " + item.catalogNumber);
                pick(id);
              }
            }}
          >
            <option value="" disabled>
              {t("Move from group", "从分区移入")}
            </option>
            {available.map((item) => (
              <option value={item.id} key={item.id}>
                {item.subject} {item.catalogNumber} · {item.title}
              </option>
            ))}
          </ChoiceSelect>
        )}
        <button
          type="button"
          className="ml-auto inline-flex min-h-9 items-center gap-1 text-meta font-medium text-slate-600 hover:text-primary hover:underline"
          onClick={() => {
            manual(structuredCode(query) ?? "", chosen?.title ?? "", chosen);
            write("");
            pick("");
          }}
        >
          <Iconify iconify="lucide:pencil" size={14} />
          {t("Enter manually", "手动录入")}
        </button>
      </div>
    </div>
  );
}
