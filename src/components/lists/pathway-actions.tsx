"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { authClient } from "@/lib/auth/client";
import { browserUuid } from "@/lib/uuid";
import { text, type Locale } from "@/lib/i18n";
import { emptyPlan } from "@/lib/planning/model";
import { copyPlanShare } from "@/lib/planning/share-snapshot";
import {
  planningScope,
  subscribePlanningScope,
  updatePlanningLocal,
} from "@/lib/planning/client-sync";
import {
  toPlanShare,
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
}: Props & { account: string | null }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const lock = useRef(false);
  const { data: session, isPending } = authClient.useSession();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState(false);
  const title = t(
    data.title + " · " + variant.title,
    data.titleZh + " · " + variant.titleZh,
  );
  async function save() {
    if (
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
      const share = toPlanShare(terms, title);
      await updatePlanningLocal(account, (current) => {
        if (account !== planningScope()) throw Error("account_changed");
        return copyPlanShare(current ?? emptyPlan(), share, key, browserUuid);
      });
      setSaved(key);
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
    a.download = code + "-" + variant.id + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {saved ? (
          <Button asChild className="min-h-11">
            <a href={"/planning?plan=" + saved}>
              <Iconify iconify="lucide:calendar-days" />
              {t("Open saved plan", "打开已存方案")}
            </a>
          </Button>
        ) : (
          <Button
            onClick={() => void save()}
            className="min-h-11"
            disabled={
              isPending || busy || (session?.user.id ?? null) !== account
            }
          >
            <Iconify iconify="lucide:copy" />
            {busy
              ? t("Saving…", "保存中…")
              : t("Save as independent plan", "存为独立方案")}
          </Button>
        )}
        <Button onClick={download} variant="outline" className="min-h-11">
          <Iconify iconify="lucide:download" />
          {t("Download JSON", "下载 JSON")}
        </Button>
      </div>
      <p className="mt-2 text-meta text-muted-foreground" role="status">
        {saved
          ? t(
              "Draft saved. Your other plans are unchanged.",
              "草稿已保存，其他方案不变。",
            )
          : t(
              "Saves a separate draft. No earned credit or section registration.",
              "单独保存为草稿，不计入已修学分，也不注册班次。",
            )}
      </p>
      {error && (
        <p role="alert" className="mt-2 text-control text-destructive">
          {t(
            "Could not save. Check storage and the independent plan limit, then retry.",
            "未能保存，请检查本地存储及独立方案数量上限后重试。",
          )}
        </p>
      )}
    </div>
  );
}
