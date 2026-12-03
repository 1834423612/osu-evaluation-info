import type {
  CatalogAvailability,
  CatalogCourse,
  CatalogFacet,
  CatalogResponse,
  CatalogSearch,
  CatalogSection,
  CatalogTerm,
} from "./types";
import {
  isDecimalCourseVariant,
  parseExactCourseQuery,
} from "./exact-search.ts";
import { feesForCampus, isFeeAttribute } from "./fees.ts";
import { searchRankedCatalog } from "./ranked-search.ts";
import { editDistance, normalizeSearchText } from "./search-query.ts";

const dayNames = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];
import { FILTER_KEYS } from "./filter-keys.ts";
export { FILTER_KEYS } from "./filter-keys.ts";

type JsonObject = Record<string, unknown>;
function object(value: unknown): JsonObject {
  return value !== null && typeof value === "object"
    ? (value as JsonObject)
    : {};
}
function list(value: unknown): JsonObject[] {
  return Array.isArray(value) ? value.map(object) : [];
}
function str(value: unknown): string {
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : "";
}
function nullable(value: unknown): string | null {
  return str(value) || null;
}
function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function attributes(value: unknown) {
  return list(value)
    .map((a) => ({
      name: str(a.name),
      value: str(a.value),
      description: str(a.description),
    }))
    .filter((a) => a.description);
}

function normalizeSection(
  input: JsonObject,
  termCode: string,
  course: JsonObject,
): CatalogSection {
  const instructors = new Map<string, { name: string; email: string | null }>();
  const meetings = list(input.meetings).map((meeting) => {
    for (const instructor of list(meeting.instructors)) {
      const name = str(instructor.displayName);
      const email = nullable(instructor.email);
      if (name) instructors.set(email ?? name, { name, email });
    }
    const location =
      str(meeting.buildingDescription) ||
      [str(meeting.facilityDescription), str(meeting.room)]
        .filter(Boolean)
        .join(" ");
    return {
      days: dayNames.flatMap((day, i) => (meeting[day] === true ? [i] : [])),
      startTime: nullable(meeting.startTime),
      endTime: nullable(meeting.endTime),
      startDate: nullable(meeting.startDate),
      endDate: nullable(meeting.endDate),
      location: location || null,
    };
  });
  return {
    id: `${termCode}-${str(input.classNumber)}`,
    classNumber: str(input.classNumber),
    section: str(input.section),
    component: str(input.component),
    instructionMode: str(input.instructionMode),
    // Search results contain placeholders. Only /classes/availability supplies seats.
    enrollmentStatus: "",
    enrollmentTotal: null,
    waitlistTotal: null,
    session: str(input.sessionDescription),
    sessionCode: str(input.sessionCode),
    holidaySchedule: str(input.holidaySchedule),
    instructors: [...instructors.values()],
    meetings,
    courseId: str(input.courseId) || str(course.courseId),
    courseOfferingNumber:
      str(input.courseOfferingNumber) || str(course.offeringNumber),
    termCode,
    campusCode: str(input.secCampus) || str(course.campusCode),
    attributes: attributes(input.attributes),
    fees: feesForCampus(
      [...attributes(course.courseAttributes), ...attributes(input.attributes)],
      str(input.secCampus) || str(course.campusCode),
    ),
  };
}

