"use client";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CollectionIcon } from "./collection-icon";
import { CollectionIconPicker } from "./collection-icon-picker";
import { collectionTagGroups } from "@/lib/saved/tag-presets";
import { browserUuid } from "@/lib/uuid";
import { useEffect, useId, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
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
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const track = strip.current;
    const item = track?.querySelector<HTMLElement>('[data-state="on"]');
    if (!track || !item || track.scrollWidth <= track.clientWidth) return;
    const bounds = track.getBoundingClientRect();
    const selected = item.getBoundingClientRect();
    if (selected.left < bounds.left || selected.right > bounds.right) {
      track.scrollLeft += selected.left - bounds.left;
    }
  }, [active]);
  const tagInputId = useId();
  const tagHelpId = tagInputId + "-help";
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
      className="min-w-0 max-[959px]:flex max-[959px]:flex-col max-[959px]:border-b max-[959px]:border-border max-[959px]:pb-2 [&[data-creation]]:border-0"
      data-creation={creationOnly || undefined}
    >
      {!creationOnly ? (
        <h2 className="mb-2 hidden text-meta font-semibold text-muted-foreground min-[960px]:block">
          {text(locale, "Folders", "收藏夹")}
        </h2>
      ) : null}
      {!creationOnly ? (
        <ToggleGroup
          ref={strip}
          className="w-full min-w-0 [scrollbar-width:thin] flex-nowrap overflow-x-auto overscroll-x-contain py-1 min-[960px]:flex-col min-[960px]:overflow-x-hidden [&>button]:min-h-10 [&>button]:max-w-full [&>button]:shrink-0 [&>button]:justify-start [&>button]:gap-2 [&>button]:rounded-md [&>button]:border [&>button]:border-transparent [&>button]:px-2 [&>button]:text-meta [&>button]:shadow-none [&>button]:data-[state=on]:border-primary/20 [&>button]:data-[state=on]:bg-accent [&>button]:data-[state=on]:font-semibold [&>button]:data-[state=on]:text-primary min-[960px]:[&>button]:w-full [&>button>span:last-child]:ml-auto [&>button>span:last-child]:pl-1 [&>button>span:last-child]:tabular-nums"
          type="single"
          value={active}
          onValueChange={(next) => {
            if (next) onActive(next);
          }}
          aria-label={text(locale, "Collection", "收藏分组")}
          size="sm"
          spacing={1}
        >
          <ToggleGroupItem value="all">
            <Iconify iconify="lucide:folder" size={13} />
            {text(locale, "All favorites", "全部收藏")}
            <span>{counts.get("all") ?? 0}</span>
          </ToggleGroupItem>
          {collections.map((group) => (
            <ToggleGroupItem value={group.id} key={group.id}>
              <CollectionIcon icon={group.icon} size={14} />
              <span
                className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap"
                title={group.name}
              >
                {group.name}
              </span>
              <span>{counts.get(group.id) ?? 0}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      ) : null}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-1 max-[959px]:order-first min-[960px]:mt-2 min-[960px]:border-t min-[960px]:border-border min-[960px]:pt-2">
        {!creationOnly && (
          <strong className="text-meta text-muted-foreground min-[960px]:hidden">
            {text(locale, "Folders", "收藏夹")}
          </strong>
        )}
        <div className="flex flex-wrap items-center gap-1 min-[960px]:flex-col min-[960px]:items-start max-sm:[&>button]:px-1.5 max-sm:[&>button]:text-meta">
          <Button
            size="sm"
            variant="ghost"
            className="text-primary"
            onClick={() => begin()}
          >
            <Iconify iconify="lucide:folder-plus" size={15} />
            <span className={creationOnly ? "" : "max-[420px]:sr-only"}>
              {text(locale, "New collection", "新建分组")}
            </span>
            {!creationOnly && (
              <span aria-hidden="true" className="hidden max-[420px]:inline">
                {text(locale, "New", "新建")}
              </span>
            )}
          </Button>
          {current && !creationOnly ? (
            <Button size="sm" variant="ghost" onClick={() => begin(current)}>
              <Iconify iconify="lucide:pencil" size={14} />
              <span className="max-[420px]:sr-only">
                {text(locale, "Edit collection", "编辑分组")}
              </span>
              <span aria-hidden="true" className="hidden max-[420px]:inline">
                {text(locale, "Edit", "编辑")}
              </span>
            </Button>
          ) : null}
        </div>
      </div>
      {!creationOnly && current?.tags.length ? (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-meta wrap-anywhere text-muted-foreground">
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
              <p className="border-l-2 border-primary py-1 pl-3 text-control wrap-anywhere">
                {text(
                  locale,
                  draft.members.length === 1
                    ? "Add the selected item to this collection."
                    : `Add ${draft.members.length} selected items to this collection.`,
                  `将 ${draft.members.length} 项所选收藏加入新分组。`,
                )}
              </p>
            ) : null}
            <div className="m-[14px_0] grid gap-3 [&_label]:grid [&_label]:gap-1.5 [&_label]:text-control">
              <label>
                <span className="flex items-center gap-1.5">
                  <Iconify
                    iconify="lucide:pencil"
                    size={14}
                    className="text-primary"
                  />
                  {text(locale, "Name", "名称")}
                </span>
                <Input
                  className="rounded-md border border-border bg-background text-section-title font-semibold shadow-none hover:border-foreground focus-visible:outline-primary"
                  placeholder={text(
                    locale,
                    "Give the folder a name",
                    "为收藏夹命名",
                  )}
                  autoFocus
                  required
                  maxLength={60}
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              <div className="grid gap-1.5">
                <label htmlFor={tagInputId}>
                  {text(locale, "Your tags", "自定义标签")}
                </label>
                <div className="flex items-center gap-2 [&_input]:min-w-0 [&_input]:[flex:1]">
                  <Input
                    className="rounded-md border border-border bg-background px-3 shadow-none hover:border-foreground focus-visible:outline-primary"
                    id={tagInputId}
                    aria-describedby={tagHelpId}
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
                <small
                  id={tagHelpId}
                  className="text-meta text-muted-foreground"
                >
                  {text(
                    locale,
                    "Up to 12 tags, 24 characters each.",
                    "最多 12 个标签，每个不超过 24 字符。",
                  )}
                </small>
              </div>
            </div>
            <details className="my-3 border-y border-border py-2 [&_a]:text-meta [&_a]:text-primary [&_button]:min-h-9 [&_button]:cursor-pointer [&_button]:px-1.5 [&_button]:text-meta [&_button]:text-muted-foreground [&_button:hover]:bg-muted [&_button[aria-pressed=true]]:bg-accent [&_button[aria-pressed=true]]:font-semibold [&_button[aria-pressed=true]]:text-primary [&_h3]:mt-3 [&_h3]:text-meta [&_h3]:font-semibold [&_p]:text-meta [&_p]:text-muted-foreground">
              <summary className="cursor-pointer py-1.5 text-control font-medium">
                {text(locale, "Browse suggested tags", "浏览推荐标签")}
              </summary>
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
            </details>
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
            <div className="bottom-0 mt-3.5 flex flex-wrap items-center gap-2 border-t border-border bg-card py-2 [@media(min-height:32rem)]:sticky">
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
