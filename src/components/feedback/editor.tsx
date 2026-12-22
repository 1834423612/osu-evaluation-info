"use client";
import { Checkbox } from "@/components/ui/checkbox";
import { requestConfirmation } from "@/components/ui/confirmation";
import { PublicationNotice } from "@/components/user-data/publication-notice";
import { publicationFetch } from "../../lib/user-data/publication-fetch.ts";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { FeedbackDialog, TopicPicker } from "./topics";
import { Input, Textarea } from "@/components/ui/input";
import {
  CheckCircle2,
  Copy,
  Pencil,
  Mail,
  LockKeyhole,
  SquareDashed,
  MapPin,
  Minus,
  Send,
  Trash2,
} from "@/components/ui/icons";
import { StateNotice } from "@/components/ui/workspace-panel";
import { DialogContentLayer } from "@/components/ui/dialog-layer";
import { useDraftGuard } from "@/components/forms/draft-guard";
import { usePreferences } from "@/hooks/use-preferences";
import { browserUuid } from "@/lib/uuid";
import {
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

export type InitialReport = {
  target?: FeedbackTarget;
  issue?: boolean;
  route: string;
};
function Reference({ id, zh }: { id: string; zh: boolean }) {
  const [copy, setCopy] = useState<"ready" | "copied" | "manual">("ready");
  async function copyReference() {
    try {
      await navigator.clipboard.writeText(id);
      setCopy("copied");
    } catch {
      setCopy("manual");
    }
  }
  return (
    <div className="max-w-full min-w-0 text-[#506581]" data-telemetry-private>
      {zh ? "反馈编号" : "Reference"}
      <code className="mt-1 block border-y border-dashed border-blue-200 py-3 font-medium wrap-anywhere text-[#174c9e] select-all">
        {id}
      </code>
      <Button
        type="button"
        variant="ghost"
        className="mt-1 min-h-11 text-[#174c9e] hover:bg-blue-50 hover:text-[#11396f]"
        onClick={copyReference}
      >
        {copy === "copied" ? <CheckCircle2 /> : <Copy />}
        {copy === "copied"
          ? zh
            ? "编号已复制"
            : "Reference copied"
          : zh
            ? "复制反馈编号"
            : "Copy reference"}
      </Button>
      {copy === "manual" && (
        <p className="text-meta text-pretty">
          {zh
            ? "请选中上方编号，手动复制。"
            : "Select the reference above to copy it manually."}
        </p>
      )}
    </div>
  );
}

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
  const dismiss = async () => {
    if (
      !busy &&
      (!dirty ||
        (await requestConfirmation(
          zh ? "放弃尚未提交的反馈？" : "Discard your unsent feedback?",
        )))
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
      const response = await publicationFetch("/api/feedback", {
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

  const question = {
    feature: zh ? "你希望增加什么功能？" : "What would you like to do?",
    correction: zh ? "哪项数据需要修改？" : "What needs correcting?",
    report: zh ? "举报原因" : "Reason for reporting",
    bug: zh ? "发生了什么？" : "What happened?",
    other: zh ? "想告诉我们什么？" : "What would you like to share?",
  }[category];
  const placeholder = {
    feature: zh
      ? "描述你想完成的事，或目前操作中不方便的地方。"
      : "Describe your goal and what gets in the way today.",
    correction: zh
      ? "请写明原信息、建议修改和参考来源。"
      : "Include the original information, your correction and the source.",
    report: zh
      ? "说明你认为该内容存在的问题。"
      : "Explain why you think this content needs review.",
    bug: zh
      ? "你做了什么？原本期待看到什么？"
      : "What were you doing and what did you expect?",
    other: zh ? "写下你的意见或建议…" : "Write your feedback here…",
  }[category];
  const form = receipt ? (
    <div
      className={`flex ${inline ? "min-h-72 md:min-h-[32rem]" : "min-h-56"} flex-col items-center justify-center gap-4 px-3 py-7 text-center text-control text-[#11294d]`}
      role="status"
      data-feedback-receipt
    >
      <CheckCircle2 size={50} className="text-teal-600" />
      <strong className="text-section-title">
        {zh ? "反馈已收到" : "Feedback received"}
      </strong>
      <Reference id={receipt} zh={zh} />
      <Button
        className="min-h-11 bg-[#1959ca] hover:bg-[#1144a1]"
        onClick={close}
      >
        {inline ? (zh ? "再写一条" : "Send another") : zh ? "完成" : "Done"}
      </Button>
    </div>
  ) : (
    <form
      onSubmit={send}
      data-feedback-ui
      data-feedback-editor
      data-telemetry-private
      className="rr-block min-w-0 text-control text-[#10274b]"
    >
      <fieldset
        className={`grid min-w-0 ${inline ? "gap-4 sm:gap-5" : "gap-3 sm:gap-4"}`}
        disabled={busy}
      >
        {target && (
          <div className="flex min-w-0 items-start gap-2 border-l-[3px] border-[#11b4c1] bg-[#edf9fa] px-3 py-2 text-[#124757]">
            <MapPin className="mt-0.5 shrink-0" size={16} />
            <span className="wrap-anywhere">{target.label}</span>
          </div>
        )}
        {inline && (
          <h2 className="-mb-1 text-section-title font-semibold sm:flex sm:min-h-9 sm:items-center">
            {zh ? "反馈类型" : "Choose a topic"}
          </h2>
        )}
        <TopicPicker value={category} onChange={setCategory} />
        <div className="min-w-0">
          <label className="grid min-w-0 gap-2">
            <span className="flex items-center gap-2 text-card-title font-semibold">
              <Pencil size={16} className="shrink-0 text-[#1959ca]" />
              {question}
            </span>
            <Textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={inline ? 5 : 3}
              maxLength={6000}
              required
              placeholder={placeholder}
              className="resize-y rounded-none border-x-0 border-t-0 border-b border-[#627faa] bg-[#f4f8ff] bg-[repeating-linear-gradient(transparent,transparent_27px,#dae5f5_27px,#dae5f5_28px)] bg-local px-3 py-0 leading-7! text-[#162b4f] placeholder:text-[#546a87] focus:border-blue-700 focus-visible:outline-blue-600/55 max-sm:py-0"
            />
          </label>
          <div className="mt-2 flex min-w-0 items-start justify-between gap-3 text-meta text-slate-600">
            <span>
              {zh
                ? "请勿填写密码、学号等私人信息。"
                : "Omit passwords and student IDs."}
            </span>
            <span aria-hidden="true" className="shrink-0 tabular-nums">
              {message.length} / 6000
            </span>
          </div>
        </div>
        {marks.map((mark, i) => (
          <div
            key={i}
            className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 border-t border-dashed border-blue-200 pt-3"
          >
            <MarkPreview mark={mark} index={i} />
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              className="text-slate-500 hover:text-destructive max-sm:size-11"
              aria-label={(zh ? "移除标注 " : "Remove annotation ") + (i + 1)}
              onClick={() => setMarks(marks.filter((_, n) => n !== i))}
            >
              <Trash2 />
            </Button>
            <label className="col-span-full grid min-w-0 gap-1.5">
              <span className="text-meta font-medium text-[#165861]">
                {zh ? "标注说明" : "Annotation"} {i + 1}
              </span>
              <Textarea
                autoFocus={i === marks.length - 1}
                rows={2}
                value={mark.detail}
                maxLength={1500}
                required
                placeholder={
                  zh ? "补充这里的具体问题…" : "Describe this part of the page…"
                }
                className="rounded-none border-0 border-l-[3px] border-[#167c84] bg-cyan-50/60 focus-visible:outline-blue-500"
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
          <div className="flex min-w-0 items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              type="button"
              className="rounded-lg bg-[#e4f8f9] text-[#00666f] hover:bg-[#c7f2f5] hover:text-[#01515b] max-sm:min-h-11"
              disabled={marks.length >= maxAnnotations}
              onClick={() => setMode("pick")}
            >
              <SquareDashed />
              {zh ? "标注元素" : "Mark an element"}
            </Button>
            <span className="min-w-0 text-meta text-pretty text-slate-600">
              {zh ? "仅记录布局，最多 12 处" : "Layout only, up to 12 marks"}
            </span>
          </div>
        )}
        <label className="grid min-w-0 gap-1">
          <span className="font-medium">
            {zh ? "联系方式" : "Contact for follow-up"}{" "}
            <span className="text-meta font-normal text-slate-500">
              {zh ? "（选填）" : "(optional)"}
            </span>
          </span>
          <span className="flex min-h-11 min-w-0 cursor-text items-center gap-2 border-b border-[#627faa] bg-[#f4f8ff] px-3 text-[#486691] focus-within:border-blue-700 focus-within:text-blue-700 focus-within:ring-2 focus-within:ring-blue-600/40">
            <Mail size={18} className="shrink-0" />
            <Input
              type="text"
              autoComplete="off"
              maxLength={240}
              value={contact}
              placeholder={
                zh ? "邮箱或其他联系方式" : "Email or another way to reach you"
              }
              className="rounded-none border-0 bg-transparent px-0 text-[#142e56] placeholder:text-slate-600 focus-visible:outline-none max-sm:px-0"
              onChange={(e) => setContact(e.target.value)}
            />
          </span>
        </label>
        <div className="grid min-w-0 gap-1.5">
          <label className="flex cursor-pointer items-start gap-2 font-medium">
            <Checkbox
              checked={attach}
              onCheckedChange={(checked) => {
                if (checked && !diagnostics)
                  setDiagnostics(feedbackDiagnostics());
                setAttach(checked);
              }}
              className="mt-0.5 size-[18px] shrink-0"
            />
            <span>
              {zh
                ? "附加浏览器诊断和最近的错误日志"
                : "Attach browser details and recent logs"}
            </span>
          </label>
          <span className="pl-[26px] text-meta text-pretty text-[#53647c]">
            {zh
              ? "勾选后才会附加环境信息、可用 IP、最近 10 分钟的警告与错误和可用的 Umami 标识。"
              : "Only if selected, include your environment, available IP and Umami IDs, and the last 10 minutes of warnings and errors."}
          </span>
          <details
            data-feedback-attachment
            data-attached={attach ? "true" : "false"}
            className="min-w-0 bg-[#f4f8ff] text-meta"
            onToggle={(e) => {
              if (e.currentTarget.open && !diagnostics)
                setDiagnostics(feedbackDiagnostics());
            }}
          >
            <summary className="cursor-pointer px-3 py-3 font-medium text-[#1659be] hover:bg-blue-100/60">
              {zh ? "预览客户端数据" : "Preview client data"}{" "}
              <span
                className={
                  attach
                    ? "inline-flex gap-1 align-middle text-[#00675e]"
                    : "inline-block text-[#53647c]"
                }
              >
                {attach && <CheckCircle2 size={15} />}
                {attach
                  ? zh
                    ? "将随反馈发送"
                    : "Will be sent"
                  : zh
                    ? "未附加"
                    : "Not attached"}
              </span>
            </summary>
            {diagnostics && (
              <>
                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 pb-2 text-[#3a5478]">
                  <span className="font-medium">
                    {zh
                      ? `${diagnostics.logs.length} 条日志`
                      : `${diagnostics.logs.length} log ${diagnostics.logs.length === 1 ? "entry" : "entries"}`}
                  </span>
                  <span className="wrap-anywhere">
                    {diagnostics.languages[0]} · {diagnostics.timeZone}
                  </span>
                  {diagnostics.umami && <span>Umami</span>}
                </p>
                <pre
                  tabIndex={0}
                  aria-label={zh ? "诊断预览" : "Diagnostic preview"}
                  className="max-h-48 overflow-auto border-l-4 border-teal-400 bg-[#10274d] p-3 wrap-anywhere whitespace-pre-wrap text-[#d6f2fa]"
                >
                  {JSON.stringify(diagnostics, null, 2)}
                </pre>
              </>
            )}
          </details>
        </div>
        <PublicationNotice locale={zh ? "zh" : "en"} />
        {error && <StateNotice tone="error">{error}</StateNotice>}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-dashed border-slate-300 pt-3 sm:pt-4">
          <span
            className={`mr-auto flex items-center gap-1.5 text-meta text-pretty text-[#506581] ${inline ? "min-w-24 flex-1" : "max-sm:w-full"}`}
          >
            <LockKeyhole className="shrink-0 text-[#136ba1]" size={15} />
            {zh ? "仅管理员可见，保留 30 天" : "Admins only · Kept for 30 days"}
          </span>
          {!inline && (
            <Button
              type="button"
              variant="ghost"
              className="rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 max-sm:min-h-11"
              onClick={() => setMode("minimized")}
            >
              <Minus />
              {zh ? "收起" : "Minimize"}
            </Button>
          )}
          <Button
            type="submit"
            className="group rounded-lg bg-[#1157d5] shadow-[0_2px_5px_rgb(9_59_150/0.16)] transition-[background-color,transform] hover:bg-[#1049b5] active:scale-[.96] disabled:bg-[#30599c] disabled:opacity-90 disabled:shadow-none has-[>svg]:px-4 motion-reduce:transition-none max-sm:min-h-11 max-sm:has-[>svg]:px-3"
            disabled={
              busy || !message.trim() || marks.some((m) => !m.detail.trim())
            }
          >
            {busy
              ? zh
                ? "提交中…"
                : "Sending…"
              : zh
                ? "提交反馈"
                : "Send feedback"}
            <Send className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transition-none" />
          </Button>
        </div>
      </fieldset>
    </form>
  );
  if (inline) return form;
  return (
    <DialogContentLayer.Provider value={8506}>
      <FeedbackDialog
        title={zh ? "网站反馈" : "Site feedback"}
        description={
          zh
            ? "提交问题、纠错或功能建议。"
            : "Report an issue, correction or idea."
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
      </FeedbackDialog>
    </DialogContentLayer.Provider>
  );
}
