import { useEffect, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { SeasonMark } from "@/components/planning/semester-visuals";
import { text, countLabel, type Locale } from "@/lib/i18n";
import { semesterLabel } from "@/lib/planning/workspace";
import { groupYears } from "@/lib/lists/pathway-comparison";
import type {
  Pathway,
  PathwayTerm,
  Variant,
} from "@/lib/lists/pathway-schedule";
import { yearName } from "./pathway-chart";
import { Legend } from "./pathway-context";
import { PathwayCourse } from "./pathway-course";

type Props = {
  annotations?: import("@/lib/lists/model").StudyCourse[];
  locale: Locale;
  data: Pathway;
  variant: Variant;
  terms: PathwayTerm[];
  choose: (a: string, b: string) => void;
};

function Semester({ term, props }: { term: PathwayTerm; props: Props }) {
  const { locale } = props;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const external = term.items.some((i) => i.transfer);
  const season = term.key.slice(-1);
  return (
    <section
      id={"term-" + term.key}
      tabIndex={-1}
      className="min-w-0 scroll-mt-[calc(var(--app-header-height)+var(--comparison-height)-1.5rem)] overflow-hidden rounded-2xl border border-[#e0e5ed] bg-white target:ring-2 target:ring-[#e7bd82] focus:outline-none"
    >
      <header
        className={
          "flex items-center justify-between gap-2 px-3 py-3 sm:px-4 " +
          (season === "8"
            ? "bg-[#fff5eb]"
            : season === "2"
              ? "bg-[#ecfbf5]"
              : "bg-[#edf6ff]")
        }
      >
        <div className="flex items-center gap-2.5">
          <SeasonMark term={term.key} />
          <div>
            <h3 className="text-card-title font-semibold">
              {semesterLabel(term.term, locale)}
            </h3>
            <p className="mt-0.5 text-meta text-slate-600">
              {term.items.some((x) => x.reserved)
                ? countLabel(locale, term.items.length, "slot", "slots", "项")
                : countLabel(
                    locale,
                    term.items.length,
                    "course",
                    "courses",
                    "门课",
                  )}{" "}
              ·{" "}
              {external
                ? t("Transfer pending", "外修待审")
                : props.data.authorPlan
                  ? t("Author plan", "作者排课")
                  : props.data.target?.shifted ||
                      term.items.some(
                        (i) =>
                          i.replacement &&
                          (i.observed !== term.key ||
                            i.evidenceCampus !== props.data.target?.campus ||
                            !i.classes),
                      )
                    ? t("Check offerings", "待核对开课")
                    : term.key > "1272"
                      ? t("Projected", "推算开课")
                      : t("Published", "已发布")}
            </p>
          </div>
        </div>
        <span className="shrink-0 text-meta text-slate-600">
          <b className="text-section-title font-semibold text-slate-900 tabular-nums">
            {term.load}
          </b>{" "}
          {t("cr", "学分")}
        </span>
      </header>
      <ul className="divide-y divide-slate-100">
        {term.items.map((item) => (
          <PathwayCourse
            period={term.key}
            annotation={props.annotations?.find((c) => c.code === item.code)}
            {...props}
            key={item.original + (item.secondary ? "|" + item.code : "")}
            item={item}
          />
        ))}
      </ul>
    </section>
  );
}

export function PathwayTerms(props: Props) {
  const { terms, locale } = props;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const years = groupYears(terms);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const nav = el.querySelector("nav")!;
    const groups = Array.from(el.querySelectorAll("[data-academic-year]"));
    const container = el
      .closest("[data-pathway-preview]")
      ?.closest(".overflow-y-auto");
    const scroller = container ?? window;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const edge = nav.getBoundingClientRect().bottom + 32;
      const last = container
        ? container.scrollTop + container.clientHeight >=
          container.scrollHeight - 2
        : window.scrollY + window.innerHeight >=
          document.documentElement.scrollHeight - 2;
      setActive(
        last
          ? groups.length - 1
          : Math.max(
              0,
              groups.filter((g) => g.getBoundingClientRect().top <= edge)
                .length - 1,
            ),
      );
    };
    function update() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    const observer = new ResizeObserver(update);
    observer.observe(el);
    scroller.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", update);
      cancelAnimationFrame(frame);
    };
  }, [props.variant.id, props.data.target?.entry]);
  return (
    <article className="min-w-0" ref={ref}>
      <nav
        className="sticky top-[calc(var(--app-header-height)+var(--comparison-height))] z-10 mb-3 flex items-center gap-1 border-b border-[#dfd7cf] bg-background/95 backdrop-blur-sm"
        aria-label={t("Academic years", "学年导航")}
      >
        <h2 className="mr-3 hidden text-section-title font-semibold md:block">
          {t("Courses by term", "学期课表")}
        </h2>
        <div
          className="flex min-w-0 flex-1 [scrollbar-width:none] overflow-x-auto sm:flex-initial"
          onKeyDown={(event) => {
            const tabs = Array.from(event.currentTarget.querySelectorAll("a"));
            const i = tabs.indexOf(event.target as HTMLAnchorElement);
            if (i < 0) return;
            const k = event.key;
            const next =
              k === "ArrowRight"
                ? i + 1
                : k === "ArrowLeft"
                  ? i - 1
                  : k === "Home"
                    ? 0
                    : k === "End"
                      ? tabs.length - 1
                      : null;
            if (next !== null) {
              event.preventDefault();
              tabs[(next + tabs.length) % tabs.length].focus();
            }
          }}
        >
          {years.map(({ year, terms: slots }, i) => (
            <a
              key={year}
              href={"#year-" + year}
              aria-current={active === i ? "location" : undefined}
              className="inline-flex min-h-12 min-w-12 flex-1 flex-col items-center justify-center gap-0.5 border-b-[3px] border-transparent text-meta leading-tight font-medium whitespace-nowrap text-muted-foreground hover:text-primary aria-[current]:border-primary aria-[current]:font-semibold aria-[current]:text-primary sm:min-w-24 sm:flex-row sm:gap-2 sm:px-3 sm:text-control"
            >
              {yearName(i, locale)}
              <span className="text-meta font-normal tabular-nums max-[400px]:hidden">
                {year}–{String(year + 1).slice(-2)}
              </span>
              <span className="sr-only">
                {slots.reduce((sum, s) => sum + s.load, 0)}{" "}
                {t("credits", "学分")}
              </span>
            </a>
          ))}
        </div>
        <div className="ml-auto flex items-center">
          <Legend variant={props.variant} locale={locale} />
          <a
            href="#overview"
            className="ml-auto inline-flex min-h-11 min-w-9 items-center justify-center gap-1 rounded-lg text-control font-medium text-slate-700 hover:bg-white"
            aria-label={t("Back to semester load", "回到学期负荷")}
          >
            <Iconify iconify="lucide:arrow-up" size={16} />
            <span className="hidden sm:inline">
              {t("Overview", "回到总览")}
            </span>
          </a>
        </div>
      </nav>
      {years.map(({ year, terms }, i) => (
        <section
          data-academic-year={year}
          id={"year-" + year}
          key={year}
          tabIndex={-1}
          aria-label={yearName(i, locale)}
          className="mb-6 scroll-mt-[calc(var(--app-header-height)+var(--comparison-height)-1.5rem)] focus:outline-none"
        >
          <div className="mb-2.5 flex items-center gap-2 text-meta text-slate-600">
            <h2 className="text-card-title font-semibold text-slate-900">
              {yearName(i, locale)}
            </h2>
            {year}–{year + 1}
            <span className="h-px flex-1 bg-[#dce2eb]" />
            <span className="font-medium tabular-nums">
              {terms.reduce((n, v) => n + v.load, 0)} {t("credits", "学分")}
            </span>
          </div>
          <div className="grid min-w-0 grid-cols-1 items-start gap-4 md:grid-cols-2">
            {terms.map((term) => (
              <Semester key={term.key} term={term} props={props} />
            ))}
          </div>
        </section>
      ))}
    </article>
  );
}
