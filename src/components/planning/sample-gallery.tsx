"use client";
import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SearchField } from "@/components/ui/search-field";
import { createLocalTextIndex } from "@/lib/search/local-text";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { StateNotice } from "@/components/ui/workspace-panel";
import { text, type Locale } from "@/lib/i18n";
import {
  referenceUrl,
  type ReferenceIndex,
  type RefSample,
  type SampleDetail,
  type SampleIndex,
} from "@/lib/planning/reference-model";
import {
  SampleTimeline,
  ProgramActions,
  type AddCourse,
  type ExampleDestination,
  type ProgramLink,
} from "./sample-detail";
import {
  category,
  historical,
  priority,
  programTitle,
  sampleKind,
  sampleLabel,
  sampleYear,
  type Archive,
} from "./sample-evidence";

type Gallery = SampleIndex &
  Pick<ReferenceIndex, "programs"> & { archive?: SampleDetail[] };
const SimulatedExamples = lazy(() => import("./simulated-examples"));
type Selection = { id: string; program: number | null };
async function load(signal: AbortSignal): Promise<Gallery> {
  const examples = await fetch(referenceUrl({ view: "examples" }), { signal });
  if (examples.status === 503 || examples.status === 404) {
    const legacy = await fetch("/api/planning/curricula?gallery=1", { signal });
    if (!legacy.ok) throw Error();
    const data: { samples: Archive[] } = await legacy.json();
    const archive = data.samples.map(historical);
    return {
      edition: "archive",
      archive,
      samples: archive.map((s) => s.sample),
      programs: [],
    };
  }
  if (!examples.ok) throw Error();
  const list: SampleIndex = await examples.json();
  const directory = await fetch(referenceUrl({ view: "index" }), { signal });
  if (!directory.ok) throw Error();
  const { programs, edition }: ReferenceIndex = await directory.json();
  if (
    !edition ||
    edition !== list.edition ||
    !Array.isArray(list.samples) ||
    !Array.isArray(programs)
  )
    throw Error();
  return { ...list, programs };
}
async function readSample(
  gallery: Gallery,
  selection: Selection,
  signal: AbortSignal,
) {
  if (gallery.archive) {
    const detail = gallery.archive.find((d) => d.sample.id === selection.id);
    if (!detail) throw Error();
    return detail;
  }
  const result = await fetch(
    referenceUrl({
      view: "sample",
      example: selection.id,
      ...(selection.program === null ? {} : { program: selection.program }),
    }),
    { signal },
  );
  if (!result.ok) throw Error();
  const detail: SampleDetail = await result.json();
  if (
    detail.edition !== gallery.edition ||
    detail.sample.id !== selection.id ||
    detail.programId !== selection.program ||
    !Array.isArray(detail.periods)
  )
    throw Error();
  return detail;
}
function Schedule({
  locale,
  gallery,
  selection,
  onProgram,
  onPlanProgram,
  destination,
  addCourse,
}: {
  locale: Locale;
  gallery: Gallery;
  selection: Selection;
  onProgram?: ProgramLink;
  onPlanProgram?: (programId: number) => void;
  destination?: ExampleDestination;
  addCourse: AddCourse;
}) {
  const [attempt, setAttempt] = useState(0),
    [detail, setDetail] = useState<SampleDetail | null>(null),
    [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    readSample(gallery, selection, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setDetail(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [gallery, selection, attempt]);
  if (error)
    return (
      <StateNotice>
        {text(
          locale,
          "This schedule could not be verified.",
          "无法核验这份课表。",
        )}{" "}
        <Button
          variant="link"
          onClick={() => {
            setError(false);
            setAttempt((n) => n + 1);
          }}
        >
          {text(locale, "Retry", "重试")}
        </Button>
      </StateNotice>
    );
  if (!detail)
    return (
      <p role="status">{text(locale, "Loading schedule…", "正在读取课表…")}</p>
    );
  return (
    <SampleTimeline
      detail={detail}
      locale={locale}
      program={gallery.programs.find((p) => p.id === selection.program)}
      addCourse={addCourse}
      onProgram={onProgram}
      onPlanProgram={onPlanProgram}
      destination={destination}
    />
  );
}
type Props = {
  locale: Locale;
  addCourse: AddCourse;
  programId?: number;
  onProgram?: ProgramLink;
  onPlanProgram?: (programId: number) => void;
  destination?: ExampleDestination;
};
export function SampleGallery(props: Props) {
  return <GalleryView key={props.programId ?? "all"} {...props} />;
}

function GallerySources({
  locale,
  edition,
  directory,
  programId,
  onPlanProgram,
  onProgram,
  children,
}: Pick<Props, "locale" | "programId" | "onPlanProgram" | "onProgram"> & {
  edition?: string;
  directory: ReadonlyMap<number, ReferenceIndex["programs"][number]>;
  children: ReactNode;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <section
      className="rr-block @container/gallery mr-5 min-w-0 sm:mr-3 xl:mr-9 2xl:mr-0"
      data-analytics-area="planning_examples"
      data-telemetry-private=""
    >
      <h2 className="mt-0 mb-3 text-section-title font-semibold tracking-tight">
        {t("Four-year sample schedules", "四年示例课表")}
      </h2>
      <Tabs
        defaultValue="official"
        activationMode="manual"
        className="min-w-0 gap-3"
      >
        <TabsList
          aria-label={t("Schedule source", "课表来源")}
          className="grid w-full max-w-sm grid-cols-2"
        >
          <TabsTrigger value="official" className="min-h-11 whitespace-normal">
            {t("OSU sources", "OSU 资料")}
          </TabsTrigger>
          <TabsTrigger
            value="simulation"
            className="min-h-11 whitespace-normal"
          >
            {t("AI simulations", "AI 模拟示例")}
          </TabsTrigger>
        </TabsList>
        <TabsContent
          value="official"
          className="min-w-0 focus-visible:outline-2 focus-visible:outline-ring"
        >
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p className="m-0 text-control leading-relaxed text-muted-foreground">
              {t(
                "Compare course sequences. Use your own degree audit to check requirements and credits.",
                "参考示例了解课程顺序。毕业要求和学分以个人学业审核为准。",
              )}
            </p>
            {edition && (
              <span className="text-meta text-muted-foreground">
                {t("Edition", "数据版本")} · {edition}
              </span>
            )}
          </div>
          {children}
        </TabsContent>
        <TabsContent
          value="simulation"
          className="min-w-0 focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Suspense
            fallback={
              <p role="status">
                {t("Loading AI simulations…", "正在读取 AI 模拟示例…")}
              </p>
            }
          >
            <SimulatedExamples
              key={programId ?? "all"}
              locale={locale}
              directory={directory}
              edition={edition}
              initialProgram={programId}
              onProgram={onProgram}
              onPlanProgram={onPlanProgram}
            />
          </Suspense>
        </TabsContent>
      </Tabs>
    </section>
  );
}
function GalleryView({
  locale,
  addCourse,
  programId,
  onProgram,
  onPlanProgram,
  destination,
}: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [gallery, setGallery] = useState<Gallery | null>(null),
    [error, setError] = useState(false),
    [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState(""),
    [program, setProgram] = useState(programId ? String(programId) : ""),
    [scope, setScope] = useState("candidate"),
    [college, setCollege] = useState("");
  const [selection, setSelection] = useState<Selection | null>(null),
    [limit, setLimit] = useState(24);
  const heading = useRef<HTMLHeadingElement>(null),
    revealFirst = useRef(false),
    previous = useRef("");
  useEffect(() => {
    const c = new AbortController();
    load(c.signal)
      .then((data) => {
        if (!c.signal.aborted) {
          setGallery(data);
          if (data.archive) {
            setProgram("");
            setCollege("");
            setScope("");
          } else setScope("candidate");
        }
      })
      .catch(() => {
        if (!c.signal.aborted) setError(true);
      });
    return () => c.abort();
  }, [attempt]);
  useEffect(() => {
    const before = previous.current;
    if (selection) {
      previous.current = selection.id;
      heading.current?.focus();
    } else if (before) {
      previous.current = "";
      document.getElementById("sample-" + before)?.focus();
    }
  }, [selection]);
  const directory = useMemo(
    () => new Map(gallery?.programs.map((p) => [p.id, p])),
    [gallery],
  );
  const linked = useMemo(() => {
    const ids = new Set(gallery?.samples.flatMap((s) => s.programIds));
    return (gallery?.programs ?? [])
      .filter((p) => ids.has(p.id) || String(p.id) === program)
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [gallery, program]);
  const sampleIndex = useMemo(
    () =>
      createLocalTextIndex(gallery?.samples ?? [], (sample) => [
        sample.title,
        sample.focus ?? "",
        sample.year ?? "",
        sample.geSystem ?? "",
        sample.version ?? "",
        sample.campus ?? "",
        ...sample.programIds.flatMap((id) => {
          const p = directory.get(id);
          return p
            ? [p.title, p.code, p.degree ?? "", p.college, p.fullName ?? ""]
            : [];
        }),
      ]),
    [gallery, directory],
  );
  const matches = useMemo(() => {
    return sampleIndex
      .filter(query)
      .filter((s) => {
        if (program && !s.programIds.includes(Number(program))) return false;
        return (
          !college ||
          s.programIds.some((id) => directory.get(id)?.college === college)
        );
      })
      .sort(
        (a, b) =>
          priority(a) - priority(b) ||
          a.title.localeCompare(b.title) ||
          String(b.year ?? "").localeCompare(String(a.year ?? "")) ||
          a.id.localeCompare(b.id),
      );
  }, [sampleIndex, directory, program, college, query]);
  const visible = useMemo(
    () =>
      matches.filter((s) => {
        if (scope === "four") return s.type.startsWith("four_year");
        if (scope === "candidate") return category(s) === "candidate";
        if (scope === "review") return category(s) !== "candidate";
        return true;
      }),
    [scope, matches],
  );
  const selectedProgram = useMemo(() => {
    if (program) return directory.get(Number(program));
    const input = query.trim().toLowerCase();
    if (!input) return;
    const exact = linked.filter(
      (p) =>
        (!college || p.college === college) &&
        [p.code, p.title, p.fullName].some(
          (name) => name?.toLowerCase() === input,
        ),
    );
    return exact.length === 1 ? exact[0] : undefined;
  }, [program, directory, query, college, linked]);
  useEffect(() => {
    if (!revealFirst.current) return;
    revealFirst.current = false;
    if (visible[0]) document.getElementById("sample-" + visible[0].id)?.focus();
  }, [visible]);
  const readOnlyMatches =
    scope === "candidate" ? matches.length - visible.length : 0;
  const selected = gallery?.samples.find((s) => s.id === selection?.id);
  function choose(s: RefSample) {
    const id =
      s.programIds.find((id) => id === selectedProgram?.id) ??
      s.programIds.find(
        (id) => college && directory.get(id)?.college === college,
      ) ??
      s.programIds[0] ??
      null;
    setSelection({ id: s.id, program: id });
  }
  const retry = () => {
    setError(false);
    setGallery(null);
    setSelection(null);
    setAttempt((n) => n + 1);
  };
  const field = "h-11 w-full min-w-0 justify-between";
  return (
    <GallerySources
      locale={locale}
      directory={directory}
      edition={gallery?.archive ? undefined : gallery?.edition}
      programId={
        selection?.program ??
        selectedProgram?.id ??
        (program ? Number(program) : gallery?.archive ? programId : undefined)
      }
      onProgram={onProgram}
      onPlanProgram={onPlanProgram}
    >
      {error ? (
        <StateNotice>
          {t("The sample library is unavailable.", "示例库暂不可用。")}{" "}
          <Button variant="link" onClick={retry}>
            {t("Retry", "重试")}
          </Button>
        </StateNotice>
      ) : !gallery ? (
        <p role="status">{t("Loading examples…", "正在加载示例…")}</p>
      ) : (
        <>
          {gallery.archive && (
            <StateNotice>
              {t(
                "The current library is unavailable. Historical examples are read-only and may be incomplete.",
                "新库暂不可用。以下为只读历史示例，内容可能不完整。",
              )}
              <Button variant="link" onClick={retry}>
                {t("Retry current library", "重新连接新库")}
              </Button>
            </StateNotice>
          )}
          {selected && selection ? (
            <>
              <Button
                variant="ghost"
                className="mb-2 min-h-11 px-0 text-primary"
                onClick={() => setSelection(null)}
              >
                <Iconify iconify="lucide:arrow-left" size={16} />
                {t("All examples", "所有示例")}
              </Button>
              <h3
                tabIndex={-1}
                ref={heading}
                className="m-0 scroll-mt-[calc(var(--app-header-height)+5rem)] text-card-title font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring"
              >
                {selected.title}
              </h3>
              {selected.focus && (
                <p className="my-1 text-control text-muted-foreground">
                  {selected.focus}
                </p>
              )}
              {selected.programIds.length > 1 ? (
                <ChoiceSelect
                  aria-label={t("Linked program", "关联专业")}
                  className={field + " mt-2 max-w-xl"}
                  value={String(selection.program)}
                  onValueChange={(id) =>
                    setSelection({ id: selection.id, program: Number(id) })
                  }
                >
                  {selected.programIds.map((id) => {
                    const p = directory.get(id);
                    return (
                      <option key={id} value={String(id)}>
                        {p ? programTitle(p) : "#" + id}
                      </option>
                    );
                  })}
                </ChoiceSelect>
              ) : selection.program !== null &&
                directory.has(selection.program) ? (
                <p className="my-1 text-meta text-muted-foreground">
                  {programTitle(directory.get(selection.program)!)}
                </p>
              ) : null}
              <Schedule
                key={selection.id + ":" + selection.program}
                locale={locale}
                gallery={gallery}
                selection={selection}
                addCourse={addCourse}
                onProgram={onProgram}
                onPlanProgram={onPlanProgram}
                destination={destination}
              />
            </>
          ) : (
            <>
              <div className="grid min-w-0 gap-2 @min-[35rem]/gallery:grid-cols-2 @min-[58rem]/gallery:grid-cols-[1.3fr_1fr_1fr_1fr]">
                <SearchField
                  appearance="field"
                  value={query}
                  onValueChange={(value) => {
                    setQuery(value);
                    setLimit(24);
                  }}
                  aria-label={t("Find a sample schedule", "查找示例课表")}
                  placeholder={t("Program, track or year", "专业、方向或年份")}
                />
                {!gallery.archive && (
                  <>
                    <ChoiceSelect
                      aria-label={t("College", "学院")}
                      className={field}
                      value={college}
                      onValueChange={(id) => {
                        setCollege(id);
                        setProgram("");
                        setLimit(24);
                      }}
                    >
                      <option value="">{t("All colleges", "全部学院")}</option>
                      {[
                        ...new Set(
                          linked.map((p) => p.college).filter(Boolean),
                        ),
                      ]
                        .sort()
                        .map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                    </ChoiceSelect>
                    <ChoiceSelect
                      aria-label={t("Program", "专业")}
                      className={field}
                      value={program}
                      onValueChange={(id) => {
                        setProgram(id);
                        setLimit(24);
                      }}
                    >
                      <option value="">{t("All programs", "全部专业")}</option>
                      {linked
                        .filter((p) => !college || p.college === college)
                        .map((p) => (
                          <option key={p.id} value={String(p.id)}>
                            {programTitle(p)}
                          </option>
                        ))}
                    </ChoiceSelect>
                    <ChoiceSelect
                      aria-label={t("Schedule type", "示例类型")}
                      value={scope}
                      className={field}
                      onValueChange={(value) => {
                        setScope(value);
                        setLimit(24);
                      }}
                    >
                      <option value="candidate">
                        {t("Published semester plans", "已发布的学期制示例")}
                      </option>
                      <option value="review">
                        {t(
                          "Archives, proposals and review",
                          "历史、提案与待核对资料",
                        )}
                      </option>
                      <option value="four">
                        {t("All four-year sources", "全部四年资料")}
                      </option>
                      <option value="">{t("All sources", "全部资料")}</option>
                    </ChoiceSelect>
                  </>
                )}
              </div>
              <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 text-meta text-muted-foreground">
                <span role="status">
                  {visible.length} / {matches.length} {t("examples", "份示例")}
                </span>
                <Button
                  variant="ghost"
                  className="min-h-10 text-primary"
                  onClick={() => {
                    setCollege("");
                    setProgram("");
                    setQuery("");
                    setScope(gallery.archive ? "" : "candidate");
                    setLimit(24);
                  }}
                >
                  {t("Reset filters", "重置筛选")}
                </Button>
              </div>
              {!visible.length && (
                <div className="border-t border-border pt-4 pb-2">
                  <p role="status" className="m-0 text-control leading-relaxed">
                    {selectedProgram && !program && (
                      <strong>{programTitle(selectedProgram)} · </strong>
                    )}
                    {scope === "candidate" &&
                    (selectedProgram || readOnlyMatches > 0)
                      ? t(
                          "No published four-year semester schedule matches this selection.",
                          "当前筛选下暂无已发布的学期制四年课表。",
                        )
                      : t(
                          "No matching examples. Clear filters or check the program requirements.",
                          "暂无匹配示例。请清除筛选或查看专业要求。",
                        )}
                  </p>
                  {selectedProgram && (
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                      <ProgramActions
                        locale={locale}
                        program={selectedProgram}
                        onProgram={onProgram}
                        onPlanProgram={onPlanProgram}
                      />
                    </div>
                  )}
                </div>
              )}
              {readOnlyMatches > 0 && (
                <Button
                  variant="link"
                  className="mb-2 h-auto min-h-11 max-w-full justify-start px-0 text-left whitespace-normal"
                  onClick={() => {
                    revealFirst.current = true;
                    setScope("review");
                    setLimit(24);
                  }}
                >
                  <Iconify iconify="lucide:file-text" size={16} />
                  {t(
                    `View ${readOnlyMatches} read-only source${readOnlyMatches === 1 ? "" : "s"}`,
                    `查看 ${readOnlyMatches} 份只读资料`,
                  )}
                </Button>
              )}
              <div className="grid min-w-0 gap-x-6 @min-[38rem]/gallery:grid-cols-2 @min-[65rem]/gallery:grid-cols-3">
                {visible.slice(0, limit).map((s) => (
                  <button
                    key={s.id}
                    id={"sample-" + s.id}
                    onClick={() => choose(s)}
                    className="group flex min-w-0 scroll-mt-[calc(var(--app-header-height)+5rem)] flex-col items-start gap-1 border-t border-border px-1 py-4 text-left wrap-anywhere hover:bg-card focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className="flex w-full flex-wrap justify-between gap-x-2 text-meta text-muted-foreground">
                      <span
                        className={
                          category(s) === "candidate"
                            ? "font-medium text-[#175851]"
                            : ""
                        }
                      >
                        {sampleLabel(s, locale)}
                      </span>
                      <span>{sampleKind(s, locale)}</span>
                    </span>
                    <strong className="text-body leading-snug font-semibold group-hover:text-primary">
                      {s.title}
                    </strong>
                    {s.focus && (
                      <span className="text-control text-muted-foreground">
                        {s.focus}
                      </span>
                    )}
                    <span className="text-meta text-muted-foreground">
                      {[
                        sampleYear(s),
                        s.campus,
                        ...s.programIds.map((id) => directory.get(id)?.code),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    <span className="mt-auto flex w-full flex-wrap items-center justify-between gap-x-2 pt-2 text-meta">
                      <span className="inline-flex items-center gap-2">
                        <Iconify iconify="lucide:calendar-days" size={16} />
                        {s.semesters || s.periods}{" "}
                        {s.semesters
                          ? t("semesters", "个学期")
                          : s.type.includes("quarter")
                            ? t("quarters", "个季度")
                            : t("periods", "个阶段")}
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-primary">
                        {category(s) === "candidate"
                          ? t("View schedule", "查看课表")
                          : t("View source", "查看资料")}
                        <Iconify iconify="lucide:chevron-right" size={15} />
                      </span>
                    </span>
                  </button>
                ))}
              </div>
              {visible.length > limit && (
                <Button
                  variant="outline"
                  className="mt-3 min-h-11 w-full"
                  onClick={() => setLimit((n) => n + 24)}
                >
                  {t("Show more examples", "显示更多示例")}
                </Button>
              )}
            </>
          )}
        </>
      )}
    </GallerySources>
  );
}
