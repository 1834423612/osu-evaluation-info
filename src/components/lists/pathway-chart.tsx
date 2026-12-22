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
    "大" + ["一", "二", "三", "四"][index],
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
  const height = (n: number) => (100 * n) / limit + "%";
  return (
    <div
      data-chart="semester-load"
      className="relative mt-7 min-w-0 text-meta tabular-nums sm:mt-8 sm:pl-7"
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
              {terms.map(({ key, current, candidate, delta }) => {
                const first = current?.load ?? 0;
                const second = candidate?.load ?? 0;
                const label = semesterLabel(
                  (current ?? candidate)!.term,
                  locale,
                );
                const credits = t(" credits", " 学分");
                const description =
                  label +
                  " · " +
                  first +
                  credits +
                  (comparing ? " → " + second + credits : "");
                const value = comparing ? second : first;
                const showBoth = comparing && first !== second;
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
                          bottom: height(
                            comparing ? Math.max(first, second) : first,
                          ),
                        }}
                      >
                        {showBoth && (
                          <span className="hidden text-[#087565] @min-[720px]/load:inline">
                            {first || "–"}
                            <span className="text-slate-400">→</span>
                          </span>
                        )}
                        <span
                          className={showBoth ? "text-[#6145bd]" : undefined}
                        >
                          {value || "–"}
                        </span>
                      </b>
                      <span
                        className={
                          "rounded-t-[5px] group-hover:brightness-90 motion-safe:transition-[height] motion-safe:duration-300 " +
                          (comparing
                            ? "w-[32%] max-w-6 bg-[#13a28d]"
                            : "w-[60%] max-w-11 " + paint(key))
                        }
                        style={{ height: height(first) }}
                      />
                      {comparing && (
                        <span
                          className="w-[32%] max-w-6 rounded-t-[5px] bg-[#7961d6] group-hover:brightness-90 motion-safe:transition-[height] motion-safe:duration-300"
                          style={{ height: height(second) }}
                        />
                      )}
                    </span>
                    <span className="text-slate-600">
                      {seasonLabel(key, locale)}
                    </span>
                    {comparing && (
                      <span
                        className={
                          delta === 0
                            ? "text-slate-400"
                            : delta > 0
                              ? "font-semibold text-orange-800"
                              : "font-semibold text-emerald-700"
                        }
                      >
                        {delta === 0 ? "·" : delta > 0 ? "+" + delta : delta}
                      </span>
                    )}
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