export function normalizeOfficialCourse(
  item: JsonObject,
  requestedTerm: string,
  availability: CatalogAvailability = {
    source: "unavailable",
    fetchedAt: null,
  },
): CatalogCourse {
  void availability; // Search provenance never establishes actual seat availability.
  const c = object(item.course);
  const sections = list(item.sections);
  const termCode = str(sections[0]?.termCode) || requestedTerm;
  const campusCode = str(c.campusCode);
  return {
    availability: { source: "unavailable", fetchedAt: null },
    id: `${termCode}-${str(c.subject)}-${str(c.catalogNumber)}-${campusCode}`,
    courseId: str(c.courseId),
    courseIds: str(c.courseId) ? [str(c.courseId)] : [],
    subject: str(c.subject),
    subjectName: str(c.subjectDesc),
    catalogNumber: str(c.catalogNumber),
    title: str(c.title),
    description: str(c.description),
    creditsMin: num(c.minUnits) ?? 0,
    creditsMax: num(c.maxUnits) ?? 0,
    campus: str(c.campus),
    campusCode,
    term: str(c.term),
    termCode,
    academicCareer: str(c.academicCareer),
    academicCareers: str(c.academicCareer) ? [str(c.academicCareer)] : [],
    attributes: [
      ...new Set(
        attributes(c.courseAttributes)
          .filter((a) => !isFeeAttribute(a))
          .map((a) => a.description)
          .filter(Boolean),
      ),
    ],
    fees: feesForCampus(attributes(c.courseAttributes), campusCode),
    sections: sections.map((s) => normalizeSection(s, termCode, c)),
    // The official endpoint groups only the sections in this 200-hit page.
    sectionsPartial: true,
  };
}

/** Offerings are internal variants of the same term/subject/catalog/campus course. */
export function mergeCatalogCourse(
  existing: CatalogCourse,
  incoming: CatalogCourse,
): CatalogCourse {
  const sections = new Map(
    existing.sections.map((section) => [section.id, section]),
  );
  for (const section of incoming.sections) sections.set(section.id, section);
  return {
    ...existing,
    courseIds: [
      ...new Set(
        [
          ...(existing.courseIds ?? []),
          ...(incoming.courseIds ?? []),
          existing.courseId,
          incoming.courseId,
        ].filter((id): id is string => Boolean(id)),
      ),
    ],
    title: existing.title || incoming.title,
    description: existing.description || incoming.description,
    creditsMin: Math.min(existing.creditsMin, incoming.creditsMin),
    creditsMax: Math.max(existing.creditsMax, incoming.creditsMax),
    attributes: [...new Set([...existing.attributes, ...incoming.attributes])],
    fees: [
      ...new Map(
        [...(existing.fees ?? []), ...(incoming.fees ?? [])].map((fee) => [
          fee.description,
          fee,
        ]),
      ).values(),
    ],
    academicCareers: [
      ...new Set(
        [
          ...(existing.academicCareers ?? [existing.academicCareer]),
          ...(incoming.academicCareers ?? [incoming.academicCareer]),
        ].filter(Boolean),
      ),
    ],
    availability:
      existing.availability?.source === "official" &&
      incoming.availability?.source === "official"
        ? {
            source: "official",
            fetchedAt:
              [existing.availability.fetchedAt, incoming.availability.fetchedAt]
                .filter((value): value is string => Boolean(value))
                .sort()[0] ?? null,
          }
        : { source: "unavailable", fetchedAt: null },
    sections: [...sections.values()],
    sectionsPartial: existing.sectionsPartial || incoming.sectionsPartial,
  };
}

export class CatalogInputError extends Error {}

export function parseCatalogSearch(params: URLSearchParams): CatalogSearch {
  const limit = params.has("limit") ? Number(params.get("limit")) : 12;
  const page = params.has("page") ? Number(params.get("page")) : 1;
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 24 ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 50
  )
    throw new CatalogInputError("Invalid page or page size.");
  for (const key of ["term", "campus", "subject"]) {
    const value = params.get(key);
    if (value && !/^[\w.-]{1,32}$/.test(value))
      throw new CatalogInputError(`Invalid ${key}.`);
  }
  return {
    q: params.get("q") ?? "",
    term: params.get("term") ?? undefined,
    campus: params.get("campus") ?? undefined,
    subject: params.get("subject") ?? undefined,
    cursor: params.get("cursor") ?? undefined,
    page,
    limit,
    sort: params.get("sort") ?? undefined,
    filters: Object.fromEntries(
      FILTER_KEYS.flatMap((key) =>
        params.has(key) ? [[key, params.get(key)!]] : [],
      ),
    ),
  };
}

