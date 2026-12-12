import { useRef, useState } from "react";
import { CollectionIconPicker } from "@/components/saved/collection-icon-picker";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { Input, Textarea } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { StateNotice } from "@/components/ui/workspace-panel";
import { text, type Locale } from "@/lib/i18n";
import { safeImage } from "@/lib/lists/editor";
import type { ListContent } from "@/lib/lists/model";
import { Cover, RichText } from "./shared";

type Appearance = ListContent["cover"];
export const initialCover = {
  kind: "icon",
  icon: "lucide:book-open",
  background: "#ba0c2f",
  color: "#ffffff",
} as const;

export function CoverPicker({
  locale,
  value,
  change,
  close,
}: {
  locale: Locale;
  value: Appearance;
  change: (cover: Appearance) => void;
  close: () => void;
}) {
  const [kind, setKind] = useState(value.kind);
  const [icon, setIcon] = useState(
    value.kind === "icon" ? value : initialCover,
  );
  const [url, setUrl] = useState(value.kind === "url" ? value.url : "");
  const valid = kind === "icon" || safeImage(url);
  const result: Appearance =
    kind === "icon" ? icon : { kind: "url", url: url.trim() };
  return (
    <WorkspaceDialog
      open
      onOpenChange={(next) => {
        if (!next) close();
      }}
      title={text(locale, "List cover", "课单封面")}
      description={text(
        locale,
        "Choose a library icon or use an HTTPS image.",
        "选择图标或使用 HTTPS 图片。",
      )}
      closeLabel={text(locale, "Close", "关闭")}
      dirty={JSON.stringify(value) !== JSON.stringify(result)}
      detectFormChanges={false}
    >
      <div className="flex flex-wrap items-center gap-4">
        <Cover value={result} />
        <ToggleGroup
          aria-label={text(locale, "Cover type", "封面类型")}
          type="single"
          value={kind}
          onValueChange={(next) => {
            if (next === "url" || next === "icon") setKind(next);
          }}
        >
          <ToggleGroupItem value="icon">Iconify</ToggleGroupItem>
          <ToggleGroupItem value="url">
            {text(locale, "Image URL", "图片链接")}
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      {kind === "icon" ? (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
            {(["background", "color"] as const).map((key) => (
              <label
                key={key}
                className="inline-flex cursor-pointer items-center gap-2 text-control"
              >
                <input
                  type="color"
                  className="size-9 cursor-pointer rounded-md border border-border bg-card p-1"
                  value={icon[key]}
                  onChange={(e) =>
                    setIcon({ ...icon, [key]: e.currentTarget.value })
                  }
                />
                {key === "color"
                  ? text(locale, "Icon color", "图标颜色")
                  : text(locale, "Background", "背景颜色")}
              </label>
            ))}
          </div>
          <CollectionIconPicker
            locale={locale}
            value={icon.icon}
            onChange={(item) => setIcon({ ...icon, icon: item })}
          />
        </>
      ) : (
        <label className="mt-4 grid gap-2 text-control">
          {text(locale, "Image URL", "图片链接")}
          <Input
            type="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            maxLength={2048}
            placeholder="https://…"
            aria-invalid={!valid}
          />
          <span className="text-meta text-muted-foreground">
            {text(
              locale,
              "The image host receives a request from each viewer.",
              "每位读者的浏览器会向图片网站发送请求。",
            )}
          </span>
        </label>
      )}
      {!valid && url && (
        <StateNotice tone="error">
          {text(
            locale,
            "Use a public HTTPS URL without credentials.",
            "请使用不含登录信息的公共 HTTPS 网址。",
          )}
        </StateNotice>
      )}
      <Button
        disabled={!valid}
        onClick={() => {
          change(result);
          close();
        }}
      >
        {text(locale, "Use cover", "使用封面")}
      </Button>
    </WorkspaceDialog>
  );
}

export function DescriptionField({
  locale,
  value,
  change,
}: {
  locale: Locale;
  value: string;
  change: (value: string) => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);
  function format(mark: string) {
    const input = field.current;
    if (!input) return;
    const start = input.selectionStart,
      end = input.selectionEnd;
    const prefix =
      mark === "-"
        ? start && value[start - 1] !== "\n"
          ? "\n- "
          : "- "
        : mark;
    const body = value.slice(start, end) || text(locale, "Text", "文字");
    const next =
      value.slice(0, start) +
      prefix +
      body +
      (mark === "-" ? "" : mark) +
      value.slice(end);
    if (next.length > 4000) return;
    change(next);
    input.focus();
    requestAnimationFrame(() =>
      input.setSelectionRange(
        start + prefix.length,
        start + prefix.length + body.length,
      ),
    );
  }
  return (
    <div className="mt-4">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <label className="text-control" htmlFor="list-description">
          {text(locale, "Description", "简介")}
        </label>
        <div className="flex gap-1">
          {[
            ["**", "lucide:bold", text(locale, "Bold", "粗体")],
            ["*", "lucide:italic", text(locale, "Italic", "斜体")],
            ["-", "lucide:list", text(locale, "Bullet", "项目符号")],
          ].map(([mark, icon, label]) => (
            <Button
              key={mark}
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={preview || value.length >= 3995}
              title={label}
              aria-label={label}
              onClick={() => format(mark)}
            >
              {mark === "**" ? (
                <strong>B</strong>
              ) : mark === "*" ? (
                <em>I</em>
              ) : (
                <Iconify iconify={icon} />
              )}
            </Button>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={preview}
            onClick={() => setPreview(!preview)}
          >
            {preview
              ? text(locale, "Write", "编辑")
              : text(locale, "Preview", "预览")}
          </Button>
        </div>
      </div>
      {preview ? (
        <div className="min-h-28 rounded-lg border border-border p-3">
          <RichText value={value} />
        </div>
      ) : (
        <Textarea
          id="list-description"
          ref={field}
          rows={4}
          maxLength={4000}
          value={value}
          onChange={(e) => change(e.target.value)}
          placeholder={text(
            locale,
            "Who is this for? What should they know?",
            "适合哪些同学？选课时有哪些注意事项？",
          )}
        />
      )}
    </div>
  );
}
