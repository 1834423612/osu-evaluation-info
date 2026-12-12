import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { Input, Textarea } from "@/components/ui/input";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { PageHeader } from "@/components/ui/page-header";
import { WorkspacePanel, StateNotice } from "@/components/ui/workspace-panel";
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
    <span className="flex shrink-0 items-center">
      {([-1, 1] as const).map((direction) => {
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
        aria-label={text(locale, "Remove ", "移除 ") + name}
        title={text(locale, "Remove", "移除")}
        onClick={remove}
      >
        <Iconify iconify="lucide:trash2" />
      </Button>
    </span>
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
    <WorkspacePanel>
      <div className="flex flex-wrap items-end justify-between gap-1">
        <label className="grid min-w-0 flex-1 basis-36 gap-1 text-control font-medium">
          {t("Group ", "分区 ") + (index + 1)}
          <Input
            required
            maxLength={100}
            value={group.title}
            onChange={(e) => change({ ...group, title: e.target.value })}
          />
        </label>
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
      <ol className="mt-2 divide-y divide-border">
        {group.items.map((item, i) => {
          const code = item.subject + " " + item.catalogNumber;
          return (
            <li key={item.id} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-x-2">
                <div className="min-w-0 flex-1 basis-40 text-control wrap-anywhere">
                  <strong>{code}</strong> {item.title}
                  <div className="text-meta text-muted-foreground">
                    {itemContext(item, locale)}
                  </div>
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
                        items: group.items.filter((row) => row.id !== item.id),
                      });
                  }}
                />
              </div>
              <div className="mt-2 grid items-start gap-2 sm:grid-cols-[1fr_auto]">
                <Textarea
                  rows={2}
                  maxLength={1000}
                  value={item.note}
                  placeholder={t(
                    "Recommendation or caution",
                    "推荐理由或避雷提醒",
                  )}
                  aria-label={code + " " + t("Note", "批注")}
                  onChange={(e) => patch(item.id, { note: e.target.value })}
                />
                <ChoiceSelect
                  value={item.score ?? ""}
                  aria-label={code + " " + t("Your rating", "你的评分")}
                  onValueChange={(value) =>
                    patch(item.id, { score: value ? Number(value) : null })
                  }
                >
                  <option value="">{t("No rating", "不评分")}</option>
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {n} / 5
                    </option>
                  ))}
                </ChoiceSelect>
              </div>
            </li>
          );
        })}
      </ol>
      <Button
        type="button"
        variant="outline"
        disabled={full}
        onClick={open}
        className="mt-2"
      >
        <Iconify iconify="lucide:plus" />
        {t("Add courses", "添加课程")}
      </Button>
    </WorkspacePanel>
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
  const [cover, setCover] = useState(false);
  const [picker, setPicker] = useState("");
  const [error, setError] = useState("");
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
      setError("invalid");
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
      setError(failure(e));
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeader
        title={row ? t("Edit list", "编辑课单") : t("New list", "新建课单")}
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <fieldset className="min-w-0" disabled={busy}>
          <WorkspacePanel>
            <div className="grid min-w-0 items-start gap-x-5 gap-y-3 sm:grid-cols-[auto_1fr]">
              <div className="flex items-center gap-3 sm:mt-3 sm:flex-col">
                <Cover value={content.cover} size={100} />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setCover(true)}
                >
                  {t("Change cover", "更换封面")}
                </Button>
              </div>
              <div className="grid min-w-0 gap-3">
                <label className="grid gap-1 text-control">
                  {t("List title", "课单标题")}
                  <Input
                    required
                    maxLength={100}
                    value={content.title}
                    onChange={(e) => update({ title: e.target.value })}
                    placeholder={t("First year electives", "大一选修课推荐")}
                  />
                </label>
                <div className="grid min-w-0 items-end gap-3 sm:grid-cols-2">
                  <label className="grid min-w-0 gap-1 text-control">
                    {t("Display name", "署名")}
                    <Input
                      value={author}
                      maxLength={60}
                      placeholder={t("Anonymous", "匿名")}
                      onChange={(e) =>
                        setForm({ ...form, author: e.target.value })
                      }
                    />
                  </label>
                  <div className="grid gap-1 text-control">
                    <span>{t("Who can see this list?", "谁可以查看？")}</span>
                    <ChoiceSelect
                      className="w-full"
                      value={visibility}
                      aria-label={t("Visibility", "可见范围")}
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
              </div>
            </div>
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
            <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-5">
              {(
                [
                  ["major", t("Major", "专业"), t("Any major", "不限专业")],
                  [
                    "career",
                    t("Level", "学历层次"),
                    t("Undergraduate", "本科"),
                  ],
                  ["year", t("Year of study", "年级"), "1"],
                  ["term", t("Semester", "学期"), t("Any term", "不限学期")],
                  [
                    "session",
                    t("Session", "学期时段"),
                    t("All sessions", "不限时段"),
                  ],
                ] as const
              ).map(([key, label, hint]) => (
                <label key={key} className="grid min-w-0 gap-1 text-control">
                  {label}
                  <Input
                    value={content[key]}
                    maxLength={80}
                    placeholder={hint}
                    onChange={(e) => update({ [key]: e.target.value })}
                  />
                </label>
              ))}
            </div>
            <DescriptionField
              value={content.description}
              locale={locale}
              change={(description) => update({ description })}
            />
          </WorkspacePanel>
          {groups.map((group, index) => (
            <GroupEditor
              key={group.id}
              group={group}
              index={index}
              count={groups.length}
              move={(dir) => update({ groups: reorder(groups, index, dir) })}
              remove={() =>
                update({ groups: groups.filter((g) => g.id !== group.id) })
              }
              locale={locale}
              change={changeGroup}
              full={total >= 300}
              open={() => setPicker(group.id)}
            />
          ))}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              disabled={groups.length >= 30}
              variant="outline"
              onClick={() =>
                update({
                  groups: [
                    ...groups,
                    { id: browserUuid(), title: "", items: [] },
                  ],
                })
              }
            >
              <Iconify iconify="lucide:plus" />
              {t("Add group", "新增分区")}
            </Button>
            <span className="text-meta text-muted-foreground tabular-nums">
              {groups.length} / 30 {t("groups", "分区")} · {total} / 300{" "}
              {t("items", "项")}
            </span>
          </div>
          {error && <Problem code={error} locale={locale} />}
          <div className="sticky bottom-0 z-10 flex flex-wrap justify-end gap-2 border-t border-border bg-background py-3">
            {error === "conflict" && (
              <Button
                type="button"
                variant="outline"
                onClick={() => void save(true)}
              >
                {t("Save as private copy", "另存为私有副本")}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                if (!dirty || confirmDiscard()) cancel();
              }}
            >
              {t("Cancel", "取消")}
            </Button>
            <Button type="submit" disabled={!!row && !dirty}>
              {busy
                ? t("Saving…", "正在保存…")
                : publishing
                  ? t("Publish list", "发布课单")
                  : t("Save list", "保存课单")}
            </Button>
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
          add={(candidate) =>
            changeGroup({
              ...active,
              items: [
                ...active.items,
                { ...candidate, id: browserUuid(), note: "", score: null },
              ],
            })
          }
          close={() => setPicker("")}
        />
      )}
    </>
  );
}
