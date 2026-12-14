import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { text, type Locale } from "@/lib/i18n";
import { changeHeading, comparisonValue } from "./compare";
import type { ListDetail, MergePreview } from "@/lib/lists/model";
import { failure, postList } from "./client";
import { Problem } from "./shared";

export function Proposal({
  row,
  locale,
  close,
  sent,
}: {
  row: ListDetail;
  locale: Locale;
  close: () => void;
  sent: () => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<MergePreview>();
  const stale = error === "conflict" || error === "not_found";
  const sourceId = row.parent?.id;
  useEffect(() => {
    let active = true;
    if (sourceId)
      postList({ action: "preview", outgoing: true, id: row.id, sourceId })
        .then((result) => {
          if (!active) return;
          if (
            result.version !== row.version ||
            result.sourceVersion !== row.parent?.version
          )
            setError("conflict");
          else if (!result.changes.length) setError("no_changes");
          else setPreview(result);
        })
        .catch((e) => {
          if (active) setError(failure(e));
        });
    return () => {
      active = false;
    };
  }, [row.id, row.version, row.parent?.version, sourceId]);
  async function send() {
    if (busy || !preview || stale) return;
    setBusy(true);
    setError("");
    try {
      await postList({
        action: "propose",
        id: row.id,
        version: row.version,
        parentVersion: preview.sourceVersion,
        message,
      });
      sent();
    } catch (e) {
      setError(failure(e));
      setBusy(false);
    }
  }
  return (
    <WorkspaceDialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
      title={t("Propose changes", "提交改进")}
      description={t(
        "Only the original creator can review and merge your proposal.",
        "由原课单作者审核并决定是否合并。",
      )}
      dirty={!!message.trim()}
      detectFormChanges={false}
      closeLabel={t("Close", "关闭")}
      className="rounded-xl bg-[#fffdf8]"
    >
      <p className="mb-4 border-y border-[#ded7ce] py-3 text-control font-semibold wrap-anywhere">
        {row.title} v{row.version} → {row.parent?.title} v{row.parent?.version}
      </p>
      {!preview && !error && (
        <p role="status">{t("Comparing changes…", "正在比较改动…")}</p>
      )}
      {preview && (
        <div className="mb-4 text-control">
          <h3 className="font-semibold">
            {t("Proposed changes", "拟提交的改动")} ({preview.changes.length})
          </h3>
          <div className="max-h-56 divide-y divide-[#ded7ce] overflow-auto">
            {preview.changes.map((change) => {
              const { group, course, section, field } = changeHeading(
                row,
                change,
                locale,
              );
              return (
                <details key={change.key} className="py-2 wrap-anywhere">
                  <summary className="cursor-pointer">
                    {[group, course, section, field]
                      .filter(Boolean)
                      .join(" · ")}{" "}
                    {change.conflict && (
                      <b className="text-meta text-[#914c12]">
                        {t("Conflict", "冲突")}
                      </b>
                    )}
                  </summary>
                  <p className="mt-1 bg-[#efeaf8] p-2 whitespace-pre-wrap">
                    {t("Original", "原课单")} ·{" "}
                    {comparisonValue(change, "ours", locale)}
                  </p>
                  <p className="bg-[#def3e8] p-2 whitespace-pre-wrap">
                    {t("Your copy", "你的副本")} ·{" "}
                    {comparisonValue(change, "theirs", locale)}
                  </p>
                </details>
              );
            })}
          </div>
        </div>
      )}
      <label className="text-control font-semibold">
        {t("What changed and why? (optional)", "改动内容和原因（选填）")}
        <textarea
          disabled={busy}
          className="mt-2 block w-full rounded-md border border-[#cbbec9] bg-white p-3 text-body font-normal"
          rows={4}
          maxLength={400}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </label>
      <p className="mt-2 text-meta text-muted-foreground">
        {t(
          "During review, your copy stays available by public link only.",
          "审核期间，副本仍可通过公开链接访问，不列在独立衍生课单中。",
        )}
      </p>
      {error && <Problem locale={locale} code={error} />}
      <div className="mt-4 flex justify-end gap-2">
        {stale && (
          <Button variant="outline" onClick={close}>
            {t("Return to latest list", "返回最新课单")}
          </Button>
        )}
        <Button
          disabled={busy || !preview || stale}
          onClick={() => void send()}
        >
          {t("Send proposal", "发送提议")}
        </Button>
      </div>
    </WorkspaceDialog>
  );
}
