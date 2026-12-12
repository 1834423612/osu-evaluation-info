"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Input, Textarea } from "@/components/ui/input";
import {
  CheckCircle2,
  MapPin,
  Minus,
  Send,
  Trash2,
} from "@/components/ui/icons";
import { StateNotice } from "@/components/ui/workspace-panel";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { DialogContentLayer } from "@/components/ui/dialog-layer";
import { useDraftGuard } from "@/components/forms/draft-guard";
import { usePreferences } from "@/hooks/use-preferences";
import { browserUuid } from "@/lib/uuid";
import {
  categories,
  approvedDiagnostics,
  feedbackSchema,
  maxAnnotations,
  safeRoute,
  type Annotation,
  type DiagnosticPreview,
  type Feedback,
  type FeedbackTarget,
} from "@/lib/feedback/protocol";
import { feedbackDiagnostics } from "@/lib/feedback/browser";
import { ElementPicker, MarkPreview } from "./marks";
import { Launcher } from "./launcher";
import { categoryLabel } from "./labels";

export type InitialReport = {
  target?: FeedbackTarget;
  issue?: boolean;
  route: string;
};
export function FeedbackEditor({
  initial,
  close,
  inline = false,
}: {
  initial: InitialReport;
  close: () => void;
  inline?: boolean;
}) {
  const zh = usePreferences().locale === "zh";
  const target = initial.target;
  const first: Feedback["category"] = initial.issue
    ? "bug"
    : target?.kind === "comment"
      ? "report"
      : target
        ? "correction"
        : "other";
  const [category, setCategory] = useState<Feedback["category"]>(first),
    [message, setMessage] = useState(""),
    [contact, setContact] = useState("");
  const [marks, setMarks] = useState<Annotation[]>([]),
    [mode, setMode] = useState<"edit" | "pick" | "minimized">("edit");
  const [attach, setAttach] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticPreview | undefined>(
    () => (initial.issue ? feedbackDiagnostics() : undefined),
  );
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [receipt, setReceipt] = useState("");
  const previous = useRef<{ key: string; id: string } | null>(null);
  const dirty =
    !receipt &&
    Boolean(message || contact || marks.length || category !== first || busy);
  useDraftGuard(dirty);
  useEffect(() => {
    if (mode !== "minimized") return;
    const resume = () => {
      setMode("edit");
      setError(
        zh
          ? "已恢复上一条反馈。请先提交或关闭这条反馈，再反馈其他内容。"
          : "Your previous draft is open. Send or close it before starting another report.",
      );
    };
    window.addEventListener("waho:open-feedback", resume);
    return () => window.removeEventListener("waho:open-feedback", resume);
  }, [mode, zh]);
  const select = useCallback((mark: Annotation | null) => {
    if (mark)
      setMarks((old) => (old.length < maxAnnotations ? [...old, mark] : old));
    setMode("edit");
  }, []);
  const dismiss = () => {
    if (
      !busy &&
      (!dirty ||
        window.confirm(
          zh ? "放弃尚未提交的反馈？" : "Discard your unsent feedback?",
        ))
    )
      close();
  };
  async function send(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const data = {
        category,
        message: message.trim(),
        target,
        contact: contact.trim() || undefined,
        annotations: marks,
        route: initial.route || safeRoute(location.pathname),
        diagnostics: approvedDiagnostics(diagnostics, attach),
      };
      const key = JSON.stringify(data);
      if (previous.current?.key !== key)
        previous.current = { key, id: browserUuid() };
      const parsed = feedbackSchema.safeParse({
        ...data,
        id: previous.current.id,
      });
      if (!parsed.success) {
        setError(
          zh
            ? "请检查反馈内容和每条标注，也可以取消附加诊断后重试。"
            : "Check your description and each annotation, or try without diagnostics.",
        );
        return;
      }
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(parsed.data),
        signal: AbortSignal.timeout(20_000),
      });
      if (response.status === 429) {
        setError(
          zh
            ? "提交过于频繁，请稍后再试。"
            : "Too many reports. Please try again later.",
        );
        return;
      }
      if (response.status === 409) {
        previous.current = null;
        setError(
          zh
            ? "上次提交无法确认，请检查后重试。"
            : "We couldn’t confirm the last submission. Review and retry.",
        );
        return;
      }
      if (!response.ok || (await response.json()).id !== parsed.data.id)
        throw new Error();
      setReceipt(parsed.data.id);
    } catch {
      setError(
        zh
          ? "提交失败，内容已保留，请重试。"
          : "Couldn’t send. Your draft is still here. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (mode === "minimized")
    return <Launcher draft onOpen={() => setMode("edit")} />;
  if (mode === "pick" && !inline) return <ElementPicker onSelect={select} />;
  const form = receipt ? (
    <div
      className="grid gap-3 text-control"
      role="status"
      data-feedback-receipt
    >
      <CheckCircle2 className="text-primary" size={32} />
      <strong>{zh ? "反馈已收到" : "Feedback received"}</strong>
      <span className="wrap-anywhere text-muted-foreground">
        {zh ? "反馈编号" : "Reference"} {receipt}
      </span>
      <Button onClick={close}>
        {inline ? (zh ? "再写一条" : "Send another") : zh ? "完成" : "Done"}
      </Button>
    </div>
  ) : (
    <form
      onSubmit={send}
      data-feedback-ui
      data-feedback-editor
      data-telemetry-private
      className="rr-block min-w-0 text-control"
    >
      <fieldset className="grid min-w-0 gap-4" disabled={busy}>
        {target && (
          <div className="rounded-md bg-muted px-3 py-2 wrap-anywhere">
            <span className="block text-meta text-muted-foreground">
              {zh ? "反馈对象" : "About"}
            </span>
            {target.label}
          </div>
        )}
        <div className="grid gap-1.5">
          <span>{zh ? "反馈类型" : "Category"}</span>
          <ChoiceSelect
            aria-label={zh ? "反馈类型" : "Category"}
            value={category}
            onValueChange={(value) =>
              setCategory(value as Feedback["category"])
            }
            className="w-full justify-between"
          >
            {categories.map((value) => (
              <option key={value} value={value}>
                {categoryLabel(value, zh)}
              </option>
            ))}
          </ChoiceSelect>
        </div>
        <label className="grid gap-1.5">
          {category === "feature"
            ? zh
              ? "你希望增加什么功能？"
              : "What would you like to do?"
            : category === "correction"
              ? zh
                ? "哪项数据需要修改？"
                : "What needs correcting?"
              : category === "report"
                ? zh
                  ? "举报原因"
                  : "Reason for reporting"
                : zh
                  ? "发生了什么？"
                  : "What happened?"}
          <Textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={6000}
            required
            rows={inline ? 6 : 4}
            placeholder={
              category === "correction"
                ? zh
                  ? "原信息、建议修改和参考来源"
                  : "Current information, correction and source"
                : zh
                  ? "请勿填写密码、学号等个人信息"
                  : "Leave out passwords, student IDs and other private details."
            }
          />
        </label>
        {marks.map((mark, i) => (
          <div key={i} className="grid gap-2 border-t border-border pt-3">
            <div className="flex justify-between gap-1">
              <MarkPreview mark={mark} index={i} />
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={(zh ? "移除标注 " : "Remove annotation ") + (i + 1)}
                onClick={() => setMarks(marks.filter((_, n) => n !== i))}
              >
                <Trash2 />
              </Button>
            </div>
            <label className="grid gap-1.5">
              {zh ? "标注说明" : "Annotation"} {i + 1}
              <Textarea
                autoFocus={i === marks.length - 1}
                rows={2}
                value={mark.detail}
                maxLength={1500}
                required
                onChange={(e) =>
                  setMarks(
                    marks.map((v, n) =>
                      i === n ? { ...v, detail: e.target.value } : v,
                    ),
                  )
                }
              />
            </label>
          </div>
        ))}
        {!inline && (
          <div className="grid gap-1.5">
            <Button
              variant="outline"
              className="justify-self-start"
              type="button"
              disabled={marks.length >= maxAnnotations}
              onClick={() => setMode("pick")}
            >
              <MapPin />
              {zh ? "标注元素" : "Mark an element"}
            </Button>
            <span className="text-meta text-muted-foreground">
              {zh
                ? "仅记录布局和选中位置，最多 12 处。"
                : "Save layout and position only, up to 12 marks."}
            </span>
          </div>
        )}
        <label className="grid gap-1.5">
          {zh
            ? "联系方式（选填，方便回复）"
            : "Contact for follow-up (optional)"}
          <Input
            type="text"
            autoComplete="off"
            maxLength={240}
            value={contact}
            placeholder={
              zh ? "邮箱或其他联系方式" : "Email or another way to reach you"
            }
            onChange={(e) => setContact(e.target.value)}
          />
        </label>
        <div className="grid gap-1.5">
          <label className="flex cursor-pointer items-start gap-2">
            <input
              type="checkbox"
              checked={attach}
              onChange={(e) => {
                if (e.target.checked && !diagnostics)
                  setDiagnostics(feedbackDiagnostics());
                setAttach(e.target.checked);
              }}
              className="mt-0.5 size-4 shrink-0 accent-primary"
            />
            <span>
              {zh
                ? "附加浏览器诊断和最近的错误日志"
                : "Attach browser details and recent logs"}
            </span>
          </label>
          <span className="text-meta text-muted-foreground">
            {zh
              ? "勾选后才会附加环境信息、可用 IP、最近 10 分钟的警告与错误和可用的 Umami 标识。反馈仅供管理员查看，保留 30 天。"
              : "Check to include environment, available IP, recent warnings and errors (10 minutes), and available Umami IDs. Reports are visible to admins for 30 days."}
          </span>
          {diagnostics && (
            <details className="min-w-0 text-meta">
              <summary className="cursor-pointer text-primary">
                {zh ? "预览客户端数据" : "Preview client data"} (
                {diagnostics.logs.length})
              </summary>
              <pre className="mt-2 max-h-48 overflow-auto rounded-md bg-muted p-3 wrap-anywhere whitespace-pre-wrap">
                {JSON.stringify(diagnostics, null, 2)}
              </pre>
            </details>
          )}
        </div>
        {error && <StateNotice tone="error">{error}</StateNotice>}
        <div className="flex flex-wrap justify-end gap-2 max-sm:pb-8">
          {!inline && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setMode("minimized")}
            >
              <Minus />
              {zh ? "收起" : "Minimize"}
            </Button>
          )}
          <Button
            type="submit"
            disabled={
              busy || !message.trim() || marks.some((m) => !m.detail.trim())
            }
          >
            <Send />
            {busy
              ? zh
                ? "提交中…"
                : "Sending…"
              : zh
                ? "提交反馈"
                : "Send feedback"}
          </Button>
        </div>
      </fieldset>
    </form>
  );
  if (inline) return form;
  return (
    <DialogContentLayer.Provider value={8506}>
      <WorkspaceDialog
        title={zh ? "网站反馈" : "Site feedback"}
        description={
          zh
            ? "可提交问题、纠错或功能建议。"
            : "Report an issue, suggest a correction or request a feature."
        }
        closeLabel={zh ? "关闭" : "Close"}
        open
        onOpenChange={(open) => {
          if (!open) dismiss();
        }}
        guard={false}
        detectFormChanges={false}
      >
        {form}
      </WorkspaceDialog>
    </DialogContentLayer.Provider>
  );
}
