import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { requestConfirmation } from "@/components/ui/confirmation";
import { blankPlan, termTotals } from "@/lib/lists/studio";
import { courseKey } from "@/lib/lists/sections";
import { StudyEditor, type SemesterTargets } from "./study-editor";
import { studySchema } from "@/lib/lists/model";
import { DraftReview } from "./draft-review";
import { PublicationNotice } from "@/components/user-data/publication-notice";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { PageHeader } from "@/components/ui/page-header";
import { StateNotice } from "@/components/ui/workspace-panel";
import { useDraftGuard, confirmDiscard } from "@/components/forms/draft-guard";
import { text, type Locale, localizedTermCode } from "@/lib/i18n";
import { reorder, semesterCode, moveCourse } from "@/lib/lists/editor";
import type { ListDetail, ListGroup, ListItem } from "@/lib/lists/model";
import { browserUuid } from "@/lib/uuid";
import { CoverPicker, DescriptionField, initialCover } from "./appearance";
import { SuggestionField, TopicField } from "./suggestions";
import { normalized } from "@/lib/lists/suggestions";
import { CoursePicker } from "./picker";
import { failure, postList, type ListFields } from "./client";
import { Cover, Problem } from "./shared";
import { Order, SectionHeader, SectionRow } from "./section-row";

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

