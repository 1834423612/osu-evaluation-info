import { ratingPaint } from "@/lib/evaluations/rating-palette";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CampusLabel } from "@/components/ui/campus-label";
import { Iconify } from "@/components/ui/icons";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { text, type Locale } from "@/lib/i18n";
import type { RmpProfile } from "@/lib/rmp/library-types";
import { FacultyMonogram } from "./faculty-art";
import { profileTags } from "./faculty-feedback";
import { QualityStars } from "./faculty-scores";
import { RmpFeedbackTag } from "./feedback-tag";
import { RmpIdentityBadge, percentage, rating } from "./library-shared";

const limit = 3;

export function useFacultyComparison(profiles: RmpProfile[] | undefined) {
  // Keep selections while searching and paging. Never merge names or write to favorites.
  const [chosen, setChosen] = useState<RmpProfile[]>([]);
  const selected = chosen.map(
    (item) => profiles?.find((p) => p.id === item.id) ?? item,
  );
  function remove(id: string) {
    setChosen((items) => items.filter((item) => item.id !== id));
  }
  function toggle(profile: RmpProfile) {
    setChosen((items) =>
      items.some((p) => p.id === profile.id)
        ? items.filter((p) => p.id !== profile.id)
        : items.length < limit
          ? [...items, profile]
          : items,
    );
  }
  return { selected, remove, toggle, clear: () => setChosen([]) };
}

type Comparison = ReturnType<typeof useFacultyComparison>;

export function CompareButton({
  profile,
  comparison,
  locale,
}: {
  profile: RmpProfile;
  comparison: Comparison;
  locale: Locale;
}) {
  const selected = comparison.selected.some((item) => item.id === profile.id);
  const full = !selected && comparison.selected.length >= limit;
  const label = text(
    locale,
    `Compare ${profile.name}, RMP #${profile.id}`,
    `对比 ${profile.name}，RMP #${profile.id}`,
  );
  return (
    <Button
      variant="ghost"
      size="sm"
      type="button"
      className="gap-1 px-2 text-meta text-[#145e55] hover:bg-[#def3e9] hover:text-[#114b49] aria-pressed:bg-[#114b49] aria-pressed:text-white [&_svg]:text-current"
      aria-label={label}
      title={
        full
          ? text(
              locale,
              "Remove a profile to compare another",
              "请先移除一份档案",
            )
          : label
      }
      aria-pressed={selected}
      disabled={full}
      data-compare-profile={profile.id}
      onClick={() => comparison.toggle(profile)}
    >
      <Iconify
        iconify={selected ? "lucide:check" : "lucide:git-compare-arrows"}
        size={15}
      />
      {text(
        locale,
        selected ? "Added" : "Compare",
        selected ? "已加入" : "对比",
      )}
    </Button>
  );
}

export function CompareTray({
  comparison,
  locale,
}: {
  comparison: Comparison;
  locale: Locale;
}) {
  const [open, setOpen] = useState(false);
  const { selected, remove, clear } = comparison;
  if (!selected.length) return null;
  const title = text(locale, "Compare RMP profiles", "对比 RMP 档案");
  return (
    <>
      <section
        className="sticky top-[calc(var(--app-header-height)+0.5rem)] z-20 mx-auto my-3 flex w-fit max-w-full items-center gap-1 rounded-xl bg-[#282233] p-2 text-white shadow-popover sm:gap-3 sm:pl-4"
        aria-label={title}
        data-compare-tray
      >
        <span role="status" className="text-meta text-[#ffe2a8] max-sm:sr-only">
          {selected.length === 1
            ? text(locale, "Choose one more", "再选一位教师")
            : text(
                locale,
                `${selected.length} of ${limit} selected`,
                `已选 ${selected.length} / ${limit}`,
              )}
        </span>
        <div className="flex min-w-0 items-center gap-1 sm:gap-2">
          {selected.map((profile) => {
            const removeLabel = text(
              locale,
              `Remove ${profile.name}, RMP #${profile.id}`,
              `移除 ${profile.name}，RMP #${profile.id}`,
            );
            return (
              <button
                key={profile.id}
                className="relative flex min-h-9 min-w-0 items-center gap-1 rounded-full border border-white/25 text-meta hover:border-[#ffe2a8] focus-visible:outline-white lg:pr-2"
                aria-label={removeLabel}
                title={removeLabel}
                onClick={() => remove(profile.id)}
              >
                <span className="flex size-8 shrink-0 items-center justify-center [&>span]:size-8 [&>span]:text-meta">
                  <FacultyMonogram id={profile.id} name={profile.name} />
                </span>
                <span className="max-w-34 truncate max-lg:hidden">
                  {profile.name}
                </span>
                <Iconify
                  iconify="lucide:x"
                  size={14}
                  className="shrink-0 max-lg:absolute max-lg:-top-0.5 max-lg:-right-1 max-lg:rounded-full max-lg:bg-[#282233]"
                />
              </button>
            );
          })}
        </div>
        <Button
          data-open-compare
          type="button"
          size="sm"
          disabled={selected.length < 2}
          className="bg-[#ffda91] text-[#282233] hover:bg-[#ffecc1] focus-visible:outline-white"
          onClick={() => setOpen(true)}
        >
          {text(locale, "Compare", "对比")}
          <span className="sm:hidden">
            {selected.length}/{limit}
          </span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          title={text(locale, "Clear comparison", "清空对比")}
          aria-label={text(locale, "Clear comparison", "清空对比")}
          onClick={clear}
          className="focus-visible:outline-white"
        >
          <Iconify iconify="lucide:x" />
        </Button>
      </section>
      <WorkspaceDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        detectFormChanges={false}
        description={text(
          locale,
          "Ratings cover all courses. Open a name to read reviews in a new tab.",
          "评分涵盖档案下所有课程。点击姓名，在新标签页阅读评价。",
        )}
        className="w-[min(56rem,calc(100vw-2rem))]"
        closeLabel={text(locale, "Close", "关闭")}
      >
        {selected.length === 3 && (
          <p className="mb-2 hidden text-meta text-muted-foreground max-[465px]:block">
            {text(
              locale,
              "Swipe across to see all three profiles.",
              "左右滑动可查看三位教师。",
            )}
          </p>
        )}
        <ComparisonTable profiles={selected} locale={locale} />
      </WorkspaceDialog>
    </>
  );
}

