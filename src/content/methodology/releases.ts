import { text, type Locale } from "../../lib/i18n.ts";

// The workbook index maps files to requests. A term alone cannot identify one.
const requests = [
  ["https://foia.grades.llc/schools/osu/requests/c995479e", "SU2019–AU2024"],
  ["https://foia.grades.llc/schools/osu/requests/2cf72a17", "SP2025"],
  ["https://foia.grades.llc/schools/osu/requests/b857eb39", "SU2025"],
  ["https://foia.grades.llc/schools/osu/requests/71e861cb", "AU2025"],
  ["https://foia.grades.llc/schools/osu/requests/36e4d3bb", "SP2026"],
  ["https://foia.grades.llc/schools/osu/requests/43eeb95c", "SU2026"],
] as const;

export function requestScope(url: string, locale: Locale) {
  if (url === requests[0][0])
    return text(
      locale,
      "SU2019–AU2024 files (SP2022–AU2024 requested)",
      "实表 SU2019–AU2024（申请 SP2022–AU2024）",
    );
  return (
    requests.find(([href]) => href === url)?.[1] ??
    text(locale, "Request page", "公开申请页")
  );
}

export function releaseLinks(locale: Locale) {
  return [
    ...requests.map(([href]) => ({
      href,
      label: "Grades LLC · " + requestScope(href, locale),
    })),
    {
      href: "https://grades.llc/terms",
      label: text(locale, "Grades LLC terms of use", "Grades LLC 使用条款"),
    },
  ];
}
