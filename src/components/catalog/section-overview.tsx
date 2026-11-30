import { InstructorAvatar } from "@/components/people/instructor-avatar";
import { Iconify } from "@/components/ui/icons";
import { sectionSeatSummary, type SeatTone } from "@/lib/catalog/summary";
import type { CatalogCourse, CatalogInstructor } from "@/lib/catalog/types";
import { text, type Locale } from "@/lib/i18n";

const labels: Record<SeatTone, [string, string]> = {
  full: ["full", "已满"],
  closed: ["closed", "已关闭"],
  waitlist: ["waitlist", "候补"],
  low: ["low", "余位少"],
  available: ["available", "余位较多"],
  open: ["open", "可选"],
  unknown: ["unknown", "未知"],
};

function SeatMark({ tone, title }: { tone: SeatTone; title?: string }) {
  return (
    <span
      data-seat-tone={tone}
      title={title}
      aria-hidden="true"
      className="block size-3 flex-none rounded-[2px] border border-black/10 data-[seat-tone=available]:bg-emerald-600 data-[seat-tone=closed]:bg-rose-400 data-[seat-tone=full]:bg-rose-600 data-[seat-tone=low]:bg-amber-400 data-[seat-tone=open]:bg-emerald-300 data-[seat-tone=unknown]:bg-[repeating-linear-gradient(135deg,#f3f3f5_0_2px,#bfc0c7_2px_3px)] data-[seat-tone=waitlist]:bg-amber-600"
    />
  );
}

export function SectionOverview({
  course,
  locale,
  paused,
  snapshotAt,
  onOpen,
}: {
  course: CatalogCourse;
  locale: Locale;
  paused: boolean;
  snapshotAt?: string | null;
  onOpen: () => void;
}) {
  const people = new Map<string, CatalogInstructor>();
  for (const section of course.sections) {
    for (const person of section.instructors) {
      const identity =
        person.email?.trim().toLowerCase() || person.name.trim().toLowerCase();
      if (identity) people.set(identity, person);
    }
  }
  const instructors = [...people.values()];
  const visible = instructors.slice(0, 4);
  const totals = new Map<SeatTone, number>();
  const sections = course.sections.map((section) => {
    const { tone, remaining, capacity } = sectionSeatSummary(section);
    totals.set(tone, (totals.get(tone) ?? 0) + 1);
    const label = text(locale, ...labels[tone]);
    const amount =
      remaining === null
        ? ""
        : text(
            locale,
            ` · ${remaining} seats left${capacity === null ? "" : ` of ${capacity}`}`,
            ` · 余 ${remaining}${capacity === null ? " 席" : ` / ${capacity} 席`}`,
          );
    return {
      id: section.id,
      tone,
      title: `${section.section || section.classNumber || section.id} · ${label}${amount}`,
    };
  });
  const failed = course.sections.some(
    (section) => section.availabilityState === "error",
  );
  const checking = course.sections.some(
    (section) =>
      section.availabilityState === "loading" ||
      section.availabilityState === "queued",
  );
  const date = course.availability?.fetchedAt;
  const updated =
    date && Number.isFinite(Date.parse(date)) ? new Date(date) : null;
  const stamp =
    snapshotAt && Number.isFinite(Date.parse(snapshotAt))
      ? new Date(snapshotAt)
      : null;
  const lang = locale === "zh" ? "zh-CN" : "en-US";
  const count = sections.length;
  return (
    <div className="course-preview grid min-w-0 content-start gap-3">
      <div className="preview-instructor-group flex min-w-0 items-center gap-x-2 gap-y-1">
        {!!visible.length && (
          <span
            role="img"
            aria-label={instructors.map((p) => p.name).join(", ")}
            className="isolate inline-flex shrink-0 items-center -space-x-2"
          >
            {visible.map((person, index) => (
              <span
                key={person.email || person.name}
                title={person.name}
                style={{ zIndex: 5 - index }}
                className="preview-avatar inline-flex rounded-full border-2 border-card"
              >
                <InstructorAvatar
                  name={person.name}
                  email={person.email}
                  size={30}
                />
              </span>
            ))}
            {people.size > visible.length && (
              <span className="preview-more inline-flex h-[34px] min-w-[34px] items-center justify-center rounded-full border-2 border-card bg-secondary px-1.5 text-meta font-semibold tabular-nums">
                +{people.size - visible.length}
              </span>
            )}
          </span>
        )}
        <span className="text-control font-semibold">
          {people.size
            ? text(
                locale,
                `${people.size} ${people.size === 1 ? "instructor" : "instructors"}`,
                `${people.size} 位教师`,
              )
            : text(locale, "Instructors not listed", "教师尚未公布")}
        </span>
      </div>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onOpen}
        className="preview-availability group grid w-full min-w-0 gap-2 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      >
        <span className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span className="text-control font-semibold text-foreground">
            {count
              ? text(
                  locale,
                  `${count} ${count === 1 ? "section" : "sections"}`,
                  `${count} 个班次`,
                )
              : text(locale, "Class sections", "开课班次")}
          </span>
          <span className="inline-flex items-center gap-1 text-meta font-medium text-primary group-hover:underline">
            {text(locale, "View sections", "查看班次")}
            <Iconify iconify="lucide:arrow-up-right" size={13} />
          </span>
        </span>
        {count > 0 && (
          <>
            <span
              data-seat-distribution
              data-dense={count > 30}
              className="flex min-w-0 flex-wrap gap-[3px] data-[dense=true]:gap-0.5 data-[dense=true]:[&>span]:size-2.5"
            >
              {sections.map(({ id, tone, title }) => (
                <SeatMark key={id} tone={tone} title={title} />
              ))}
            </span>
            <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-meta text-muted-foreground">
              {(Object.keys(labels) as SeatTone[])
                .filter((tone) => totals.has(tone))
                .map((tone) => (
                  <span key={tone} className="inline-flex items-center gap-1">
                    <span className="inline-flex w-2.5 shrink-0 [&>span]:size-2.5">
                      <SeatMark tone={tone} />
                    </span>
                    {locale === "zh"
                      ? `${text(locale, ...labels[tone])} ${totals.get(tone)}`
                      : `${totals.get(tone)} ${text(locale, ...labels[tone])}`}
                  </span>
                ))}
            </span>
          </>
        )}
      </button>
      {(course.sectionsPartial ||
        stamp ||
        checking ||
        failed ||
        paused ||
        updated) && (
        <p className="-mt-1 text-meta text-muted-foreground">
          {[
            course.sectionsPartial
              ? text(locale, "Partial section list", "部分班次")
              : null,
            stamp
              ? text(
                  locale,
                  `Roster snapshot ${stamp.toLocaleDateString(lang)}`,
                  `班次快照 ${stamp.toLocaleDateString(lang)}`,
                )
              : null,
            updated
              ? text(
                  locale,
                  `Seats checked ${updated.toLocaleDateString(lang)}`,
                  `空位核验于 ${updated.toLocaleDateString(lang)}`,
                )
              : null,
            paused
              ? text(locale, "Checks paused", "空位查询已暂停")
              : checking
                ? text(locale, "Checking seats…", "正在查询空位…")
                : null,
            failed
              ? text(locale, "Some checks failed", "部分空位更新失败")
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
    </div>
  );
}
