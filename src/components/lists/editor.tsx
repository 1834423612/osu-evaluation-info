import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PageHeader } from "@/components/ui/page-header";
import { StateNotice } from "@/components/ui/workspace-panel";
import { useDraftGuard, confirmDiscard } from "@/components/forms/draft-guard";
import { text, type Locale } from "@/lib/i18n";
import { reorder } from "@/lib/lists/editor";
import type { ListDetail, ListGroup, ListItem } from "@/lib/lists/model";
import { browserUuid } from "@/lib/uuid";
import { CoverPicker, DescriptionField, initialCover } from "./appearance";
import { CoursePicker } from "./picker";
import { failure, postList, type ListFields } from "./client";
import { Cover, Problem, itemContext } from "./shared";

function initial(row: ListDetail | undefined, locale: Locale): ListFields {
  if (row)
    return {
      content: row.content,
      author: row.author ?? "",
      visibility: row.visibility,
    };
  return {
    author: "",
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
    <span className="-mr-2 flex shrink-0 items-center text-muted-foreground [&_button]:size-10 max-sm:[&_button]:size-11 [&_svg]:size-[18px]!">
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
    <div className="flex min-w-0 items-center gap-2 max-sm:w-full">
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
      className="mt-5 scroll-mt-44"
      aria-label={group.title || t("Untitled group", "未命名分区")}
    >
      <div className="flex min-w-0 items-center gap-2 border-b-2 border-[#28232b] pb-1 focus-within:border-primary">
        <span
          className="text-card-title font-bold tracking-wide text-primary tabular-nums"
          aria-hidden
        >
          {String(index + 1).padStart(2, "0")}
        </span>
        <textarea
          rows={1}
          id={"list-group-" + group.id}
          aria-label={t("Group ", "分区 ") + (index + 1)}
          placeholder={t("Group name", "分区名称")}
          className="[field-sizing:content] max-h-44 min-h-11 min-w-0 flex-1 resize-none scroll-mt-44 bg-transparent px-1 py-2 text-course-title font-semibold focus-visible:outline-none"
          required
          maxLength={100}
          value={group.title}
          onChange={(e) =>
            change({ ...group, title: e.target.value.replace(/[\r\n]+/g, " ") })
          }
        />
        <Order
          locale={locale}
          index={index}
          count={count}
          name={group.title}
          move={move}
          remove={() => {
            if (
              !group.items.length ||
              window.confirm(
                t(
                  "Remove this group and its courses?",
                  "移除此分区及其中的课程？",
                ),
              )
            )
              remove();
          }}
        />
      </div>
      <ol className="divide-y divide-[#dedbd5]">
        {group.items.map((item, i) => {
          const code = item.subject + " " + item.catalogNumber;
          return (
            <li key={item.id} className="py-4 sm:grid sm:grid-cols-[2rem_1fr]">
              <span
                aria-hidden
                className="hidden text-control leading-6 text-muted-foreground tabular-nums sm:block"
              >
                {String(i + 1).padStart(2, "0")}
              </span>
              <div className="min-w-0">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1 wrap-anywhere">
                    <strong className="text-card-title font-semibold">
                      {code}
                    </strong>
                    <span className="block text-control lg:ml-3 lg:inline">
                      {item.title}
                    </span>
                    <p className="mt-1 text-control text-muted-foreground">
                      {itemContext(item, locale)}
                    </p>
                  </div>
                  <Order
                    locale={locale}
                    index={i}
                    count={group.items.length}
                    name={code}
                    move={(dir) =>
                      change({ ...group, items: reorder(group.items, i, dir) })
                    }
                    remove={() => {
                      if (
                        !item.note ||
                        window.confirm(
                          t(
                            "Remove this course and note?",
                            "移除这门课及其批注？",
                          ),
                        )
                      )
                        change({
                          ...group,
                          items: group.items.filter(
                            (row) => row.id !== item.id,
                          ),
                        });
                    }}
                  />
                </div>
                <div className="mt-1.5 flex flex-wrap items-start gap-x-4 gap-y-1">
                  <label className="flex min-w-0 flex-1 basis-52 items-start gap-2 border-b border-dashed border-zinc-300 focus-within:border-primary hover:border-primary">
                    <Iconify
                      className="mt-3 shrink-0 text-muted-foreground"
                      iconify="lucide:pencil"
                      size={15}
                    />
                    <textarea
                      className="[field-sizing:content] max-h-48 min-h-11 w-full min-w-0 bg-transparent py-2 text-control focus-visible:outline-none max-sm:text-body"
                      rows={1}
                      maxLength={1000}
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
  row,
  locale,
  cancel,
  saved,
}: {
  row?: ListDetail;
  locale: Locale;
  cancel: () => void;
  saved: (id: string) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [baseline] = useState(() => initial(row, locale));
  const [form, setForm] = useState(baseline);
  const [showAudience, setShowAudience] = useState(false);
  const [cover, setCover] = useState(false);
  const [picker, setPicker] = useState("");
  const [error, setError] = useState("");
  const errorNotice = useRef<HTMLDivElement>(null);
  function report(code: string) {
    setError(code);
    requestAnimationFrame(() => errorNotice.current?.focus());
  }
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(form) !== JSON.stringify(baseline);
  useDraftGuard(dirty);
  const { author, visibility, content } = form;
  const { groups } = content;
  const active = groups.find((g) => g.id === picker);
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  const update = (partial: Partial<typeof content>) =>
    setForm({ ...form, content: { ...content, ...partial } });
  const changeGroup = (value: ListGroup) =>
    update({ groups: groups.map((g) => (g.id === value.id ? value : g)) });
  const publishing = visibility === "public";
  async function save(asCopy = false) {
    if (busy) return;
    if (!content.title.trim() || groups.some((g) => !g.title.trim())) {
      report("invalid");
      return;
    }
    if (
      !asCopy &&
      row?.visibility === "public" &&
      !publishing &&
      !window.confirm(
        t(
          "Make this list private? Readers will lose their saved links.",
          "设为私有？其他读者将无法再通过收藏查看。",
        ),
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const result = await postList(
        row && !asCopy
          ? { ...form, action: "edit", id: row.id, version: row.version }
          : {
              ...form,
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
                  onClick={() => {
                    if (!dirty || confirmDiscard()) cancel();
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
          <div className="grid grid-cols-[6rem_minmax(0,1fr)] items-start gap-x-4 border-b border-[#d8d3cb] bg-[#fffdf8] py-5 sm:gap-x-6 sm:px-6 sm:py-6 md:grid-cols-[13rem_minmax(0,1fr)] md:grid-rows-[auto_1fr] lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-x-10 lg:px-9 lg:py-7">
            <div className="max-md:contents md:col-start-1 md:row-span-2 md:border-r md:border-[#dedbd5] md:pr-6 lg:pr-8 md:[@media(min-height:730px)]:sticky md:[@media(min-height:730px)]:top-[calc(var(--app-header-height)+6rem)]">
              <button
                type="button"
                className="group relative col-start-1 row-start-1 block w-full min-w-0 cursor-pointer text-left"
                onClick={() => setCover(true)}
              >
                <Cover value={content.cover} size={208} fluid />
                <span className="mt-1 flex min-h-9 items-center justify-center gap-1.5 text-control font-medium group-hover:text-primary max-md:text-[0.875rem]">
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
                <h2 className="hidden text-card-title font-semibold md:block">
                  {t("Audience & term", "适用人群与学期")}
                </h2>
                <div
                  id="audience-fields"
                  className={showAudience ? "grid" : "hidden md:grid"}
                >
                  {audienceFields.map(([key, label, hint, icon]) => (
                    <label
                      key={key}
                      className="flex min-w-0 items-center gap-2 border-b border-[#dedbd5] py-1 focus-within:border-primary hover:border-[#76716c] max-md:last:border-b-0"
                    >
                      <Iconify
                        iconify={icon}
                        size={15}
                        className="shrink-0 text-muted-foreground"
                      />
                      <span className="text-control whitespace-nowrap">
                        {label}
                      </span>
                      <input
                        className="h-9 min-w-0 flex-1 bg-transparent text-right text-control font-medium placeholder:font-normal focus-visible:outline-none max-sm:text-body"
                        value={content[key]}
                        maxLength={80}
                        placeholder={hint}
                        onChange={(e) => update({ [key]: e.target.value })}
                      />
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="col-start-2 row-start-1 min-w-0">
              <label className="flex items-center gap-2 border-b border-[#d8d3cb] pb-1 focus-within:border-primary">
                <textarea
                  rows={1}
                  className="[field-sizing:content] max-h-44 min-w-0 flex-1 resize-none scroll-mt-44 bg-transparent py-1 text-course-title font-semibold tracking-tight placeholder:font-medium focus-visible:outline-none sm:text-page-title"
                  aria-label={t("List title", "课单标题")}
                  required
                  maxLength={100}
                  value={content.title}
                  onChange={(e) =>
                    update({ title: e.target.value.replace(/[\r\n]+/g, " ") })
                  }
                  placeholder={t("List title", "输入课单标题")}
                />
                <Iconify
                  iconify="lucide:pencil"
                  size={16}
                  className="shrink-0 text-muted-foreground"
                />
              </label>
              <div className="mt-1 flex flex-wrap items-center gap-x-6 sm:mt-2">
                <label className="flex min-w-0 flex-1 basis-40 items-center gap-2 text-muted-foreground">
                  <Iconify
                    iconify="lucide:user-round"
                    size={16}
                    className="shrink-0"
                  />
                  <span className="text-control whitespace-nowrap max-[420px]:sr-only">
                    {t("Display name", "署名")}
                  </span>
                  <input
                    className="h-10 min-w-0 flex-1 border-b border-transparent bg-transparent text-body text-foreground hover:border-[#dedbd5] focus-visible:border-primary focus-visible:outline-none"
                    value={author}
                    maxLength={60}
                    placeholder={t("Anonymous", "匿名")}
                    onChange={(e) =>
                      setForm({ ...form, author: e.target.value })
                    }
                  />
                </label>
                <ChoiceSelect
                  className="h-11 border-0 bg-transparent px-0 shadow-none max-sm:text-[0.9375rem]"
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
            <div className="col-span-full row-start-3 mt-3 min-w-0 md:col-start-2 md:row-start-2">
              {publishing && (
                <StateNotice>
                  {t(
                    "Publishing requires a verified school email. Others can save and copy this list, including your display name and notes.",
                    "发布需验证学校邮箱。署名和批注将公开，其他人可以收藏课单和创建副本。",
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
              <DescriptionField
                value={content.description}
                locale={locale}
                change={(description) => update({ description })}
              />
              {groups.map((group, index) => (
                <GroupEditor
                  key={group.id}
                  group={group}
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
              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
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
