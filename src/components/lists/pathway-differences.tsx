import { text, type Locale } from "@/lib/i18n";
import type { Comparison } from "@/lib/lists/pathway-comparison";
import type { PlanComparison } from "@/lib/lists/plan-match";
import type { Variant } from "@/lib/lists/pathway-schedule";
import { semesterLabel } from "@/lib/planning/workspace";
import { Iconify } from "@/components/ui/icons";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { shortTerm } from "./pathway-option";

export function PlanNotes({
  locale,
  variant,
}: {
  locale: Locale;
  variant: Variant;
}) {
  const items = text(locale, variant.note, variant.noteZh)
    .split(/(?<=。)|(?<=\.)\s+(?=[A-Z])/u)
    .filter(Boolean);
  return (
    <ul className="grid gap-3">
      {items.map((item, i) => (
        <li
          key={i}
          className="flex items-start gap-2.5 text-control leading-relaxed"
        >
          <span
            aria-hidden="true"
            className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-md bg-[#eeebfc] text-meta font-medium text-[#54459a]"
          >
            {i + 1}
          </span>
          {item}
        </li>
      ))}
    </ul>
  );
}

function signed(n: number) {
  return (n > 0 ? "+" : "") + Number(n.toFixed(2));
}

type TermRow = Pick<
  PlanComparison["terms"][number],
  | "term"
  | "plannedCount"
  | "actualCount"
  | "load"
  | "hours"
  | "unknown"
  | "reserved"
  | "onlyPlan"
  | "onlyMe"
  | "incoming"
  | "outgoing"
>;
export function TermComparison({
  rows,
  locale,
  a,
  b,
}: {
  rows: TermRow[];
  locale: Locale;
  a: string;
  b: string;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const max = Math.max(1, ...rows.flatMap((r) => [r.load, r.hours]));
  const count = (n: number) =>
    n + " " + t(n === 1 ? "course" : "courses", "门");
  return (
    <div className="grid gap-3 text-meta tabular-nums">
      <div className="grid grid-cols-2 gap-3 font-semibold wrap-anywhere">
        <span className="text-[#08695c]">A · {a}</span>
        <span className="text-[#6145bd]">B · {b}</span>
      </div>
      <ol className="grid min-w-0 gap-3 @[36rem]/terms:grid-cols-2">
        {rows.map((row) => {
          const pending = !!row.unknown || !!row.reserved;
          return (
            <li
              key={row.term}
              className="grid min-w-0 content-start gap-2 rounded-2xl border border-border bg-card p-3 sm:p-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <h4 className="text-control font-semibold">
                  {semesterLabel(row.term, locale)}
                </h4>
                <span className="text-muted-foreground">
                  {t("B − A", "差值")} ·{" "}
                  {signed(row.actualCount - row.plannedCount)}{" "}
                  {t("courses", "门")} ·{" "}
                  {pending
                    ? t("Credits pending", "学分待核")
                    : signed(row.hours - row.load) + " " + t("cr", "学分")}
                </span>
              </div>
              {([false, true] as const).map((right) => {
                const n = right ? row.hours : row.load;
                return (
                  <div
                    key={String(right)}
                    className="flex min-w-0 items-center gap-2"
                  >
                    <b className={right ? "text-[#6145bd]" : "text-[#08695c]"}>
                      {right ? "B" : "A"}
                    </b>
                    <div
                      aria-hidden="true"
                      className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
                    >
                      <div
                        className={
                          right
                            ? "h-full rounded-full bg-[#8563d0]"
                            : "h-full rounded-full bg-[#149381]"
                        }
                        style={{ width: (n * 100) / max + "%" }}
                      />
                    </div>
                    <span>
                      {count(right ? row.actualCount : row.plannedCount)} ·{" "}
                      {Number(n.toFixed(2))}
                      {right && row.unknown > 0 ? " + ?" : ""} {t("cr", "学分")}
                    </span>
                  </div>
                );
              })}
              {(
                [
                  [t("Moved out", "移出"), row.outgoing],
                  [t("Moved in", "移入"), row.incoming],
                  [t("A only", "仅 A"), row.onlyPlan],
                  [t("B only", "仅 B"), row.onlyMe],
                ] as const
              ).map(
                ([label, codes]) =>
                  codes.length > 0 && (
                    <p key={label} className="wrap-anywhere">
                      <span className="mr-1.5 font-medium text-muted-foreground">
                        {label}
                      </span>
                      {codes.join(" · ")}
                    </p>
                  ),
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

type Place = Comparison["changes"][number]["from"];
function PlaceCell({
  value,
  locale,
  code,
}: {
  value: Place;
  locale: Locale;
  code: boolean;
}) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  const t = (a: string, b: string) => text(locale, a, b);
  return (
    <div className="grid min-w-0 gap-0.5">
      {code && <strong>{value.reserved ? value.title : value.code}</strong>}
      <div className="flex flex-wrap gap-x-1.5">
        <span className="font-semibold">{shortTerm(value.key, locale)}</span>
        <span>
          {value.credits} {t("cr", "学分")}
        </span>
      </div>
      {(value.transfer || value.reserved) && (
        <span className="text-meta text-amber-800">
          {value.transfer ? t("External", "外修") : t("Reserved", "预留")}
        </span>
      )}
    </div>
  );
}

function ChangeList({
  rows,
  locale,
  a,
  b,
}: {
  rows: Comparison["changes"];
  locale: Locale;
  a: string;
  b: string;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  if (!rows.length)
    return (
      <p className="py-4 text-control text-muted-foreground">
        {t(
          "The same courses are scheduled in the same terms.",
          "两份课单的课程与学期安排一致。",
        )}
      </p>
    );
  return (
    <table className="w-full table-fixed text-left text-meta wrap-anywhere tabular-nums sm:text-control">
      <thead>
        <tr className="border-b border-border text-muted-foreground">
          <th scope="col" className="w-[35%] py-2 pr-1 font-medium">
            {t("Course", "课程")}
          </th>
          <th scope="col" className="py-2 pr-1 text-[#08695c]">
            A · {a}
          </th>
          <th className="w-5" aria-label={t("To", "变为")}>
            <Iconify iconify="lucide:arrow-right" size={15} />
          </th>
          <th scope="col" className="py-2 pl-1 text-[#6145bd]">
            B · {b}
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {rows.map(
          (
            {
              original,
              from,
              to,
              moved,
              swapped,
              creditChanged,
              sourceChanged,
            },
            i,
          ) => {
            const shown = from ?? to!;
            const labels = [
              !from && t("Added", "新增"),
              !to && t("Removed", "移除"),
              swapped && t("Swap", "换课"),
              moved &&
                (from!.key < to!.key
                  ? t("Later", "推迟")
                  : t("Earlier", "提前")),
              creditChanged && t("Credits", "学分变化"),
              sourceChanged &&
                (to?.transfer
                  ? t("Off campus", "改为外修")
                  : t("At OSU", "改为校内")),
            ].filter(Boolean);
            return (
              <tr key={original + i}>
                <th scope="row" className="py-3 pr-2 font-semibold">
                  <span>
                    {shown.reserved
                      ? shown.title
                      : swapped
                        ? original
                        : shown.code}
                  </span>
                  <span className="mt-1 block text-meta font-medium text-muted-foreground">
                    {labels.join(" · ")}
                  </span>
                </th>
                <td className="py-2 pr-1 text-[#08695c]">
                  <PlaceCell value={from} locale={locale} code={swapped} />
                </td>
                <td className="text-muted-foreground">
                  <Iconify iconify="lucide:arrow-right" size={14} />
                </td>
                <td className="py-2 pl-1 text-[#6145bd]">
                  <PlaceCell value={to} locale={locale} code={swapped} />
                </td>
              </tr>
            );
          },
        )}
      </tbody>
    </table>
  );
}
export function Changes({
  comparison,
  locale,
  a,
  b,
}: {
  comparison: Comparison;
  locale: Locale;
  a: string;
  b: string;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { changes } = comparison;
  const moved = changes.filter((c) => c.moved);
  const terms = comparison.terms.map(({ key, current, candidate }) => {
    const name = (p: NonNullable<Place>) => (p.reserved ? p.title : p.code);
    const from = changes.filter((c) => c.from?.key === key),
      to = changes.filter((c) => c.to?.key === key);
    return {
      term: (current ?? candidate!).term,
      plannedCount: current?.items.length ?? 0,
      actualCount: candidate?.items.length ?? 0,
      load: current?.load ?? 0,
      hours: candidate?.load ?? 0,
      unknown: 0,
      reserved: 0,
      incoming: to.filter((c) => c.moved).map((c) => name(c.to!)),
      outgoing: from.filter((c) => c.moved).map((c) => name(c.from!)),
      onlyPlan: from
        .filter((c) => !c.to || (!c.moved && c.swapped))
        .map((c) => name(c.from!)),
      onlyMe: to
        .filter((c) => !c.from || (!c.moved && c.swapped))
        .map((c) => name(c.to!)),
    };
  });
  const props = { locale, a, b };
  return (
    <Tabs defaultValue="changes" className="@container/terms min-w-0">
      <TabsList
        aria-label={t("View differences", "查看差异")}
        className="grid w-full grid-cols-3 sm:w-fit"
      >
        <TabsTrigger className="gap-1 px-1 text-meta sm:px-3" value="changes">
          {t("Changes", "全部变动")} {changes.length}
        </TabsTrigger>
        <TabsTrigger className="gap-1 px-1 text-meta sm:px-3" value="moved">
          {t("Moved", "跨学期")} {moved.length}
        </TabsTrigger>
        <TabsTrigger className="gap-1 px-1 text-meta sm:px-3" value="semesters">
          {t("Terms", "按学期")}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="changes">
        <ChangeList rows={changes} {...props} />
      </TabsContent>
      <TabsContent value="moved">
        {moved.length ? (
          <ChangeList rows={moved} {...props} />
        ) : (
          <p className="py-3 text-control">
            {t("No courses moved to another term.", "没有调整学期的课程。")}
          </p>
        )}
      </TabsContent>
      <TabsContent value="semesters">
        <TermComparison rows={terms} {...props} />
      </TabsContent>
    </Tabs>
  );
}
