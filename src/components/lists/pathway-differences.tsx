import { text, type Locale } from "@/lib/i18n";
import type { Comparison } from "@/lib/lists/pathway-comparison";
import type { Variant } from "@/lib/lists/pathway-schedule";
import { Iconify } from "@/components/ui/icons";
import { shortTerm } from "./pathway-option";

type Place = Comparison["changes"][number]["from"];
function placeName(place: Place, locale: Locale, showCode: boolean) {
  if (!place) return "—";
  const name = place.code.startsWith("@")
    ? place.code.slice(1).split("|")[0]
    : place.code;
  return (
    <>
      {showCode && <strong className="block font-medium">{name}</strong>}
      {shortTerm(place.key, locale)}
      {place.transfer && (
        <span className="ml-1 text-amber-800">
          {text(locale, "External", "外修")}
        </span>
      )}
    </>
  );
}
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
export function Changes({
  changes,
  locale,
  a,
  b,
}: {
  changes: Comparison["changes"];
  locale: Locale;
  a: string;
  b: string;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <table className="w-full table-fixed text-left text-meta wrap-anywhere tabular-nums sm:text-control">
      <thead>
        <tr className="border-b border-slate-200 text-slate-600">
          <th className="w-[39%] py-2 pr-2 font-medium">
            {t("Course", "调整课程")}
          </th>
          <th className="py-2 pr-1 font-semibold text-[#087565]">{a}</th>
          <th className="w-6">
            <Iconify iconify="lucide:arrow-right" size={15} />
          </th>
          <th className="py-2 pl-1 font-semibold text-[#6145bd]">{b}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {changes.map(({ original, from, to }) => {
          const changed = !!from && !!to && from.code !== to.code;
          return (
            <tr key={original}>
              <th scope="row" className="py-2.5 pr-2 font-semibold">
                {changed
                  ? t("Swap", "换课")
                  : original.startsWith("@")
                    ? original.slice(1).split("|")[0]
                    : original}
                {(!from || !to) && (
                  <span className="ml-1 font-medium text-slate-500">
                    {from ? t("Removed", "移出") : t("Added", "新增")}
                  </span>
                )}
              </th>
              <td className="pr-1">{placeName(from, locale, changed)}</td>
              <td />
              <td className="pl-1">{placeName(to, locale, changed)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