function GroupEditor({
  offset,
  targets,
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
  offset: number;
  targets?: SemesterTargets;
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
      className="@container/entries min-w-0 scroll-mt-44"
      data-list-section="custom"
      aria-label={group.title || t("Untitled group", "未命名分区")}
    >
      <SectionHeader index={offset + index}>
        <textarea
          rows={1}
          id={"list-group-" + group.id}
          onFocus={(e) => {
            if (group.title === t("Courses", "课程") && !group.items.length)
              e.currentTarget.select();
          }}
          aria-label={t("Group ", "分区 ") + (offset + index + 1)}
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
      </SectionHeader>
      <ol className="divide-y divide-[#e5dfd8] @lg/entries:px-1">
        {group.items.map((item, i) => {
          const code = item.subject + " " + item.catalogNumber;
          const periods =
            targets && !targets.used.has(courseKey(item))
              ? targets.periods
              : [];
          return (
            <SectionRow
              key={item.id}
              item={item}
              index={i}
              locale={locale}
              change={(v) => patch(item.id, v)}
            >
              {(groups.length > 1 || periods.length > 0) && (
                <ChoiceSelect
                  className="min-h-11! max-w-full border-transparent bg-transparent px-1! text-meta text-primary hover:bg-accent"
                  value=""
                  onValueChange={(target) =>
                    periods.includes(target)
                      ? targets?.prepare(target, item)
                      : transfer(item.id, target)
                  }
                  aria-label={t(
                    "Move " + code + " to group",
                    "移动 " + code + " 至分区",
                  )}
                >
                  <option disabled value="">
                    {t("Move to…", "移至分区…")}
                  </option>
                  {periods.map((term) => (
                    <option key={term} value={term}>
                      {localizedTermCode(term, locale)}
                    </option>
                  ))}
                  {groups.map(
                    (g, n) =>
                      g.id !== group.id && (
                        <option key={g.id} value={g.id}>
                          {offset +
                            n +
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
                      t("Remove this course and note?", "移除这门课及其批注？"),
                    ))
                  )
                    change({
                      ...group,
                      items: group.items.filter((row) => row.id !== item.id),
                    });
                }}
              />
            </SectionRow>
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
    if (patch.study && !content.study) {
      setSemester(false);
      lastTerm.current = { term: content.term, session: content.session };
      setError("");
    }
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
          ...(!current.content.study &&
            patch.study &&
            !currentGroups.some((g) => g.items.length) && {
              term: "",
              session: "",
            }),
        },
      };
    });
  }
  const changeGroup = (value: ListGroup) =>
    update({ groups: groups.map((g) => (g.id === value.id ? value : g)) });
  const terms = content.study
    ? termTotals(content.study.versions[0].courses)
    : [];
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
    if (!content.study && semester && !content.term.trim()) {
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
                {content.study ? (
                  <div className="flex flex-wrap items-center gap-2 py-1">
                    <Iconify
                      iconify="lucide:calendar-days"
                      size={18}
                      className="text-teal-800"
                    />
                    <strong className="text-control">
                      {t("By semester", "分学期编排")}
                    </strong>
                    <span className="text-meta text-muted-foreground">
                      {terms.length > 0
                        ? [
                            terms[0],
                            ...(terms.length > 1 ? [terms.at(-1)!] : []),
                          ]
                            .map((x) => localizedTermCode(x.term, locale))
                            .join(" – ")
                        : t(
                            "Choose your first term below",
                            "从下方选一个学期开始",
                          )}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="ml-auto"
                      onClick={() =>
                        document
                          .querySelector("[data-study-editor]")
                          ?.scrollIntoView({ block: "start" })
                      }
                    >
                      {t("Go to plan", "前往编排")}{" "}
                      <Iconify iconify="lucide:arrow-down" />
                    </Button>
                  </div>
                ) : (
                  <>
                    <ToggleGroup
                      type="single"
                      aria-label={t("List type", "课单类型")}
                      value={semester ? "semester" : "general"}
                      onValueChange={(value) => {
                        if (!value) return;
                        if (value === "plan") {
                          updateStudy(blankPlan(content, locale));
                          requestAnimationFrame(() =>
                            document
                              .querySelector("[data-study-editor]")
                              ?.scrollIntoView({ block: "start" }),
                          );
                          return;
                        }
                        setSemester(value === "semester");
                        if (value === "general") {
                          lastTerm.current = {
                            term: content.term,
                            session: content.session,
                          };
                          update({ term: "", session: "" });
                        } else update(lastTerm.current);
                      }}
                      className="grid! w-full grid-cols-3 rounded-xl bg-[#eeeae3] p-1 max-sm:[&_svg]:hidden [&>button]:min-h-11 [&>button]:min-w-0 [&>button]:flex-1 [&>button]:rounded-lg [&>button]:px-1! [&>button]:text-control [&>button]:leading-tight [&>button]:whitespace-normal max-sm:[&>button]:text-meta [&>button[data-state=on]]:bg-white [&>button[data-state=on]]:text-[#302637] [&>button[data-state=on]]:shadow-xs"
                    >
                      <ToggleGroupItem value="general">
                        <Iconify
                          iconify="lucide:book-open"
                          className="max-[380px]:hidden"
                        />
                        {t("Any term", "不限学期")}
                      </ToggleGroupItem>
                      <ToggleGroupItem value="semester">
                        <Iconify
                          iconify="lucide:calendar-days"
                          className="max-[380px]:hidden"
                        />
                        {t("Single term", "单学期")}
                      </ToggleGroupItem>
                      <ToggleGroupItem value="plan">
                        <Iconify iconify="lucide:calendar-days" />
                        {t("Multi-term", "分学期编排")}
                      </ToggleGroupItem>
                    </ToggleGroup>
                    {semester ? (
                      <div className="grid gap-x-4 sm:grid-cols-2">
                        {audienceFields
                          .filter(
                            ([key]) => key === "term" || key === "session",
                          )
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
                          "For a four-year plan, choose Multi-term.",
                          "要排四年课表，请选「分学期编排」。",
                        )}
                      </p>
                    )}
                  </>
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
                review={(selected, period) => (
                  <DraftReview
                    selected={selected}
                    period={period}
                    form={submission}
                    locale={locale}
                    byLink={
                      !!forkMode &&
                      (!row?.parent || forkMode === "contribution")
                    }
                  />
                )}
                addGroup={
                  <Button
                    type="button"
                    disabled={groups.length >= 30}
                    variant="outline"
                    className="min-h-11 rounded-lg max-sm:text-[0.9375rem] [&_svg]:size-[19px]!"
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
                }
              >
                {(offset, targets) => (
                  <>
                    {groups.map((group, index) => (
                      <GroupEditor
                        targets={targets}
                        offset={offset}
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
                          update({
                            groups: groups.filter((g) => g.id !== group.id),
                          })
                        }
                        locale={locale}
                        change={changeGroup}
                        full={total >= 300}
                        open={() => setPicker(group.id)}
                      />
                    ))}
                    {!!groups.length && (
                      <div className="flex justify-end">
                        <span className="flex items-center gap-x-3 text-control text-muted-foreground tabular-nums max-sm:text-[0.875rem]">
                          <span>
                            {groups.length}/30 {t("groups", "分区")}
                          </span>
                          <span className="border-l border-[#cbc5ba] pl-3">
                            {total}/300 {t("items", "项")}
                          </span>
                        </span>
                      </div>
                    )}
                  </>
                )}
              </StudyEditor>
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
