import { requestConfirmation } from "@/components/ui/confirmation";
import { StudyEditor } from "./study-editor";
import { studySchema } from "@/lib/lists/model";
import { DraftReview } from "./draft-review";
import { PublicationNotice } from "@/components/user-data/publication-notice";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PageHeader } from "@/components/ui/page-header";
import { StateNotice } from "@/components/ui/workspace-panel";
import { useDraftGuard, confirmDiscard } from "@/components/forms/draft-guard";
import { text, type Locale } from "@/lib/i18n";
import { reorder, semesterCode, moveCourse } from "@/lib/lists/editor";
import type { ListDetail, ListGroup, ListItem } from "@/lib/lists/model";
import { browserUuid } from "@/lib/uuid";
import { CoverPicker, DescriptionField, initialCover } from "./appearance";
import { SuggestionField, TopicField } from "./suggestions";
import { normalized } from "@/lib/lists/suggestions";
import { CoursePicker } from "./picker";
import { failure, postList, type ListFields } from "./client";
import { Cover, Problem } from "./shared";
import { CourseHeading, GroupNumber } from "./course-heading";

function initial(
  row: ListDetail | undefined,
  locale: Locale,
  nickname: string,
): ListFields {
  if (row)
    return {
      content: row.content,
      author: row.author ?? "",
      visibility: row.visibility,
    };
  return {
    author: nickname,
    visibility: "private",
    content: {
      title: "",
      description: "",
      major: "",
      career: "",
      term: "",
      year: "",
      session: "",
      cover: initialCover,
      groups: [
        {
          title: text(locale, "Courses", "课程"),
          id: browserUuid(),
          items: [],
        },
      ],
    },
  };
}

function Order({
  index,
  count,
  locale,
  name,
  move,
  remove,
}: {
  index: number;
  count: number;
  locale: Locale;
  name: string;
  move: (direction: -1 | 1) => void;
  remove: () => void;
}) {
  return (
    <span className="flex shrink-0 items-center text-muted-foreground [&_button]:size-11 [&_svg]:size-[18px]!">
      {count > 1 &&
        ([-1, 1] as const).map((direction) => {
          const label =
            direction < 0
              ? text(locale, "Move up", "上移")
              : text(locale, "Move down", "下移");
          return (
            <Button
              key={direction}
              type="button"
              variant="ghost"
              size="icon-lg"
              disabled={index + direction < 0 || index + direction >= count}
              onClick={() => move(direction)}
              title={label}
              aria-label={label + " " + name}
            >
              <Iconify
                iconify={
                  direction < 0 ? "lucide:chevron-up" : "lucide:chevron-down"
                }
              />
            </Button>
          );
        })}
      <Button
        type="button"
        variant="ghost"
        size="icon-lg"
        className="hover:text-primary"
        aria-label={text(locale, "Remove ", "移除 ") + name}
        title={text(locale, "Remove", "移除")}
        onClick={remove}
      >
        <Iconify iconify="lucide:trash2" />
      </Button>
    </span>
  );
}