function ComparisonTable({
  profiles,
  locale,
}: {
  profiles: RmpProfile[];
  locale: Locale;
}) {
  const rows: [string, (profile: RmpProfile) => React.ReactNode][] = [
    [
      text(locale, "Campus", "校区"),
      (p) => <CampusLabel value={p.campuses} locale={locale} />,
    ],
    [
      text(locale, "OSU account link", "OSU 账号关联"),
      (p) => <RmpIdentityBadge profile={p} locale={locale} />,
    ],
    [
      text(locale, "RMP quality", "RMP 评分"),
      (p) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Score kind="RMP" value={p.quality} />
          {rating(p.quality) !== "—" && <QualityStars value={p.quality!} />}
        </div>
      ),
    ],
    [
      text(locale, "Difficulty", "难度"),
      (p) => <Score kind="difficulty" value={p.difficulty} />,
    ],
    [
      text(locale, "Would take again", "愿意再选"),
      (p) => (
        <strong
          style={ratingPaint("again", percentage(p.wouldTakeAgain) !== "—")}
          className="text-course-title text-[var(--rating-ink)]"
        >
          {percentage(p.wouldTakeAgain)}
        </strong>
      ),
    ],
    [
      text(locale, "RMP reviews", "原站评价"),
      (p) => p.sourceReviewCount.toLocaleString(),
    ],
    [
      text(locale, "Saved reviews", "已保存评价"),
      (p) => (
        <>
          {p.storedReviewCount.toLocaleString()}
          {p.archivedReviewCount > 0 && (
            <span className="block text-meta text-warning">
              {text(
                locale,
                `${p.archivedReviewCount} archived`,
                `其中 ${p.archivedReviewCount} 条已归档`,
              )}
            </span>
          )}
        </>
      ),
    ],
    [
      text(locale, "Top RMP tags", "常见原站标签"),
      (p) => {
        const tags = profileTags(p.tags);
        return tags.length ? (
          <ul className="grid gap-1">
            {tags.slice(0, 3).map(({ tag, count }) => (
              <li key={tag}>
                <RmpFeedbackTag tag={tag} count={count} />
              </li>
            ))}
          </ul>
        ) : (
          "—"
        );
      },
    ],
  ];
  return (
    <div
      className="max-w-full overflow-x-auto overscroll-x-contain"
      data-vaul-no-drag
    >
      <table
        data-faculty-comparison
        className="w-full table-fixed text-left text-control wrap-anywhere tabular-nums [&_td]:px-2 [&_td]:py-2.5 [&_th]:px-2 [&_th]:py-2.5"
        style={{ minWidth: profiles.length * 140 }}
      >
        <caption className="sr-only">
          {text(locale, "RMP profile comparison", "RMP 档案对比")}
        </caption>
        <thead>
          <tr className="bg-[#e4f4ee] align-top">
            <th
              scope="col"
              className="w-1/5 text-meta font-medium max-sm:hidden"
            >
              {text(locale, "Instructor", "教师")}
            </th>
            {profiles.map((p) => (
              <th scope="col" key={p.id} className="text-card-title">
                <FacultyMonogram name={p.name} id={p.id} />
                <Link
                  className="mt-2 block font-semibold text-[#145e55] hover:underline"
                  href={`/rmp/${p.id}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {p.name}{" "}
                  <Iconify
                    iconify="lucide:arrow-up-right"
                    size={14}
                    className="inline"
                  />
                </Link>
                <span className="block text-meta font-normal text-muted-foreground">
                  {p.department}
                </span>
                <span className="block text-meta font-normal text-muted-foreground">
                  RMP #{p.id}
                </span>
                {!p.active && (
                  <span className="text-meta text-warning">
                    {text(locale, "Archived", "已归档")}
                  </span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, cell]) => (
            <tr
              key={label}
              className="border-b border-border align-top last:border-b-0"
            >
              <th
                scope="row"
                className="text-meta font-medium text-muted-foreground max-sm:hidden"
              >
                {label}
              </th>
              {profiles.map((p) => (
                <td key={p.id}>
                  <span className="mb-1 block text-meta text-muted-foreground sm:hidden">
                    {label}
                  </span>
                  {cell(p)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Score({
  value,
  kind,
}: {
  value: number | null;
  kind: "RMP" | "difficulty";
}) {
  const label = rating(value);
  return (
    <span>
      <strong
        style={ratingPaint(kind, label !== "—")}
        className="text-course-title text-[var(--rating-ink)]"
      >
        {label}
      </strong>
      {label !== "—" && (
        <span className="text-meta text-muted-foreground"> /5</span>
      )}
    </span>
  );
}