/** Same exact matching and normalization in browser reads and scheduled server jobs. */
export function createOfficialCatalogClient(
  endpoints: { search: string; terms: string },
  fetcher: typeof fetch = (...args) => fetch(...args),
) {
  const MAX_CACHE_ENTRIES = 48;
  const CACHE_TTL_MS = 0;
  const cache = new Map<string, { expires: number; value: Promise<unknown> }>();
  const fetchedTimes = new WeakMap<object, string>();
  async function request(path: string): Promise<unknown> {
    const relative = new URL(path, "https://catalog.invalid/");
    const key = relative.pathname.endsWith("searchableTermsV2")
      ? endpoints.terms
      : `${endpoints.search}?${relative.searchParams}`;
    const saved = cache.get(key);
    if (saved && saved.expires > Date.now()) return saved.value;
    if (saved) cache.delete(key);
    while (cache.size >= MAX_CACHE_ENTRIES)
      cache.delete(cache.keys().next().value!);
    const entry = {
      expires: Number.POSITIVE_INFINITY,
      value: Promise.resolve(null) as Promise<unknown>,
    };
    const value = (async () => {
      const response = await fetcher(key, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(20_000),
        cache: "no-store",
      });
      if (!response.ok)
        throw new Error(`OSU course service returned ${response.status}.`);
      const payload = object(await response.json());
      if (!payload.data || typeof payload.data !== "object")
        throw new Error("OSU course service returned an invalid response.");
      fetchedTimes.set(payload.data as object, new Date().toISOString());
      return payload.data;
    })();
    entry.value = value;
    cache.set(key, entry);
    try {
      const result = await value;
      entry.expires = Date.now() + CACHE_TTL_MS;
      return result;
    } catch (error) {
      cache.delete(key);
      throw error;
    }
  }

  async function getSearchableTerms(): Promise<CatalogTerm[]> {
    const payload = object(await request("searchableTermsV2"));
    const terms = list(payload.data)
      .filter((t) => t.classSearch === "Y")
      .map((t) => ({ code: str(t.strm), label: str(t.descr) }));
    if (!terms.length)
      throw new Error("OSU did not publish any searchable terms.");
    return terms.sort((a, b) => b.code.localeCompare(a.code));
  }

  async function searchOfficialCatalog(
    input: CatalogSearch = {},
    raw = false,
    options: { exactPages?: number } = {},
  ): Promise<CatalogResponse> {
    const terms = await getSearchableTerms();
    const term = input.term || terms[0].code;
    const query = normalizeSearchText(input.q ?? "");
    const subject = input.subject;
    const embeddedQuery = parseExactCourseQuery(query);
    const exactQuery = embeddedQuery ?? parseExactCourseQuery(query, subject);
    if (exactQuery && !raw) {
      const conflicts =
        embeddedQuery &&
        subject &&
        embeddedQuery.subject !== subject.toUpperCase();
      const exact = conflicts
        ? {
            courses: [],
            alternatives: [],
            complete: true,
            fetchedAt: new Date().toISOString(),
          }
        : await getOfficialCourse({
            subject: exactQuery.subject,
            catalog: exactQuery.catalogNumber,
            term,
            campus: input.campus ?? "col",
            filters: input.filters,
            maxPages: options.exactPages,
          });
      const courses = exact.courses;
      const sectionCount = courses.reduce(
        (count, course) => count + course.sections.length,
        0,
      );
      return {
        courses,
        page: 1,
        nextCursor: null,
        hasMore: false,
        totalItems: sectionCount,
        matchedSections: exact.complete ? sectionCount : null,
        totalCourses: exact.complete ? courses.length : null,
        totalPages: 1,
        capped: !exact.complete,
        filters: [],
        terms,
        source: "https://classes.osu.edu/",
        sourceMode: "official",
        fetchedAt: exact.fetchedAt || new Date().toISOString(),
        evaluationStatus: "unavailable",
        searchInfo: {
          query,
          kind: "course",
          complete: exact.complete,
          suggestions: exact.alternatives
            .filter(
              (course) =>
                !courses.length ||
                isDecimalCourseVariant(
                  exactQuery.catalogNumber,
                  course.catalogNumber,
                ),
            )
            .map((course) => ({
              query: `${course.subject} ${course.catalogNumber}`,
              label: `${course.subject} ${course.catalogNumber} · ${course.title}`,
              kind: "course",
            })),
        },
      };
    }
    if (query && !raw)
      return searchRankedCatalog(
        input,
        (next) => searchOfficialCatalog(next, true),
        mergeCatalogCourse,
      );
    const campus =
      input.campus?.toLowerCase() === "all"
        ? ""
        : (input.campus ?? "col").toLowerCase();
    if (input.cursor && !/^\d{1,2}:\d{1,3}$/.test(input.cursor))
      throw new CatalogInputError("Invalid course pagination cursor.");
    const [cursorPage, cursorOffset] = (input.cursor ?? "")
      .split(":")
      .map(Number);
    const page = input.cursor ? cursorPage : (input.page ?? 1);
    const offset = input.cursor ? cursorOffset : 0;
    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > 50 ||
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      offset > 200
    ) {
      throw new CatalogInputError("Invalid course pagination cursor.");
    }
    const limit = raw
      ? 200
      : Math.max(1, Math.min(24, Math.floor(input.limit ?? 12)));
    const params = new URLSearchParams({
      q: query,
      client: "class-search-ui",
      p: String(page),
      term,
    });
    if (campus) params.set("campus", campus);
    if (subject) params.set("subject", subject.toLowerCase());
    if (
      ["subject", "-subject", "catalogNumber", "-catalogNumber"].includes(
        input.sort ?? "subject",
      )
    )
      params.set("sort", input.sort ?? "subject");
    for (const key of FILTER_KEYS)
      if (input.filters?.[key])
        params.set(key, input.filters[key].slice(0, 200));
    const data = object(await request(`search?${params}`));
    const groupedCourses = new Map<string, CatalogCourse>();
    for (const item of list(data.courses)) {
      const course = normalizeOfficialCourse(item, term, {
        source: "official",
        fetchedAt: fetchedTimes.get(data) ?? new Date().toISOString(),
      });
      const existing = groupedCourses.get(course.id);
      groupedCourses.set(
        course.id,
        existing ? mergeCatalogCourse(existing, course) : course,
      );
    }
    const allCourses = [...groupedCourses.values()];
    const filters: CatalogFacet[] = list(data.filters).map((f) => ({
      slug: str(f.slug),
      title: str(f.title),
      items: list(f.items).map((i) => ({
        value: str(i.term),
        label: str(i.title),
        count: num(i.count) ?? 0,
        selected: i.selected === true,
      })),
    }));
    const totalItems = num(data.totalItems) ?? 0;
    const totalPages = num(data.totalPages) ?? 0;
    const end = offset + limit;
    const nextCursor =
      end < allCourses.length
        ? `${page}:${end}`
        : page < totalPages
          ? `${page + 1}:0`
          : null;
    const selectedCounts = filters.flatMap((f) =>
      f.items.filter((i) => i.selected).map((i) => i.count),
    );
    return {
      courses: allCourses.slice(offset, end),
      page,
      nextCursor,
      hasMore: nextCursor !== null,
      totalItems,
      totalCourses: null,
      totalPages,
      matchedSections: selectedCounts.length
        ? Math.min(...selectedCounts)
        : totalItems < 10_000
          ? totalItems
          : null,
      capped: totalItems >= 10_000,
      filters,
      terms,
      source: "https://classes.osu.edu/",
      sourceMode: "official",
      fetchedAt: fetchedTimes.get(data) ?? new Date().toISOString(),
      evaluationStatus: "unavailable",
    };
  }

  /** Exact course expansion; never mistake numeric catalog levels for exact catalog filters. */
  async function getOfficialCourse(input: {
    subject: string;
    catalog: string;
    term?: string;
    campus?: string;
    filters?: Record<string, string>;
    maxPages?: number;
  }) {
    const terms = await getSearchableTerms();
    const term = input.term || terms[0].code;
    const campus = (input.campus ?? "col").toLowerCase();
    const params = new URLSearchParams({
      q: input.catalog,
      client: "class-search-ui",
      term,
      subject: input.subject.toLowerCase(),
      p: "1",
    });
    if (campus !== "all") params.set("campus", campus);
    for (const key of FILTER_KEYS)
      if (input.filters?.[key])
        params.set(key, input.filters[key].slice(0, 200));
    const startedAt = Date.now();
    const grouped = new Map<string, CatalogCourse>();
    const maxAlternatives = 6;
    const decimalVariants = new Map<string, CatalogCourse>();
    const nearbyNumbers = new Map<string, CatalogCourse>();
    const requestedNumber = input.catalog.toUpperCase();
    const requestedSubject = input.subject.toUpperCase();
    let fetchedAt = "";
    let complete = false;
    // Bound expansion work even for unusually large independent-study subjects.
    for (
      let page = 1;
      page <= Math.max(1, Math.min(12, input.maxPages ?? 12));
      page++
    ) {
      if (page > 1 && Date.now() - startedAt > 15_000) break;
      params.set("p", String(page));
      let data: JsonObject;
      try {
        data = object(await request(`search?${params}`));
      } catch (error) {
        if (page === 1) throw error;
        else break;
      }
      fetchedAt = fetchedTimes.get(data) ?? new Date().toISOString();
      for (const item of list(data.courses)) {
        const raw = object(item.course);
        const other = str(raw.catalogNumber).toUpperCase();
        if (str(raw.subject).toUpperCase() !== requestedSubject) continue;
        if (other !== requestedNumber) {
          const alternatives = isDecimalCourseVariant(requestedNumber, other)
            ? decimalVariants
            : nearbyNumbers;
          if (
            alternatives.size < maxAlternatives &&
            (other.startsWith(requestedNumber) ||
              editDistance(
                other.replace(/[A-Z].*$/, "").split(".")[0],
                requestedNumber,
                1,
              ) <= 1)
          ) {
            alternatives.set(other, normalizeOfficialCourse(item, term));
          }
          continue;
        }
        const normalized = normalizeOfficialCourse(item, term, {
          source: "official",
          fetchedAt: fetchedTimes.get(data) ?? new Date().toISOString(),
        });
        const existing = grouped.get(normalized.id);
        grouped.set(
          normalized.id,
          existing ? mergeCatalogCourse(existing, normalized) : normalized,
        );
      }
      const totalPages = num(data.totalPages) ?? 0;
      if (page >= totalPages) {
        complete = (num(data.totalItems) ?? 0) < 10_000;
        break;
      }
    }
    const courses = [...grouped.values()];
    for (const course of courses) {
      course.sections.sort((a, b) =>
        a.classNumber.localeCompare(b.classNumber, undefined, {
          numeric: true,
        }),
      );
      course.sectionsPartial = !complete;
    }
    return {
      // Detail requests select one campus; exact all-campus searches use the full list.
      course: courses[0] ?? null,
      courses,
      alternatives: [
        ...decimalVariants.values(),
        ...nearbyNumbers.values(),
      ].slice(0, maxAlternatives),
      fetchedAt,
      complete,
      source: "https://classes.osu.edu/",
      sourceMode: "official" as const,
    };
  }

  return { getSearchableTerms, searchOfficialCatalog, getOfficialCourse };
}