function Rating({
  value,
  locale,
  name,
  change,
}: {
  value: number | null;
  locale: Locale;
  name: string;
  change: (score: number | null) => void;
}) {
  const [over, setOver] = useState(0);
  return (
    <div className="flex min-w-0 items-center justify-between gap-2 max-sm:w-full">
      <ToggleGroup
        type="single"
        aria-label={name + " " + text(locale, "Your rating", "你的评分")}
        value={value?.toString() || ""}
        onValueChange={(next) => {
          setOver(0);
          change(next ? Number(next) : null);
        }}
        spacing={1}
        onPointerLeave={() => setOver(0)}
        className="min-w-0 flex-nowrap gap-0"
      >
        {[1, 2, 3, 4, 5].map((score) => {
          const fill = score <= (over || value || 0);
          const label = score + " / 5";
          return (
            <ToggleGroupItem
              key={score}
              value={String(score)}
              aria-label={label}
              title={
                value === score
                  ? text(locale, "Clear rating", "清除评分")
                  : label
              }
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") setOver(score);
              }}
              className="min-h-10 w-10 min-w-0 px-0 hover:bg-transparent data-[state=on]:bg-transparent max-[360px]:w-9 max-sm:min-h-11"
            >
              <Iconify
                iconify="lucide:star"
                className={
                  fill
                    ? "size-[21px] text-[#9c5b06] [&_path]:fill-[#f5bb4c]"
                    : "size-[21px] text-zinc-500"
                }
              />
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
      <span
        className="min-w-[4rem] text-right text-control whitespace-nowrap text-muted-foreground tabular-nums"
        aria-live="polite"
      >
        {value ? value + " / 5" : text(locale, "Unrated", "未评分")}
      </span>
    </div>
  );
}

function GroupEditor({
  groups,
  transfer,
  group,
  locale,
  index,
  count,
  move,
  remove,
  change,
  open,
  full,
}: {
  group: ListGroup;
  groups: ListGroup[];
  transfer: (id: string, to: string) => void;
  locale: Locale;
  index: number;
  count: number;
  move: (direction: -1 | 1) => void;
  remove: () => void;
  change: (value: ListGroup) => void;
  open: () => void;
  full: boolean;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const patch = (id: string, value: Partial<ListItem>) =>
    change({
      ...group,
      items: group.items.map((row) =>
        row.id === id ? { ...row, ...value } : row,
      ),
    });
  return (
    <section
      className="@container/entries mt-6 min-w-0 scroll-mt-44"
      aria-label={group.title || t("Untitled group", "未命名分区")}
    >
      <div className="flex min-h-14 min-w-0 items-center gap-1 rounded-xl bg-[#f1edf3] pl-2 @lg/entries:gap-2 @lg/entries:pr-1 @lg/entries:pl-4">
        <GroupNumber index={index} />
        <textarea
          rows={1}
          id={"list-group-" + group.id}
          onFocus={(e) => {
            if (group.title === t("Courses", "课程") && !group.items.length)
              e.currentTarget.select();
          }}
          aria-label={t("Group ", "分区 ") + (index + 1)}
          placeholder={t("Group name", "分区名称")}
          className="my-1.5 [field-sizing:content] max-h-44 min-h-11 min-w-0 flex-1 resize-none scroll-mt-44 rounded-t-md border-b border-dashed border-[#a497af] bg-transparent px-1 py-2 text-card-title font-semibold text-[#3d3047] placeholder:font-normal hover:border-[#77686e] focus:border-solid focus:border-primary focus:bg-white focus:outline-none @lg/entries:text-course-title"
          required
          maxLength={100}
          value={group.title}
          onChange={(e) =>
            change({ ...group, title: e.target.value.replace(/[\r\n]+/g, " ") })
          }
        />
        <label
          htmlFor={"list-group-" + group.id}
          className="hidden size-11 shrink-0 cursor-pointer place-content-center text-muted-foreground hover:text-primary @sm/entries:grid"
        >
          <span className="sr-only">{t("Rename group", "修改分区名称")}</span>
          <Iconify iconify="lucide:pencil" size={15} />
        </label>
        <Order
          locale={locale}
          index={index}
          count={count}
          name={group.title}
          move={move}
          remove={async () => {
            if (
              !group.items.length ||
              (await requestConfirmation(
                t(
                  "Remove this group and its courses?",
                  "移除此分区及其中的课程？",
                ),
              ))
            )
              remove();
          }}
        />
      </div>
      <ol className="divide-y divide-[#e5dfd8] @lg/entries:px-1">
        {group.items.map((item, i) => {
          const code = item.subject + " " + item.catalogNumber;
          return (
            <li
              key={item.id}
              className="grid min-w-0 items-start gap-x-3 gap-y-2 py-5 @xl/entries:grid-cols-[minmax(0,1fr)_auto]"
            >
              <CourseHeading item={item} index={i} locale={locale} />
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 @xl/entries:justify-end">
                {groups.length > 1 && (
                  <ChoiceSelect
                    className="min-h-11! max-w-full border-transparent bg-transparent px-1! text-meta text-primary hover:bg-accent"
                    value=""
                    onValueChange={(target) => transfer(item.id, target)}
                    aria-label={t(
                      "Move " + code + " to group",
                      "移动 " + code + " 至分区",
                    )}
                  >
                    <option disabled value="">
                      {t("Move to…", "移至分区…")}
                    </option>
                    {groups.map(
                      (g, n) =>
                        g.id !== group.id && (
                          <option key={g.id} value={g.id}>
                            {n +
                              1 +
                              " · " +
                              (g.title || t("Untitled", "未命名"))}
                          </option>
                        ),
                    )}
                  </ChoiceSelect>
                )}
                <Order
                  locale={locale}
                  index={i}
                  count={group.items.length}
                  name={code}
                  move={(dir) =>
                    change({ ...group, items: reorder(group.items, i, dir) })
                  }
                  remove={async () => {
                    if (
                      !item.note ||
                      (await requestConfirmation(
                        t(
                          "Remove this course and note?",
                          "移除这门课及其批注？",
                        ),
                      ))
                    )
                      change({
                        ...group,
                        items: group.items.filter((row) => row.id !== item.id),
                      });
                  }}
                />
              </div>
              <div className="col-span-full flex min-w-0 flex-wrap items-start gap-x-4 gap-y-1 @xl/entries:mt-1 @xl/entries:ml-21">
                <label className="flex min-w-0 flex-1 basis-52 cursor-text items-start gap-2 rounded-xl border border-[#e5d4b4] bg-[#fffaef] px-3 focus-within:border-primary focus-within:bg-white focus-within:ring-1 focus-within:ring-primary hover:border-[#ad733d]">
                  <Iconify
                    className="mt-3 shrink-0 text-muted-foreground"
                    iconify="lucide:pencil"
                    size={15}
                  />
                  <textarea
                    className="[field-sizing:content] max-h-48 min-h-11 w-full min-w-0 resize-y scroll-mt-44 bg-transparent py-2.5 text-control placeholder:text-muted-foreground focus-visible:outline-none max-sm:text-body"
                    rows={1}
                    maxLength={1000}
                    id={"list-note-" + item.id}
                    value={item.note}
                    placeholder={t(
                      "Recommendation or caution",
                      "推荐理由或避雷提醒",
                    )}
                    aria-label={code + " " + t("Note", "批注")}
                    onChange={(e) => patch(item.id, { note: e.target.value })}
                  />
                </label>
                <Rating
                  locale={locale}
                  name={code}
                  value={item.score}
                  change={(score) => patch(item.id, { score })}
                />
              </div>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-x-3 border-b border-dashed border-zinc-300 py-2">
        <Button
          type="button"
          variant="ghost"
          disabled={full}
          onClick={open}
          className="group/add min-h-11 pl-0! text-primary max-sm:text-[0.9375rem]"
        >
          <span className="grid size-7 place-items-center rounded-full bg-[#fbe2e3] text-primary transition-colors group-hover/add:bg-primary group-hover/add:text-white">
            <Iconify iconify="lucide:plus" strokeWidth={2.25} />
          </span>
          {t("Add courses", "添加课程")}
        </Button>
        {count === 1 && !group.items.length && (
          <span className="text-control text-muted-foreground">
            {t(
              "Search the catalog or choose from saved items",
              "搜索课程目录，或从收藏中选择",
            )}
          </span>
        )}
      </div>
    </section>
  );
}

export function ListEditor({
  nickname = "",
  row,
  locale,
  cancel,
  saved,
}: {
  row?: ListDetail;
  nickname?: string;
  locale: Locale;
  cancel: () => void;
  saved: (id: string) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [baseline] = useState(() => initial(row, locale, nickname));
  const [form, setForm] = useState(baseline);
  const lastTerm = useRef({
    term: row?.term ?? "",
    session: row?.session ?? "",
  });
  const [semester, setSemester] = useState(!!row?.term);
  const [forkMode, setForkMode] = useState(row?.forkMode);
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState("");
  const [showAudience, setShowAudience] = useState(false);
  const [naming, setNaming] = useState(false);
  const [signing, setSigning] = useState(false);
  const byline = useRef<HTMLInputElement>(null);
  const [cover, setCover] = useState(false);
  const [picker, setPicker] = useState("");
  const [error, setError] = useState("");
  const errorNotice = useRef<HTMLDivElement>(null);
  function report(code: string) {
    setError(code);
    requestAnimationFrame(() => errorNotice.current?.focus());
  }
  const [busy, setBusy] = useState(false);
  const dirty =
    forkMode !== row?.forkMode ||
    !!message.trim() ||
    !!draft.trim() ||
    JSON.stringify(form) !== JSON.stringify(baseline);
  useDraftGuard(dirty);
  const { author, visibility, content } = form;
  const { groups } = content;
  const focus =
    content.major.trim() || content.tags?.[0] || content.year.trim();
  const titleHint =
    focus && focus.length <= 16
      ? t("e.g. " + focus + " essentials", "例：" + focus + "选课指南")
      : t("e.g. My first fall", "例：大一秋季选课");
  const active = groups.find((g) => g.id === picker);
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  const update = (partial: Partial<typeof content>) =>
    setForm({ ...form, content: { ...content, ...partial } });
  function updateStudy(patch: Partial<typeof content>) {
    setForm((current) => {
      const { groups: currentGroups } = current.content;
      const emptyStarter =
        !row &&
        !current.content.study &&
        patch.study &&
        currentGroups.length === 1 &&
        currentGroups[0].items.length === 0 &&
        currentGroups[0].title === t("Courses", "课程");
      return {
        ...current,
        content: {
          ...current.content,
          ...patch,
          ...(emptyStarter && { groups: [] }),
        },
      };
    });
  }
  const changeGroup = (value: ListGroup) =>
    update({ groups: groups.map((g) => (g.id === value.id ? value : g)) });
  const publishing = visibility === "public";
  const tags = content.tags ?? [];
  const extra = draft.trim();
  const submission =
    extra &&
    tags.length < 8 &&
    !tags.some((tag) => normalized(tag) === normalized(extra))
      ? { ...form, content: { ...content, tags: [...tags, extra] } }
      : form;
  async function save(asCopy = false) {
    if (busy) return;
    if (content.study && !studySchema.safeParse(content.study).success) {
      document.getElementById("study-invalid")?.focus();
      return;
    }
    if (semester && !content.term.trim()) {
      report("term_required");
      return;
    }
    if (!content.title.trim() || groups.some((g) => !g.title.trim())) {
      report("invalid");
      return;
    }
    if (
      !asCopy &&
      row?.visibility === "public" &&
      !publishing &&
      !(await requestConfirmation(
        t(
          "Make this list private? Readers will lose their saved links.",
          "设为私有？其他读者将无法再通过收藏查看。",
        ),
      ))
    )
      return;
    setBusy(true);
    setError("");
    try {
      const result = await postList(
        row && !asCopy
          ? {
              ...submission,
              message,
              forkMode,
              action: "edit",
              id: row.id,
              version: row.version,
            }
          : {
              ...submission,
              action: "create",
              visibility: asCopy ? "private" : visibility,
            },
      );
      saved(result.id);
    } catch (e) {
      report(failure(e));
      setBusy(false);
    }
  }
  const audienceFields = [
    [
      "major",
      t("Major", "专业"),
      t("Any major", "不限专业"),
      "lucide:briefcase-business",
    ],
    [
      "career",
      t("Level", "学历层次"),
      t("All levels", "不限层次"),
      "lucide:graduation-cap",
    ],
    ["year", t("Year", "年级"), t("Any year", "不限年级"), "lucide:layers"],
    [
      "term",
      t("Semester", "学期"),
      t("Any term", "不限学期"),
      "lucide:calendar-days",
    ],
    [
      "session",
      t("Session", "学期时段"),
      t("All sessions", "不限时段"),
      "lucide:clock3",
    ],
  ] as const;
  return (
    <>
      <form
        className="mx-auto max-w-6xl text-[#22212a] [&_:is(input,textarea,button)]:scroll-mt-[calc(var(--app-header-height)+5rem)] [&_:is(input,textarea,button)]:scroll-mb-20"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <fieldset className="min-w-0" disabled={busy}>
          <PageHeader
            className="sticky top-[var(--app-header-height)] z-20 mb-0! gap-x-1 border-b border-[#22212a]/15 bg-[#fffdf8] py-2 sm:px-6 sm:py-3 lg:px-9 [&_button]:min-h-11 max-[360px]:[&_button]:px-2! max-sm:[&_button]:text-[0.9375rem] max-[360px]:[&_button_svg]:hidden [&_h1]:text-section-title sm:[&_h1]:text-page-title [@media(max-height:420px)]:static"
            title={row ? t("Edit list", "编辑课单") : t("New list", "新建课单")}
            actions={
              <>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={async () => {
                    if (!dirty || (await confirmDiscard())) cancel();
                  }}
                >
                  {t("Cancel", "取消")}
                </Button>
                <Button
                  className="min-h-10 transition-transform motion-safe:active:scale-[.96] sm:px-5"
                  type="submit"
                  disabled={!!row && !dirty}
                >
                  <Iconify
                    iconify={publishing ? "lucide:globe2" : "lucide:check"}
                  />
                  {busy
                    ? t("Saving…", "正在保存…")
                    : publishing
                      ? t("Publish list", "发布课单")
                      : t("Save list", "保存课单")}
                </Button>
              </>
            }
          />
          {error && (
            <div
              role="alert"
              ref={errorNotice}
              tabIndex={-1}
              className="scroll-mt-48"
            >
              <Problem code={error} locale={locale} />
              {error === "conflict" && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void save(true)}
                >
                  {t("Save as private copy", "另存为私有副本")}
                </Button>
              )}
            </div>
          )}
          <div className="grid grid-cols-[6rem_minmax(0,1fr)] items-start gap-x-4 border-b border-[#d8d3cb] bg-[#fffdf8] py-5 max-[359px]:grid-cols-[5rem_minmax(0,1fr)] max-[359px]:gap-x-3 sm:gap-x-6 sm:px-6 sm:py-6 md:grid-cols-[13rem_minmax(0,1fr)] md:grid-rows-[auto_1fr] lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-x-10 lg:px-9 lg:py-7">
            <div className="max-md:contents md:col-start-1 md:row-span-2 md:border-r md:border-[#dedbd5] md:pr-6 lg:pr-8 md:[@media(min-height:960px)]:sticky md:[@media(min-height:960px)]:top-[calc(var(--app-header-height)+6rem)]">
              <button
                type="button"
                className="group relative col-start-1 row-start-1 block w-full min-w-0 cursor-pointer text-left max-md:self-center"
                onClick={() => setCover(true)}
              >
                <Cover value={content.cover} size={208} fluid />
                <span className="mt-1 flex min-h-11 items-center justify-center gap-1.5 text-control font-medium text-muted-foreground group-hover:text-primary max-md:text-[0.875rem]">
                  <Iconify
                    iconify="lucide:pencil"
                    size={15}
                    className="max-md:hidden"
                  />
                  {t("Change cover", "更换封面")}
                </span>
              </button>
              <div className="col-span-full row-start-2 mt-2 max-md:border-y max-md:border-[#dedbd5] md:mt-5">
                <Button
                  variant="ghost"
                  type="button"
                  className="min-h-12 w-full justify-start rounded-none px-0! max-sm:text-[0.9375rem] md:hidden"
                  aria-expanded={showAudience}
                  aria-controls="audience-fields"
                  onClick={() => setShowAudience(!showAudience)}
                >
                  <Iconify iconify="lucide:sliders-horizontal" />
                  {t("Audience & term", "适用人群与学期")}
                  <span className="ml-auto min-w-0 truncate text-control text-muted-foreground max-[360px]:hidden max-sm:text-[0.875rem]">
                    {audienceFields
                      .map(([key]) => content[key])
                      .filter(Boolean)
                      .join(" · ") || t("Optional", "选填")}
                  </span>
                  <Iconify
                    iconify={
                      showAudience ? "lucide:chevron-up" : "lucide:chevron-down"
                    }
                  />
                </Button>
                <h2 className="hidden border-t border-[#d8d3cb] pt-4 text-card-title font-semibold md:block">
                  {t("Audience & term", "适用人群与学期")}
                </h2>
                <div
                  id="audience-fields"
                  className={
                    (showAudience ? "grid" : "hidden md:grid") +
                    " min-w-0 pb-2 md:pt-2"
                  }
                >
                  {audienceFields
                    .filter(([key]) => key !== "term" && key !== "session")
                    .map(([key, label, hint, icon]) => (
                      <SuggestionField
                        key={key}
                        field={key}
                        label={label}
                        hint={hint}
                        icon={icon}
                        locale={locale}
                        value={content[key]}
                        change={(value) => update({ [key]: value })}
                      />
                    ))}
                </div>
              </div>
            </div>
            <div className="col-start-2 row-start-1 min-w-0 max-md:self-center">
              <label className="group/title flex min-h-12 cursor-text items-center gap-2 border-b border-[#c7bdb2] transition-colors focus-within:border-primary hover:border-[#74636a] sm:gap-4">
                <textarea
                  rows={1}
                  className="block [field-sizing:content] max-h-44 min-h-11 min-w-0 flex-1 resize-none bg-transparent py-2 text-[1.28rem] leading-[1.25] font-bold tracking-tight break-words text-[#26202c] placeholder:font-semibold placeholder:text-[#796e71] focus-visible:outline-none max-[359px]:text-course-title sm:text-[1.875rem] lg:text-[2.125rem]"
                  aria-label={t("List title", "课单标题")}
                  required
                  maxLength={100}
                  value={content.title}
                  onChange={(e) =>
                    update({ title: e.target.value.replace(/[\r\n]+/g, " ") })
                  }
                  onFocus={() => setNaming(true)}
                  onBlur={() => setNaming(false)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.nativeEvent.isComposing &&
                      e.keyCode !== 229
                    ) {
                      e.preventDefault();
                      byline.current?.focus();
                    }
                  }}
                  placeholder={
                    naming ? titleHint : t("Name your list", "给课单起个名字")
                  }
                />
                {naming && content.title.length >= 75 ? (
                  <span className="shrink-0 text-meta text-primary tabular-nums">
                    {content.title.length}/100
                  </span>
                ) : (
                  <Iconify
                    iconify="lucide:pencil"
                    size={17}
                    className="shrink-0 text-[#78686e] group-focus-within/title:text-primary group-hover/title:text-primary"
                  />
                )}
              </label>
              <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 sm:gap-x-5">
                <label className="group/byline flex h-11 max-w-full min-w-0 cursor-text items-center gap-2 border-b border-dashed border-[#bfb4ad] text-muted-foreground transition-colors focus-within:border-solid focus-within:border-primary focus-within:text-primary hover:border-[#74636a]">
                  <Iconify
                    iconify="lucide:user-round"
                    size={16}
                    className="shrink-0"
                  />
                  <input
                    ref={byline}
                    aria-label={t("Display name", "署名")}
                    className="[field-sizing:content] h-full w-auto max-w-full min-w-0 bg-transparent text-body text-foreground outline-none! placeholder:text-[#675c64] sm:text-control"
                    size={Math.max(10, Math.min(author.length + 1, 24))}
                    value={author}
                    maxLength={60}
                    placeholder={
                      signing
                        ? t("Blank for anonymous", "留空即匿名")
                        : t("Add a byline", "添加署名")
                    }
                    onFocus={() => setSigning(true)}
                    onBlur={() => setSigning(false)}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" &&
                        !e.nativeEvent.isComposing &&
                        e.keyCode !== 229
                      ) {
                        e.preventDefault();
                        document
                          .getElementById("course-list-introduction")
                          ?.focus();
                      }
                    }}
                    onChange={(e) =>
                      setForm({ ...form, author: e.target.value })
                    }
                  />
                </label>
                <ChoiceSelect
                  className="h-11! gap-1.5 rounded-none border-0 bg-transparent px-0 text-control font-medium text-[#584d57] shadow-none hover:text-primary focus-visible:ring-0 focus-visible:outline-2 data-[state=open]:text-primary max-sm:text-[0.9375rem]"
                  value={visibility}
                  aria-label={t("Visibility", "可见范围")}
                  optionIcon={(option) => (
                    <Iconify
                      iconify={
                        option === "public"
                          ? "lucide:globe2"
                          : "lucide:lock-keyhole"
                      }
                      size={16}
                    />
                  )}
                  onValueChange={(next) =>
                    setForm({
                      ...form,
                      visibility: next === "public" ? "public" : "private",
                    })
                  }
                >
                  <option value="private">{t("Only me", "仅自己")}</option>
                  <option value="public">{t("Everyone", "所有人")}</option>
                </ChoiceSelect>
              </div>
            </div>
            <div className="col-span-full row-start-3 mt-2 min-w-0 md:col-start-2 md:row-start-2">
              <PublicationNotice locale={locale} />
              {publishing && (
                <StateNotice>
                  {t(
                    "Publishing requires a verified school email. Others can save and copy this list, including your display name and notes.",
                    "发布需验证学校邮箱。署名和批注将公开，其他人可以收藏课单和创建副本。",
                  )}
                </StateNotice>
              )}
              {publishing && row?.parent && forkMode && (
                <div className="my-3 border-l-2 border-[#ac809f] pl-3">
                  <ChoiceSelect
                    aria-label={t("Fork visibility", "副本展示方式")}
                    className="min-h-11 max-w-full border-none bg-transparent px-0 text-control font-semibold"
                    value={forkMode}
                    onValueChange={(v) =>
                      setForkMode(
                        v === "contribution" ? "contribution" : "independent",
                      )
                    }
                  >
                    <option value="independent">
                      {t("Independent fork", "独立衍生课单")}
                    </option>
                    <option value="contribution">
                      {t("Contribution only", "仅用于贡献")}
                    </option>
                  </ChoiceSelect>
                  <p className="text-meta text-muted-foreground">
                    {forkMode === "independent"
                      ? t(
                          "Your edited copy appears below the original until submitted or merged.",
                          "有改动的副本会列在原课单下方，待审核和已合并版本除外。",
                        )
                      : t(
                          "Public by link only. Send a proposal after publishing.",
                          "仅通过公开链接访问。发布后可提交改进。",
                        )}
                  </p>
                </div>
              )}
              {publishing && forkMode && !row?.parent && (
                <StateNotice>
                  {t(
                    "Anyone with the link can read this copy. It stays off the lists homepage.",
                    "任何持有链接的人都能查看此副本。副本不会列在课单首页。",
                  )}
                </StateNotice>
              )}
              {row?.proposed && (
                <StateNotice>
                  {t(
                    "Saving a new version withdraws your current proposal.",
                    "保存新版本会撤回当前改进提议。",
                  )}
                </StateNotice>
              )}
              <div className="mb-3 border-b border-[#d8d3cb] pb-2">
                <ToggleGroup
                  type="single"
                  aria-label={t("List type", "课单类型")}
                  value={semester ? "semester" : "general"}
                  onValueChange={(value) => {
                    if (!value) return;
                    setSemester(value === "semester");
                    if (value === "general") {
                      lastTerm.current = {
                        term: content.term,
                        session: content.session,
                      };
                      update({ term: "", session: "" });
                    } else update(lastTerm.current);
                  }}
                  className="flex w-full rounded-lg bg-[#eeeae3] p-1 [&>button]:min-h-11 [&>button]:flex-1 [&>button]:rounded-md [&>button]:text-control [&>button[data-state=on]]:bg-white [&>button[data-state=on]]:text-[#302637] [&>button[data-state=on]]:shadow-xs"
                >
                  <ToggleGroupItem value="general">
                    <Iconify
                      iconify="lucide:book-open"
                      className="max-[380px]:hidden"
                    />
                    {t("Any term", "不限学期推荐")}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="semester">
                    <Iconify
                      iconify="lucide:calendar-days"
                      className="max-[380px]:hidden"
                    />
                    {t("Semester list", "学期课单")}
                  </ToggleGroupItem>
                </ToggleGroup>
                {semester ? (
                  <div className="grid gap-x-4 sm:grid-cols-2">
                    {audienceFields
                      .filter(([key]) => key === "term" || key === "session")
                      .map(([key, label, hint, icon]) => (
                        <SuggestionField
                          key={key}
                          field={key}
                          label={label}
                          hint={
                            key === "term"
                              ? t("Choose a semester", "选择学期")
                              : hint
                          }
                          icon={icon}
                          locale={locale}
                          value={content[key]}
                          change={(value) => update({ [key]: value })}
                        />
                      ))}
                  </div>
                ) : (
                  <p className="mt-2 text-meta text-muted-foreground">
                    {t(
                      "Readers choose a semester to look up courses. Section numbers stay tied to their original term.",
                      "读者可切换学期查课，班号保留原学期。",
                    )}
                  </p>
                )}
              </div>
              <DescriptionField
                value={content.description}
                locale={locale}
                change={(description) => update({ description })}
              />
              <TopicField
                locale={locale}
                tags={content.tags ?? []}
                change={(tags) => {
                  update({ tags });
                  setDraft("");
                }}
                draft={draft}
                setDraft={setDraft}
              />
              {row && (
                <label className="mt-3 block text-control font-medium">
                  {t("Version note · only you", "版本说明 · 仅自己可见")}
                  <input
                    className="mt-1 block min-h-11 w-full border-b border-[#c7bdb2] text-body font-normal"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    maxLength={400}
                    placeholder={t(
                      "Optional summary for your history",
                      "选填，记录本次改动",
                    )}
                  />
                </label>
              )}
              <StudyEditor
                locale={locale}
                content={content}
                update={updateStudy}
              />
              <DraftReview
                form={submission}
                locale={locale}
                byLink={
                  !!forkMode && (!row?.parent || forkMode === "contribution")
                }
              />
              <h2 className="sr-only">{t("Course groups", "课程分区")}</h2>
              {groups.map((group, index) => (
                <GroupEditor
                  key={group.id}
                  group={group}
                  groups={groups}
                  transfer={(id, to) =>
                    update({ groups: moveCourse(groups, id, to) })
                  }
                  index={index}
                  count={groups.length}
                  move={(dir) =>
                    update({ groups: reorder(groups, index, dir) })
                  }
                  remove={() =>
                    update({ groups: groups.filter((g) => g.id !== group.id) })
                  }
                  locale={locale}
                  change={changeGroup}
                  full={total >= 300}
                  open={() => setPicker(group.id)}
                />
              ))}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 max-sm:pr-5">
                <Button
                  type="button"
                  disabled={groups.length >= 30}
                  variant="ghost"
                  className="min-h-11 px-0! max-sm:text-[0.9375rem] [&_svg]:size-[19px]!"
                  onClick={() => {
                    const id = browserUuid();
                    update({
                      groups: [...groups, { id, title: "", items: [] }],
                    });
                    requestAnimationFrame(() =>
                      document.getElementById("list-group-" + id)?.focus(),
                    );
                  }}
                >
                  <Iconify iconify="lucide:folder-plus" />
                  {t("Add group", "新增分区")}
                </Button>
                <span className="flex items-center gap-x-3 text-control text-muted-foreground tabular-nums max-sm:text-[0.875rem]">
                  <span>
                    {groups.length}/30 {t("groups", "分区")}
                  </span>
                  <span className="border-l border-[#cbc5ba] pl-3">
                    {total}/300 {t("items", "项")}
                  </span>
                </span>
              </div>
            </div>
          </div>
        </fieldset>
      </form>
      {cover && (
        <CoverPicker
          value={content.cover}
          locale={locale}
          change={(value) => update({ cover: value })}
          close={() => setCover(false)}
        />
      )}
      {active && (
        <CoursePicker
          group={active}
          initialTerm={semesterCode(content.term)}
          remaining={300 - total}
          locale={locale}
          add={(candidates) =>
            changeGroup({
              ...active,
              items: [
                ...active.items,
                ...candidates.map((candidate) => ({
                  ...candidate,
                  id: browserUuid(),
                  note: "",
                  score: null,
                })),
              ],
            })
          }
          close={() => setPicker("")}
        />
      )}
    </>
  );
}
