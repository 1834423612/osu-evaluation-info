"use client";
import { SceneMascot } from "@/components/brand/scene-mascot";
import { debugFetch, debugServiceControlled } from "@/lib/debug/services";
import { cacheBypassed } from "@/lib/debug/flags";
import { browserStorage } from "@/lib/preferences/browser-storage";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Popover } from "radix-ui";
import { Iconify } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import type {
  DirectoryCandidate,
  DirectoryLookupResult,
  DirectoryRole,
} from "@/lib/people/directory";
import {
  compactDirectoryRoles,
  directoryRoleTone,
  distinctDirectoryAppointments,
  instructorDirectoryQuery,
  selectDirectoryCandidate,
  visibleDirectoryRoles,
  type DirectoryInstructor,
} from "@/lib/people/identity";
import { verifiedOfficialProfileSource } from "@/lib/people/profile-source";
import { directoryRoleBadgeLabel } from "@/lib/people/role-labels";
import { DirectoryEvidence } from "./directory-evidence";
import { InstructorAvatar } from "./instructor-avatar";
import type { Locale } from "@/lib/i18n";
type Props = DirectoryInstructor & {
  locale: Locale;
};
type AvailableDirectoryResult = Extract<
  DirectoryLookupResult,
  {
    status: "available";
  }
