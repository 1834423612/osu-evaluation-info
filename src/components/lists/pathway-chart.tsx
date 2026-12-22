import { text, type Locale } from "@/lib/i18n";
import { groupYears, type Comparison } from "@/lib/lists/pathway-comparison";
import { semesterLabel } from "@/lib/planning/workspace";
import { seasonLabel } from "./pathway-option";

const paint = (key: string) =>
  key.endsWith("8")
    ? "bg-[#fc9756]"
    : key.endsWith("2")
      ? "bg-[#33bea0]"
      : "bg-[#5894eb]";
export function yearName(index: number, locale: Locale) {
  return text(
    locale,
    "Year " + (index + 1),
    index < 4
      ? "大" + ["一", "二", "三", "四"][index]
      : "第" + (index + 1) + "年",
  );
}

export function LoadChart({
  rows,
  locale,
  comparing,
}: {
  rows: Comparison["terms"];
  locale: Locale;
  comparing: boolean;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const years = groupYears(rows);
  const limit = Math.max(
    18,
    ...rows.map((r) => Math.max(r.current?.load ?? 0, r.candidate?.load ?? 0)),
  );
  if (comparing)
    return (
      <div
        data-chart="semester-load"
        className="mt-2 grid gap-x-3 gap-y-4 text-meta tabular-nums @min-[308px]/load:grid-cols-2 @min-[540px]/load:gap-x-5"
      >
        {years.map(({ year, terms }, i) => (
          <section key={year} className="space-y-1">
            <h3 className="border-b border-[#e9e4df] pb-1 font-medium">
              {yearName(i, locale)}{" "}
              <span className="ml-1 text-muted-foreground">
                {year}–{year + 1}
              </span>
            </h3>
            {terms.map(({ key, current, candidate, delta }) => (
              <a
                key={key}
                href={current ? "#term-" + key : "#plan-differences"}
                className="grid grid-cols-[1.25rem_1fr_auto] items-center gap-x-1 rounded-md py-1 hover:bg-stone-50 @min-[540px]/load:grid-cols-[2rem_1fr_auto]"
              >
                <span className="row-span-2">{seasonLabel(key, locale)}</span>
                {[current, candidate].map((term, j) => (
                  <span
                    key={j}
                    className="grid grid-cols-[0.65rem_1fr_auto] items-center gap-1 @min-[540px]/load:grid-cols-[1rem_1fr_2rem]"
                  >
                    <span
                      className={
                        j
                          ? "font-medium text-[#6443b4]"
                          : "font-medium text-teal-800"
                      }
                    >
                      {j ? "B" : "A"}
                    </span>
                    <span className="h-2 rounded-sm bg-stone-100">
                      <span
                        style={{
                          width: (100 * (term?.load ?? 0)) / limit + "%",
                        }}
                        className={
                          "block h-full rounded-sm motion-safe:transition-[width] " +
                          (j ? "bg-[#8366d6]" : "bg-[#159780]")
                        }
                      />
                    </span>
                    <b className="text-right font-semibold">
                      {term?.load ?? "–"}
                    </b>
                  </span>
                ))}
                <span
                  className={
                    "col-start-3 row-span-2 row-start-1 min-w-6 rounded-md px-1 py-1 text-center font-semibold @min-[540px]/load:min-w-9 " +
                    (delta === 0
                      ? "text-muted-foreground"
                      : delta > 0
                        ? "bg-orange-50 text-orange-900"
                        : "bg-emerald-50 text-emerald-800")
                  }
                >
                  {delta === 0 ? "=" : delta > 0 ? "+" + delta : delta}
                </span>
              </a>
            ))}
          </section>
        ))}
      </div>
    );
  const height = (n: number) => (100 * n) / limit + "%";
  return (
    <div
      data-chart="semester-load"
      className="relative mt-7 min-w-0 text-meta tabular-nums sm:mt-8 sm:pl-7"
      style={rows.length > 10 ? { minWidth: rows.length * 34 } : undefined}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-24 sm:left-7 sm:h-36"
      >
        {[0, 6, 12, 18].map((n) => (
          <div
            key={n}
            className={
              "absolute inset-x-0 border-t " +
              (n ? "border-dashed border-slate-200" : "border-slate-300")
            }
            style={{ bottom: height(n) }}
          >
            <span className="absolute -left-7 hidden w-5 -translate-y-1/2 text-right text-slate-500 sm:block">
              {n}
            </span>
          </div>
        ))}
      </div>
      <div className="relative flex">
        {years.map(({ year, terms }, i) => (
          <div
            key={year}
            className="min-w-0 border-l border-[#e9edf5] first:border-l-0 sm:px-2"
            style={{ flex: terms.length }}
          >
            <div className="flex">
              {terms.map(({ key, current, candidate }) => {
                const first = current?.load ?? 0;
                const label = semesterLabel(
                  (current ?? candidate)!.term,
                  locale,
                );
                const credits = t(" credits", " 学分");
                const description = label + " · " + first + credits;
                return (
                  <a
                    key={key}
                    href={current ? "#term-" + key : "#plan-differences"}
                    title={description}
                    aria-label={description}
                    className="group flex min-w-0 flex-1 flex-col items-center gap-1 rounded-md text-center hover:bg-slate-400/10 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-ring max-[380px]:tracking-tight"
                  >
                    <span className="relative flex h-24 w-full items-end justify-center gap-[2px] sm:h-36">
                      <b
                        className="absolute left-1/2 -translate-x-1/2 pb-0.5 font-semibold tracking-tight whitespace-nowrap sm:text-control"
                        style={{
                          bottom: height(first),
                        }}
                      >
                        {first || "–"}
                      </b>
                      <span
                        className={
                          "rounded-t-[5px] group-hover:brightness-90 motion-safe:transition-[height] motion-safe:duration-300 " +
                          ("w-[60%] max-w-11 " + paint(key))
                        }
                        style={{ height: height(first) }}
                      />
                    </span>
                    <span className="text-slate-600">
                      {seasonLabel(key, locale)}
                    </span>
                  </a>
                );
              })}
            </div>
            <div className="mt-1 text-center font-semibold text-slate-700">
              {yearName(i, locale)}
              <span className="ml-1.5 hidden font-normal text-slate-500 xl:inline">
                {year}–{String(year + 1).slice(2)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
