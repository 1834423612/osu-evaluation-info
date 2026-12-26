"use client";
import { archiveFilename } from "@/lib/timetable/export-name";
import { Input } from "@/components/ui/input";

import { useRef, useState, useSyncExternalStore } from "react";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { authClient } from "@/lib/auth/client";
import { browserUuid } from "@/lib/uuid";
import { text, type Locale } from "@/lib/i18n";
import { emptyPlan } from "@/lib/planning/model";
import { copyPathway } from "@/lib/lists/course-selections";
import {
  planningScope,
  subscribePlanningScope,
  updatePlanningLocal,
} from "@/lib/planning/client-sync";
import {
  type PathwayTerm,
  type Pathway,
  type Variant,
} from "@/lib/lists/pathway-schedule";
import { pathwayDocument } from "@/lib/lists/pathway-document";

type Props = {
  data: Pathway;
  variant: Variant;
  terms: PathwayTerm[];
  locale: Locale;
  comparing: boolean;
  blocked: boolean;
};
export function PathwayActions(props: Props) {
  const account = useSyncExternalStore(
    subscribePlanningScope,
    planningScope,
    () => null,
  );
  return (
    <Actions
      {...props}
      account={account}
      key={JSON.stringify([
        account,
        props.variant.id,
        props.data.target,
        props.terms.flatMap((t) => t.items.map((i) => i.code)),
      ])}
    />
  );
}

function Actions({
  data,
  variant,
  terms,
  locale,
  account,
  comparing,
  blocked,
}: Props & { account: string | null }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const lock = useRef(false);
  const { data: session, isPending } = authClient.useSession();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState(false);
  const base = t(data.title, data.titleZh).trim();
  const name = t(variant.title, variant.titleZh).trim();
  const title =
    !name || base === name || base.endsWith(" · " + name)
      ? base
      : base + " · " + name;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(title.slice(0, 60));
  async function save() {
    if (
      blocked ||
      lock.current ||
      isPending ||
      saved ||
      (session?.user.id ?? null) !== account ||
      account !== planningScope()
    )
      return;
    lock.current = true;
    setBusy(true);
    setError(false);
    try {
      const key = browserUuid();
      await updatePlanningLocal(account, (current) => {
        if (account !== planningScope()) throw Error("account_changed");
        return copyPathway(
          current ?? emptyPlan(),
          terms,
          draft.trim() || title,
          data.target?.campus,
          key,
          browserUuid,
        );
      });
      setSaved(key);
      setOpen(false);
    } catch {
      setError(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function download() {
    const payload = pathwayDocument(data, variant, terms, title);
    const { code } = data;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      }),
    );
    a.download = archiveFilename(code + "-" + variant.id + ".json");
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <div className="col-start-2 row-start-1 pt-1 sm:row-start-2 sm:pt-0">
      <div className="flex flex-wrap justify-end gap-1.5">
        {saved ? (
          <Button asChild size="sm" className="h-9 px-3 text-meta">
            <a
              href={"/planning?plan=" + saved}
              aria-label={t("Open saved plan", "打开已存方案")}
            >
              <Iconify iconify="lucide:calendar-days" />
              <span className="max-sm:hidden">
                {t("Open saved plan", "打开已存方案")}
              </span>
              <span className="sm:hidden">{t("Open", "打开")}</span>
            </a>
          </Button>
        ) : (
          <Button
            onClick={() => setOpen(true)}
            aria-label={t("Save as independent plan", "存为独立方案")}
            aria-describedby="pathway-save-status"
            size="sm"
            className="h-9 px-3 text-meta"
            disabled={
              blocked ||
              isPending ||
              busy ||
              (session?.user.id ?? null) !== account
            }
          >
            <Iconify iconify="lucide:copy" />
            {busy ? (
              t("Saving…", "保存中…")
            ) : (
              <>
                <span className="max-sm:hidden">
                  {t("Save as independent plan", "存为独立方案")}
                </span>
                <span className="sm:hidden">{t("Save draft", "存为草稿")}</span>
              </>
            )}
          </Button>
        )}
        <Button
          disabled={blocked}
          onClick={download}
          variant="outline"
          size="sm"
          className="h-9 min-w-9 px-2.5 text-meta"
          title={t("Download JSON", "下载 JSON")}
        >
          <Iconify iconify="lucide:download" />
          <span className="max-sm:sr-only">
            {t("Download JSON", "下载 JSON")}
          </span>
        </Button>
      </div>
      <p
        id="pathway-save-status"
        className="mt-1 text-meta text-slate-600 max-sm:sr-only sm:text-right"
        role="status"
      >
        {saved
          ? t(
              "Draft saved. Your other plans are unchanged.",
              "草稿已保存，其他方案不变。",
            )
          : comparing
            ? t(
                "Save and download use the current plan.",
                "保存与下载均使用当前课单。",
              )
            : t(
                "Draft only. No earned credit or registration.",
                "仅保存草稿，不计已修学分或注册班次。",
              )}
      </p>
      <WorkspaceDialog
        open={open}
        onOpenChange={(v) => {
          if (!busy) setOpen(v);
        }}
        detectFormChanges={false}
        className="max-w-md"
        title={t("Save as independent plan", "存为独立方案")}
        description={t(
          "Creates a new draft. Your other plans and grades stay unchanged.",
          "创建新草稿，保留已有规划和成绩。",
        )}
        closeLabel={t("Close", "关闭")}
      >
        <form
          data-telemetry-private
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          className="grid gap-4 p-4"
        >
          <label className="grid gap-2 text-control font-medium">
            {t("Plan name", "方案名称")}
            <Input
              className="h-11 w-full rounded-lg border bg-white px-3 text-body"
              value={draft}
              maxLength={60}
              placeholder={title.slice(0, 60)}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              type="button"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              {t("Cancel", "取消")}
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? t("Saving…", "保存中…") : t("Save plan", "保存方案")}
            </Button>
          </div>
          {error && (
            <p
              role="alert"
              className="mt-2 max-w-40 text-control text-destructive sm:max-w-72"
            >
              {t(
                "Could not save. Check storage and the independent plan limit, then retry.",
                "未能保存，请检查本地存储及独立方案数量上限后重试。",
              )}
            </p>
          )}
        </form>
      </WorkspaceDialog>
    </div>
  );
}
