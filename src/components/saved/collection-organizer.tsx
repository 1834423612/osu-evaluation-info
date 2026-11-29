"use client";
import { CollectionIcon } from "./collection-icon";
import { CollectionIconPicker } from "./collection-icon-picker";
import { collectionTagGroups } from "@/lib/saved/tag-presets";
import { browserUuid } from "@/lib/uuid";
import { useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { withSavedMutation } from "@/lib/saved/mutations";
import {
  readCollections,
  editCollections,
  saveCollection,
} from "@/lib/saved/collections";
import type { SavedCollection } from "@/lib/saved/collection-schema";
import { text, type Locale } from "@/lib/i18n";
export function CollectionOrganizer({
  locale,
  collections,
  active,
  onActive,
  counts,
  selected,
  creationOnly = false,
}: {
  locale: Locale;
  collections: SavedCollection[];
  active: string;
  onActive: (id: string) => void;
  counts: Map<string, number>;
  selected?: Set<string>;
  creationOnly?: boolean;
}) {
  const [draft, setDraft] = useState<SavedCollection | null>(null),
    [base, setBase] = useState<SavedCollection | null>(null),
    [tags, setTags] = useState(""),
    [customTag, setCustomTag] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [confirmDelete, setConfirmDelete] = useState(false),
    [removed, setRemoved] = useState<SavedCollection | null>(null);
  const chosenTags = tags
    .split(/[,，]/)
    .map((tag) => tag.trim())
    .filter(Boolean);
  function addTag() {
    const value = customTag.trim();
    if (!value || chosenTags.includes(value) || chosenTags.length >= 12) return;
    setTags([...chosenTags, value].join(", "));
    setCustomTag("");
  }
  const current = collections.find((x) => x.id === active);
  function begin(value?: SavedCollection) {
    setBase(value ?? null);
    setCustomTag("");
    setDraft(
      value
        ? structuredClone(value)
        : {
            id: browserUuid(),
            name: "",
            icon: "lucide:folder",
            tags: [],
            members: [...(selected ?? [])],
          },
    );
    setTags(value?.tags.join(", ") ?? "");
    setConfirmDelete(false);
    setNotice("");
  }
  async function run(action: () => void, after?: () => void) {
    setBusy(true);
    setNotice("");
    try {
      await withSavedMutation(action);
      after?.();
    } catch (error) {
      setNotice(
        error instanceof Error && error.message === "collection_changed"
          ? text(
              locale,
              "This collection changed. Reopen it before editing.",
              "分组已发生变化，请重新打开后编辑。",
            )
          : text(
              locale,
              "Could not save. Check the name, tags and 30-collection limit.",
              "保存失败，请检查名称、标签及 30 个分组的上限。",
            ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="mt-4.5 flex flex-wrap items-center gap-2.5 py-4 [border-block:1px_solid_var(--line)] max-[600px]:p-[11px] [&[data-creation]]:mt-0 [&[data-creation]]:p-[0_0_4px] [&[data-creation]]:[border:0]"
      data-creation={creationOnly || undefined}
    >
      {!creationOnly ? (
        <div className="flex max-w-full min-w-0 flex-nowrap items-center gap-[7px] overflow-x-auto [overscroll-behavior-x:contain] pb-[5px] [&_button]:flex [&_button]:min-h-9 [&_button]:max-w-57.5 [&_button]:shrink-0 [&_button]:cursor-pointer [&_button]:items-center [&_button]:gap-[7px] [&_button]:rounded-[9px] [&_button]:bg-card [&_button]:p-[7px_10px] [&_button]:text-meta [&_button]:text-muted-foreground [&_button]:[border:1px_solid_var(--line)] [&_button_>_span:last-child]:shrink-0 [&_button_>_span:last-child]:text-meta [&_button_>_span:last-child]:tabular-nums [&_button[aria-pressed='true']]:[border-color:var(--accent-border)] [&_button[aria-pressed='true']]:bg-accent [&_button[aria-pressed='true']]:text-accent-foreground [&_svg]:shrink-0 [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            aria-pressed={active === "all"}
            onClick={() => onActive("all")}
          >
            <Iconify iconify="lucide:folder" size={13} />
            {text(locale, "All favorites", "全部收藏")}
            <span>{counts.get("all") ?? 0}</span>
          </button>
          {collections.map((group) => (
            <button
              key={group.id}
              type="button"
              aria-pressed={group.id === active}
              onClick={() => onActive(group.id)}
            >
              <CollectionIcon icon={group.icon} size={14} />
              <span
                className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap"
                title={group.name}
              >
                {group.name}
              </span>
              <span>{counts.get(group.id) ?? 0}</span>
            </button>
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label
          className="course-credits preview-summary-label helper-text grid max-w-107.5 min-w-[min(100%,_220px)] [flex:1] grid-cols-[16px_1fr] items-center gap-[7px] text-meta text-muted-foreground max-[600px]:max-w-none [&_>_button]:col-[1_/_-1] [&_>_button]:w-full [&_>_button]:bg-card [&_>_button]:text-foreground [&[hidden]]:hidden"
          hidden
        >
          <Iconify iconify="lucide:folder" size={16} />
          <span>{text(locale, "Collection", "收藏分组")}</span>
          <Select value={current?.id ?? "all"} onValueChange={onActive}>
            <SelectTrigger aria-label={text(locale, "Collection", "收藏分组")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[
                <SelectItem key="all" value="all">
                  {text(locale, "All favorites", "全部收藏")} ·{" "}
                  {counts.get("all") ?? 0}
                </SelectItem>,
                ...collections.map((x) => (
                  <SelectItem key={x.id} value={x.id}>
                    {x.name} · {counts.get(x.id) ?? 0}
                  </SelectItem>
                )),
              ]}
            </SelectContent>
          </Select>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => begin()}>
            <Iconify iconify="lucide:folder-plus" size={15} />
            {text(locale, "New collection", "新建分组")}
          </Button>
          {current && !creationOnly ? (
            <Button variant="ghost" onClick={() => begin(current)}>
              <Iconify iconify="lucide:pencil" size={14} />
              {text(locale, "Edit collection", "编辑分组")}
            </Button>
          ) : null}
        </div>
      </div>
      {!creationOnly && current?.tags.length ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5 [&_span]:rounded-[6px] [&_span]:p-[3px_7px] [&_span]:text-meta [&_span]:wrap-anywhere [&_span]:text-muted-foreground [&_span]:[border:1px_solid_var(--line)]">
          {current.tags.map((tag) => (
            <span key={tag}>#{tag}</span>
          ))}
        </div>
      ) : null}
      {removed ? (
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          <span className="text-control leading-[1.65] text-muted-foreground">
            {text(
              locale,
              "Collection removed; favorites kept.",
              "分组已移除，收藏仍保留。",
            )}
          </span>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              void run(
                () => {
                  saveCollection(removed, null);
                },
                () => {
                  setRemoved(null);
                  onActive(removed.id);
                },
              )
            }
          >
            <Iconify iconify="lucide:rotate-ccw" size={14} />
            {text(locale, "Undo", "撤销")}
          </Button>
        </div>
      ) : null}
      {!draft && notice ? (
        <p
          role="status"
          className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
        >
          {notice}
        </p>
      ) : null}
      <WorkspaceDialog
        dirty={
          !!draft &&
          (draft.name !== (base?.name ?? "") ||
            tags !== (base?.tags.join(", ") ?? "") ||
            customTag.trim().length > 0 ||
            (draft.icon ?? "lucide:folder") !== (base?.icon ?? "lucide:folder"))
        }
        open={!!draft}
        onOpenChange={(open) => {
          if (!open && !busy) setDraft(null);
        }}
        title={
          base
            ? text(locale, "Edit collection", "编辑分组")
            : text(locale, "New collection", "新建分组")
        }
        description={text(
          locale,
          "Group favorites without duplicating them.",
          "分组整理收藏，无需重复保存。",
        )}
        closeLabel={text(locale, "Close", "关闭")}
      >
        {draft ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(
                () => {
                  const next = {
                    ...draft,
                    tags: [
                      ...new Set(
                        (
                          tags +
                          (customTag.trim() ? "," + customTag.trim() : "")
                        )
                          .split(/[,，]/)
                          .map((x) => x.trim())
                          .filter(Boolean),
                      ),
                    ],
                  };
                  saveCollection(next, base);
                },
                () => {
                  onActive(draft.id);
                  setDraft(null);
                },
              );
            }}
          >
            {!base && draft.members.length ? (
              <p className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]">
                {text(
                  locale,
                  `Add ${draft.members.length} selected items to this collection.`,
                  `将 ${draft.members.length} 项所选收藏加入新分组。`,
                )}
              </p>
            ) : null}
            <div className="m-[14px_0] grid gap-3 [&_label]:grid [&_label]:gap-1.5 [&_label]:text-control">
              <label>
                {text(locale, "Name", "名称")}
                <input
                  autoFocus
                  required
                  className="min-h-10.5 w-full rounded-[8px] bg-card p-[9px_12px] text-control text-foreground [border:1px_solid_var(--line)] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px]"
                  maxLength={60}
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              <label>
                {text(locale, "Your tags", "自定义标签")}
                <div className="flex items-center gap-2 [&_input]:min-w-0 [&_input]:[flex:1]">
                  <input
                    className="min-h-10.5 w-full rounded-[8px] bg-card p-[9px_12px] text-control text-foreground [border:1px_solid_var(--line)] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px]"
                    maxLength={24}
                    value={customTag}
                    disabled={busy || chosenTags.length >= 12}
                    placeholder={text(
                      locale,
                      "e.g. Career prep",
                      "例如：专业必修",
                    )}
                    onChange={(e) => setCustomTag(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addTag();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={
                      busy || !customTag.trim() || chosenTags.length >= 12
                    }
                    onClick={addTag}
                  >
                    {text(locale, "Add", "添加")}
                  </Button>
                </div>
                <div className="flex flex-wrap gap-[5px] [&_button]:inline-flex [&_button]:max-w-full [&_button]:cursor-pointer [&_button]:items-center [&_button]:gap-[7px] [&_button]:rounded-[6px] [&_button]:bg-accent [&_button]:p-[4px_7px] [&_button]:text-meta [&_button]:wrap-anywhere [&_button]:text-accent-foreground [&_button]:[border:1px_solid_var(--accent-border)]">
                  {chosenTags.map((tag) => (
                    <button
                      type="button"
                      key={tag}
                      aria-label={
                        text(locale, "Remove tag ", "移除标签 ") + tag
                      }
                      onClick={() =>
                        setTags(
                          chosenTags
                            .filter((value) => value !== tag)
                            .join(", "),
                        )
                      }
                    >
                      #{tag}
                      <span aria-hidden="true">×</span>
                    </button>
                  ))}
                </div>
                <small className="text-control leading-[1.65] text-muted-foreground">
                  {text(
                    locale,
                    "Up to 12 tags, 24 characters each.",
                    "最多 12 个标签，每个不超过 24 字符。",
                  )}
                </small>
              </label>
            </div>
            <div className="my-4.5 [&_a]:text-meta [&_a]:leading-[1.7] [&_a]:text-muted-foreground [&_button]:cursor-pointer [&_button]:rounded-[6px] [&_button]:bg-card [&_button]:p-[4px_7px] [&_button]:text-meta [&_button]:leading-[1.5] [&_button]:text-muted-foreground [&_button]:[border:1px_solid_var(--line)] [&_button:disabled]:opacity-[0.45] [&_button[aria-pressed='true']]:[border-color:var(--accent-border)] [&_button[aria-pressed='true']]:bg-accent [&_button[aria-pressed='true']]:text-accent-foreground [&_h3]:m-[14px_0_8px] [&_h3]:text-card-title [&_h3]:font-semibold [&_p]:text-meta [&_p]:leading-[1.7] [&_p]:text-muted-foreground [&_section_>_div]:flex [&_section_>_div]:flex-wrap [&_section_>_div]:gap-[5px]">
              <p>
                {text(
                  locale,
                  "Choose a few labels, or type your own above.",
                  "点击预选标签，也可在上方自行输入。",
                )}
              </p>
              {collectionTagGroups.map((group) => (
                <section key={group.en}>
                  <h3>{text(locale, group.en, group.zh)}</h3>
                  <div>
                    {group.tags.map((tag) => {
                      const chosen = tags
                        .split(/[,，]/)
                        .map((x) => x.trim())
                        .filter(Boolean);
                      const checked = chosen.includes(tag);
                      return (
                        <button
                          type="button"
                          key={tag}
                          aria-pressed={checked}
                          disabled={busy || (!checked && chosen.length >= 12)}
                          onClick={() =>
                            setTags(
                              (checked
                                ? chosen.filter((x) => x !== tag)
                                : [...chosen, tag]
                              ).join(", "),
                            )
                          }
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
              <a
                href="https://registrar.osu.edu/academic-calendar/"
                target="_blank"
                rel="noreferrer"
              >
                {text(
                  locale,
                  "Session terminology · Registrar",
                  "学期名称参考 · Registrar",
                )}
              </a>
            </div>
            <CollectionIconPicker
              locale={locale}
              value={draft.icon}
              disabled={busy}
              onChange={(icon) => setDraft({ ...draft, icon })}
            />
            {notice ? (
              <p
                role="status"
                className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
              >
                {notice}
              </p>
            ) : null}
            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={busy || !draft.name.trim()}>
                {text(locale, "Save collection", "保存分组")}
              </Button>
              {base ? (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setConfirmDelete(true)}
                >
                  <Iconify iconify="lucide:trash2" size={14} />
                  {text(locale, "Delete collection", "删除分组")}
                </Button>
              ) : null}
            </div>
            {confirmDelete && base ? (
              <div className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]">
                <p>
                  {text(
                    locale,
                    "Delete this collection? Its favorites will stay saved.",
                    "删除此分组？其中的收藏仍会保留。",
                  )}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => {
                        const live = readCollections().find(
                          (x) => x.id === base.id,
                        );
                        if (JSON.stringify(live) !== JSON.stringify(base))
                          throw Error("collection_changed");
                        editCollections((all) =>
                          all.filter((x) => x.id !== base.id),
                        );
                      },
                      () => {
                        setRemoved(base);
                        onActive("all");
                        setDraft(null);
                      },
                    )
                  }
                >
                  {text(locale, "Confirm deletion", "确认删除")}
                </Button>
              </div>
            ) : null}
          </form>
        ) : null}
      </WorkspaceDialog>
    </div>
  );
}