> & {
  lookupSubject?: string;
};
type StoredDirectoryResult = {
  verifiedAt: string;
  result: AvailableDirectoryResult;
};
const STORAGE_KEY = "course-atlas:people-directory:v3";
const LOCAL_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const INCOMPLETE_LOCAL_TTL_MS = 30 * 60 * 1000;
const MAX_LOCAL_RECORDS = 256;
const roleSet = new Set<DirectoryRole>([
  "professor",
  "lecturer",
  "faculty",
  "teaching-assistant",
  "student-assistant",
  "student",
  "employee",
]);
const inFlight = new Map<string, Promise<DirectoryLookupResult>>();
const cachedResults = new Map<string, AvailableDirectoryResult>();
const listeners = new Set<() => void>();
const attempts = new Map<string, number>();
const requestQueue: Array<() => void> = [];
let activeRequests = 0;
let nextRequestTimer: ReturnType<typeof setTimeout> | null = null;
function runNextRequest() {
  if (activeRequests >= 2 || !requestQueue.length || nextRequestTimer) return;
  const start = requestQueue.shift()!;
  activeRequests++;
  start();
  nextRequestTimer = setTimeout(() => {
    nextRequestTimer = null;
    runNextRequest();
  }, 350);
}
function completeResult(result: AvailableDirectoryResult) {
  return result.results.some(
    (person) => person.roles.length > 0 || person.appointments.length > 0,
  );
}
function resultIsFresh(result: AvailableDirectoryResult, subject?: string) {
  if (
    !completeResult(result) &&
    subject?.toUpperCase() === "MATH" &&
    result.lookupSubject !== "MATH"
  )
    return false;
  const maxAge = completeResult(result)
    ? LOCAL_TTL_MS
    : INCOMPLETE_LOCAL_TTL_MS;
  const age = Date.now() - Date.parse(result.verifiedAt ?? "");
  return age >= -60000 && age < maxAge;
}
function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}
function publish(identity: string, result: AvailableDirectoryResult) {
  cachedResults.delete(identity);
  cachedResults.set(identity, result);
  while (cachedResults.size > MAX_LOCAL_RECORDS)
    cachedResults.delete(cachedResults.keys().next().value!);
  listeners.forEach((listener) => listener());
}
function useCachedResult(identity: string | null, subject?: string) {
  const result = useSyncExternalStore(
    subscribe,
    () => {
      const cached = identity ? cachedResults.get(identity) : null;
      return !cacheBypassed() && cached && resultIsFresh(cached, subject)
        ? cached
        : null;
    },
    () => null,
  );
  useEffect(() => {
    if (!identity) return;
    const local = readLocal(identity, subject);
    if (local) publish(identity, local);
  }, [identity, subject]);
  return result;
}
const roleLabels: Record<Locale, Record<DirectoryRole, string>> = {
  en: {
    professor: "Professor",
    lecturer: "Lecturer",
    faculty: "Instructor",
    "teaching-assistant": "Teaching assistant",
    "student-assistant": "Student assistant",
    student: "Student information",
    employee: "OSU employee",
  },
  zh: {
    professor: "教授",
    lecturer: "讲师",
    faculty: "教师",
    "teaching-assistant": "TA 助教",
    "student-assistant": "学生助理",
    student: "学生信息",
    employee: "OSU 雇员",
  },
};
function roleLabel(
  role: DirectoryRole,
  person: DirectoryCandidate,
  locale: Locale,
) {
  if (role === "teaching-assistant") {
    const title = person.appointments.map((item) => item.title).join(" ");
    if (/\bgraduate\b/i.test(title))
      return locale === "zh" ? "研究生 TA" : "Graduate TA";
    if (/\bundergraduate\b/i.test(title))
      return locale === "zh" ? "本科生 TA" : "Undergraduate TA";
  }
  return roleLabels[locale][role];
}
function isDirectoryCandidate(value: unknown): value is DirectoryCandidate {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Partial<DirectoryCandidate>;
  return (
    typeof candidate.name === "string" &&
    candidate.name.length > 0 &&
    candidate.name.length <= 180 &&
    Array.isArray(candidate.roles) &&
    candidate.roles.length <= roleSet.size &&
    candidate.roles.every((role) => roleSet.has(role)) &&
    Array.isArray(candidate.appointments) &&
    candidate.appointments.length <= 8 &&
    candidate.appointments.every(
      (appointment) =>
        appointment &&
        typeof appointment.title === "string" &&
        appointment.title.length > 0 &&
        appointment.title.length <= 180 &&
        (appointment.organization === null ||
          (typeof appointment.organization === "string" &&
            appointment.organization.length <= 180)),
    )
  );
}
function isAvailableResult(
  value: unknown,
  identity: string,
): value is AvailableDirectoryResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const result = value as Partial<AvailableDirectoryResult>;
  return (
    result.status === "available" &&
    (result.source === "osu-search" ||
      result.source === "content-api-v2" ||
      result.source === "department-profile") &&
    (result.source === "department-profile"
      ? /^[a-z0-9_-]+\.\d{1,10}$/i.test(identity) &&
        verifiedOfficialProfileSource(result.sourceUrl, identity)
      : result.sourceUrl === undefined ||
        verifiedOfficialProfileSource(result.sourceUrl, identity)) &&
    ["source", "memory", "database"].includes(result.cache ?? "") &&
    typeof result.verifiedAt === "string" &&
    Number.isFinite(Date.parse(result.verifiedAt)) &&
    Array.isArray(result.results) &&
    result.results.length <= 15 &&
    result.results.every(isDirectoryCandidate)
  );
}
function queryKey(term: string, fallbackName?: string, subject?: string) {
  return JSON.stringify([
    term.trim().toLocaleLowerCase(),
    fallbackName?.trim().toLocaleLowerCase() ?? "",
    subject?.toUpperCase() ?? "",
  ]);
}
function readLocal(
  identity: string,
  subject?: string,
): AvailableDirectoryResult | null {
  if (debugServiceControlled("people")) return null;
  try {
    const parsed: unknown = JSON.parse(
      browserStorage().getItem(STORAGE_KEY) ?? "{}",
    );
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return null;
    const record = (parsed as Record<string, StoredDirectoryResult>)[identity];
    if (
      !record ||
      !isAvailableResult(record.result, identity) ||
      !resultIsFresh(record.result, subject) ||
      Date.parse(record.verifiedAt) > Date.now() + 60000 ||
      record.verifiedAt !== record.result.verifiedAt ||
      record.result.stale
    )
      return null;
    return { ...record.result, cache: "memory" };
  } catch {
    return null;
  }
}
function writeLocal(
  identity: string,
  result: AvailableDirectoryResult,
  subject?: string,
) {
  if (result.stale || !result.results.length) return;
  const stored = { ...result, lookupSubject: subject?.toUpperCase() };
  publish(identity, stored);
  try {
    let parsed: Record<string, StoredDirectoryResult> = {};
    try {
      const current: unknown = JSON.parse(
        browserStorage().getItem(STORAGE_KEY) ?? "{}",
      );
      if (current && typeof current === "object" && !Array.isArray(current))
        parsed = current as Record<string, StoredDirectoryResult>;
    } catch {
      parsed = {};
    }
    parsed[identity] = { verifiedAt: stored.verifiedAt!, result: stored };
    for (const [key, value] of Object.entries(parsed))
      if (
        !value ||
        !isAvailableResult(value.result, key) ||
        !resultIsFresh(value.result)
      )
        delete parsed[key];
    for (const key of Object.keys(parsed).slice(0, -MAX_LOCAL_RECORDS))
      delete parsed[key];
    browserStorage().setItem(STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Private browsing and storage quotas should not prevent verification.
  }
}
function lookup(
  term: string,
  fallbackName: string | undefined,
  subject?: string,
): Promise<DirectoryLookupResult> {
  const key = queryKey(term, fallbackName, subject);
  const existing = inFlight.get(key);
  if (existing) return existing;
  const request = new Promise<DirectoryLookupResult>((resolve) => {
    requestQueue.push(() => {
      void debugFetch("people", "/api/people/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          term,
          ...(fallbackName ? { fallbackName } : {}),
          ...(subject ? { subject } : {}),
        }),
        signal: AbortSignal.timeout(30000),
      })
        .then(async (response): Promise<DirectoryLookupResult> => {
          if (!response.ok)
            return { status: "unavailable", source: null, results: [] };
          const body: unknown = await response.json();
          if (!isAvailableResult(body, term))
            return { status: "unavailable", source: null, results: [] };
          return body;
        })
        .catch((): DirectoryLookupResult => ({
          status: "unavailable",
          source: null,
          results: [],
        }))
        .then(resolve)
        .finally(() => {
          inFlight.delete(key);
          activeRequests--;
          runNextRequest();
        });
    });
    runNextRequest();
  });
  inFlight.set(key, request);
  return request;
}
function verifiedIdentity(props: DirectoryInstructor) {
  return (
    props.email
      ?.trim()
      .match(/^([a-z0-9_-]+\.\d{1,10})@osu\.edu$/i)?.[1]
      .toLocaleLowerCase() ?? null
  );
}
function detailRows(
  person: DirectoryCandidate,
  roles: DirectoryRole[],
  locale: Locale,
) {
  const rows: Array<{
    key: string;
    icon: "student" | "appointment" | "department" | "confirmed";
    label: string;
  }> = roles
    .filter((role) => role === "student" || !person.appointments.length)
    .map((role) => ({
      key: `role-${role}`,
      icon:
        role === "student" || role === "student-assistant"
          ? "student"
          : "appointment",
      label: roleLabel(role, person, locale),
    }));
  for (const [index, appointment] of distinctDirectoryAppointments(
    person.appointments,
  ).entries()) {
    rows.push({
      key: `appointment-${index}`,
      icon: "appointment",
      label: appointment.title,
    });
    if (appointment.organization)
      rows.push({
        key: `department-${index}`,
        icon: "department",
        label: appointment.organization,
      });
  }
  if (!rows.length)
    rows.push({
      key: "confirmed",
      icon: "confirmed",
      label:
        locale === "zh" ? "目录未列出任职信息" : "No appointment is listed",
    });
  return rows;
}
/** Share the same verified identities and bounded queue with syllabus filters. */
export async function readInstructorDirectory(props: DirectoryInstructor) {
  const identity = verifiedIdentity(props);
  const cached = identity
    ? (cachedResults.get(identity) ?? readLocal(identity, props.subject))
    : null;
  if (
    !debugServiceControlled("people") &&
    !cacheBypassed() &&
    cached &&
    resultIsFresh(cached, props.subject)
  )
    return selectDirectoryCandidate(cached.results, props);
  const next = await lookup(
    identity ?? instructorDirectoryQuery(props),
    identity && props.name.trim().split(/\s+/).length >= 2
      ? props.name.trim().replace(/\s+/g, " ")
      : undefined,
    props.subject,
  );
  if (next.status !== "available") return null;
  const person = selectDirectoryCandidate(next.results, props);
  if (identity && person && !next.stale)
    writeLocal(identity, next, props.subject);
  return person;
}
export function InstructorDirectoryIdentity({
  size = 30,
  showUnknownLabel = false,
  showUsername = false,
  className,
  contentClassName,
  triggerClassName,
  ...props
}: Props & {
  size?: number;
  showUnknownLabel?: boolean;
  showUsername?: boolean;
  className?: string;
  contentClassName?: string;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<DirectoryLookupResult | null>(null);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(
    null,
  );
  const triggerRef = useRef<HTMLButtonElement>(null);
  const identity = verifiedIdentity(props);
  const { name, email, subject } = props;
  const cachedResult = useCachedResult(identity, subject);
  const cached = debugServiceControlled("people") ? null : cachedResult;
  const effectiveResult = result ?? cached;
  const term = identity ?? instructorDirectoryQuery(props);
  const fallbackName =
    identity && props.name.trim().split(/\s+/).length >= 2
      ? props.name.trim().replace(/\s+/g, " ")
      : undefined;
  const person =
    effectiveResult?.status === "available"
      ? selectDirectoryCandidate(effectiveResult.results, props)
      : null;
  async function verify() {
    if (
      (effectiveResult?.status === "available" &&
        resultIsFresh(effectiveResult, subject) &&
        selectDirectoryCandidate(effectiveResult.results, props)) ||
      loading
    )
      return;
    const stored = identity ? readLocal(identity, subject) : null;
    if (stored) {
      setResult(stored);
      return;
    }
    setLoading(true);
    try {
      const next = await lookup(term, fallbackName, props.subject);
      const displayed =
        next.status === "available"
          ? { ...next, lookupSubject: subject?.toUpperCase() }
          : next;
      setResult(displayed);
      setLoading(false);
      if (
        identity &&
        next.status === "available" &&
        !next.stale &&
        selectDirectoryCandidate(next.results, props)
      )
        writeLocal(identity, next, subject);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    const element = triggerRef.current;
    if (!element || !term || (cached && resultIsFresh(cached, subject))) return;
    let alive = true;
    const key = queryKey(term, fallbackName, subject);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const request = () => {
      if (!alive || Date.now() - (attempts.get(key) ?? 0) < 30000) return;
      attempts.set(key, Date.now());
      while (attempts.size > MAX_LOCAL_RECORDS)
        attempts.delete(attempts.keys().next().value!);
      setLoading(true);
      void lookup(term, fallbackName, subject)
        .then((next) => {
          if (!alive) return;
          const displayed =
            next.status === "available"
              ? { ...next, lookupSubject: subject?.toUpperCase() }
              : next;
          setResult(displayed);
          setLoading(false);
          if (
            identity &&
            next.status === "available" &&
            !next.stale &&
            selectDirectoryCandidate(next.results, { name, email })
          )
            writeLocal(identity, next, subject);
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    };
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          if (!timer) timer = setTimeout(request, 250);
        } else if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      },
      { rootMargin: "0px", threshold: 0.1 },
    );
    observer.observe(element);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      observer.disconnect();
    };
  }, [term, fallbackName, subject, identity, cached, name, email]);
  const roles = person ? visibleDirectoryRoles(person.roles) : [];
  const compactRoles = person ? compactDirectoryRoles(person) : [];
  const roleCaption = compactRoles
    .map((role) => role.label[props.locale])
    .join(" · ");
  const visibleRoles = compactRoles.slice(0, 1);
  const additionalRoles = compactRoles.length - visibleRoles.length;
  const checked = Boolean(person && effectiveResult?.status === "available");
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setPortalContainer(
            triggerRef.current?.closest<HTMLElement>('[role="dialog"]') ?? null,
          );
          void verify();
        }
      }}
    >
      <div
        className={cn(
          "flex w-full min-w-0 items-center gap-[7px] rounded-[7px] bg-transparent p-0 text-left [color:inherit] [border:0]",
          className,
        )}
        data-directory-identity
      >
        <InstructorAvatar name={props.name} email={props.email} size={size} />
        <span
          className={cn(
            "grid min-w-0 [flex:1_1_auto] gap-[3px] text-meta leading-[1.35] [&_>_span:first-child]:wrap-anywhere",
            contentClassName,
          )}
        >
          <span>
            {props.name}
            {showUsername && identity && (
              <small className="ml-1 inline-block text-[11px] font-normal text-muted-foreground">({identity})</small>
            )}
          </span>
          <Popover.Trigger asChild>
            <button
              className={cn(
                `min-h-[18px] cursor-pointer gap-0.5 text-[11px]! leading-[1.25]! [transition:background-color_var(--motion-fast,_120ms)_ease,_border-color_var(--motion-fast,_120ms)_ease] [&_svg]:pointer-events-none [&_svg]:[flex:0_0_auto] [&_svg]:opacity-[0.7] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[3px] [&:hover]:[border-color:var(--accent-border)] [&:hover]:bg-accent [&[aria-expanded='true']]:[border-color:var(--accent-border)] [&[aria-expanded='true']]:bg-accent ${checked && roleCaption ? "inline-flex w-[fit-content] max-w-full items-center overflow-hidden rounded-[5px] bg-secondary p-[2px_6px] text-left text-meta leading-[1.35] font-semibold whitespace-nowrap text-secondary-foreground [border:1px_solid_var(--line)] [&[data-role-tone='assistant']]:[border-color:#ead6a7] [&[data-role-tone='assistant']]:[color:#76500b] [&[data-role-tone='assistant']]:[background:#fbf5e5] [&[data-role-tone='emeritus']]:[border-color:#d1d9e5] [&[data-role-tone='emeritus']]:[color:#555f73] [&[data-role-tone='emeritus']]:[background:#f0f4f9] [&[data-role-tone='faculty']]:[border-color:#bde3cc] [&[data-role-tone='faculty']]:[color:#285c42] [&[data-role-tone='faculty']]:[background:#eef9f1] [&[data-role-tone='research']]:[border-color:#d9cbea] [&[data-role-tone='research']]:[color:#5b4482] [&[data-role-tone='research']]:[background:#f5effb]" : "inline-flex w-[fit-content] max-w-full items-center rounded-[5px] p-[1px_4px] text-[11px] leading-[1.25] font-medium whitespace-nowrap text-muted-foreground [background:var(--muted-surface)] [border:1px_solid_var(--line)]"}`,
                triggerClassName,
              )}
              data-directory-role-trigger
              data-analytics-action="directory_identity_check"
              data-role={compactRoles[0]?.category}
              data-role-tone={directoryRoleTone(compactRoles[0]?.category)}
              title={roleCaption || undefined}
              ref={triggerRef}
              type="button"
              aria-label={
                props.locale === "zh"
                  ? `${checked ? "查看" : "查询"}${props.name}的 OSU 目录任职信息`
                  : `${checked ? "View" : "Check"} ${props.name}'s role in the OSU directory`
              }
              aria-expanded={open}
            >
              {checked && roleCaption ? (
                <span className="block min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">
                  {visibleRoles.map((role) => (
                    <span key={role.label.en}>
                      {directoryRoleBadgeLabel(role, props.locale)}
                    </span>
                  ))}
                </span>
              ) : showUnknownLabel ? (
                <span>
                  {props.locale === "zh"
                    ? loading
                      ? "查询 OSU 目录中"
                      : checked
                        ? "OSU 未列任职"
                        : "查询 OSU 任职"
                    : loading
                      ? "Checking OSU directory"
                      : checked
                        ? "No OSU role listed"
                        : "Check OSU role"}
                </span>
              ) : null}
              {additionalRoles > 0 ? (
                <span className="shrink-0 text-[10px] tabular-nums">
                  +{additionalRoles}
                </span>
              ) : null}
              {loading ? (
                <Iconify
                  iconify="lucide:loader-circle"
                  size={11}
                  className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
                  aria-hidden="true"
                />
              ) : (
                <Iconify iconify="lucide:info" size={11} aria-hidden="true" />
              )}
            </button>
          </Popover.Trigger>
        </span>
      </div>
      <Popover.Portal container={portalContainer}>
        <Popover.Content
          className="relative z-[90] max-h-[min(440px,_var(--radix-popover-content-available-height,_440px))] w-[min(310px,_calc(100vw_-_24px))] [animation:ui-components-people-people-directory-lookup-popover-enter_120ms_ease-out] overflow-y-auto [overscroll-behavior:contain] rounded-[8px] bg-white p-[13px_34px_12px_13px] text-foreground [box-shadow:0_12px_34px_color-mix(in_srgb,_var(--ink)_20%,_transparent)] [outline:none] [border:1px_solid_var(--line)] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]"
          data-directory-popover
          side="bottom"
          align="start"
          sideOffset={8}
          collisionPadding={10}
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <Popover.Arrow className="[fill:white] [stroke:var(--line)] [stroke-width:1px]" />
          <div className="flex items-center gap-[7px] pb-[9px] text-meta text-secondary-foreground [border-bottom:1px_solid_var(--line)] [&_svg]:[flex:0_0_auto]">
            {person ? (
              <Iconify
                iconify="lucide:shield-check"
                size={15}
                aria-hidden="true"
              />
            ) : loading ? (
              <Iconify
                iconify="lucide:loader-circle"
                size={15}
                className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
                aria-hidden="true"
              />
            ) : effectiveResult?.status === "unavailable" ? (
              <Iconify
                iconify="lucide:alert-circle"
                size={15}
                aria-hidden="true"
              />
            ) : (
              <Iconify
                iconify="lucide:shield-check"
                size={15}
                aria-hidden="true"
              />
            )}
            <strong>
              {person
                ? props.locale === "zh"
                  ? "OSU 目录任职信息"
                  : "OSU directory roles"
                : loading
                  ? props.locale === "zh"
                    ? "正在读取官方目录"
                    : "Checking OSU directory"
                  : props.locale === "zh"
                    ? "OSU 人员目录"
                    : "OSU directory"}
            </strong>
          </div>
          {!person && !loading && effectiveResult?.status === "available" ? (
            <SceneMascot scene="no-results" size={44} />
          ) : null}
          {person ? (
            <div className="grid gap-2 pt-2.5">
              {detailRows(person, roles, props.locale).map((row) => (
                <div
                  className="flex min-w-0 items-start gap-2 text-meta leading-[1.4] text-secondary-foreground [&_span]:min-w-0 [&_span]:wrap-anywhere [&_svg]:mt-[1px] [&_svg]:[flex:0_0_auto] [&_svg]:text-muted-foreground"
                  key={row.key}
                >
                  {row.icon === "student" ? (
                    <Iconify
                      iconify="lucide:graduation-cap"
                      size={15}
                      aria-hidden="true"
                    />
                  ) : row.icon === "appointment" ? (
                    <Iconify
                      iconify="lucide:briefcase-business"
                      size={14}
                      aria-hidden="true"
                    />
                  ) : row.icon === "department" ? (
                    <Iconify
                      iconify="lucide:building2"
                      size={14}
                      aria-hidden="true"
                    />
                  ) : (
                    <Iconify
                      iconify="lucide:info"
                      size={15}
                      aria-hidden="true"
                    />
                  )}
                  <span>{row.label}</span>
                </div>
              ))}
            </div>
          ) : (
            <p
              className="filter-match-count m-[10px_0_0] text-meta leading-[1.5] text-muted-foreground"
              role={loading ? "status" : undefined}
            >
              {loading
                ? props.locale === "zh"
                  ? "正在查询 OSU 官方人员目录…"
                  : "Checking the official OSU directory…"
                : effectiveResult?.status === "unavailable"
                  ? props.locale === "zh"
                    ? "目录暂不可用。稍后可再次点击核验。"
                    : "The directory is unavailable. Click to retry later."
                  : effectiveResult?.status === "available"
                    ? props.locale === "zh"
                      ? "当前官方目录未列出可核实的任职。"
                      : "The current directory has no verified appointment for this person."
                    : props.locale === "zh"
                      ? "正在准备查询 OSU 人员目录。"
                      : "Preparing to check the OSU directory."}
            </p>
          )}
          {person && effectiveResult?.status === "available" ? (
            <p className="filter-match-count m-[10px_0_0] text-meta leading-[1.4] text-muted-foreground">
              {effectiveResult.stale
                ? props.locale === "zh"
                  ? "暂时使用已核验的缓存资料"
                  : "Using the previously verified record"
                : effectiveResult.cache === "database" ||
                    effectiveResult.cache === "memory"
                  ? props.locale === "zh"
                    ? "OSU 官方资料缓存"
                    : "Verified OSU directory cache"
                  : props.locale === "zh"
                    ? "来自 OSU 官方资料"
                    : "From an official OSU source"}
              {effectiveResult.sourceUrl ? (
                <a
                  href={effectiveResult.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {props.locale === "zh" ? " 查看来源" : " View source"}
                </a>
              ) : null}
              {effectiveResult.verifiedAt
                ? ` · ${new Date(effectiveResult.verifiedAt).toLocaleDateString(props.locale === "zh" ? "zh-CN" : "en-US")}`
                : ""}
            </p>
          ) : null}
          {open && identity && (
            <DirectoryEvidence
              key={identity}
              account={identity}
              locale={props.locale}
            />
          )}
          <Popover.Close asChild>
            <button
              type="button"
              className="absolute top-[7px] right-[7px] grid h-6.5 w-6.5 [place-items:center] rounded-[5px] bg-transparent text-muted-foreground [border:0] [&_svg]:h-[15px] [&_svg]:w-[15px] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[1px] [&:hover]:bg-accent [&:hover]:text-accent-foreground"
              aria-label={props.locale === "zh" ? "关闭" : "Close"}
            >
              <Iconify iconify="lucide:x" aria-hidden="true" />
            </button>
          </Popover.Close>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
export function InstructorDirectoryBadge(props: Props) {
  return (
    <span className="inline-flex w-[fit-content] max-w-full items-center rounded-[5px] p-[1px_4px] text-[11px] leading-[1.25] font-medium whitespace-nowrap text-muted-foreground [background:var(--muted-surface)] [border:1px_solid_var(--line)]">
      {props.locale === "zh" ? "OSU 任职未核实" : "OSU role unverified"}
    </span>
  );
}
export function InstructorDirectoryDetails(_props: Props) {
  void _props;
  return null;
}
