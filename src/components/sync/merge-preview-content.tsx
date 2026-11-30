import { Button } from "@/components/ui/button";
import { text, type Locale } from "@/lib/i18n";
import type { MergePreview } from "@/lib/sync/client";
import { SyncConflicts } from "./sync-conflicts";

export function MergePreviewContent({
  preview,
  locale,
  disabled,
  onConfirm,
  favoritesOnly = false,
}: {
  preview: MergePreview;
  locale: Locale;
  disabled: boolean;
  favoritesOnly?: boolean;
  onConfirm: (mode: "enable" | "once") => void;
}) {
  return (
    <div className="grid min-w-0 gap-4" data-telemetry-private>
      <dl className="flex flex-wrap gap-x-6 gap-y-2">
        <div>
          <dt className="text-meta text-muted-foreground">
            {text(locale, "Device-only items", "仅本机有的项目")}
          </dt>
          <dd className="text-card-title tabular-nums">{preview.outgoing}</dd>
        </div>
        <div>
          <dt className="text-meta text-muted-foreground">
            {text(locale, "Cloud-only items", "仅云端有的项目")}
          </dt>
          <dd className="text-card-title tabular-nums">{preview.incoming}</dd>
        </div>
      </dl>
      {preview.conflicts.length ? (
        <SyncConflicts conflicts={preview.conflicts} locale={locale} disabled />
      ) : (
        <p className="text-meta text-muted-foreground">
          {text(locale, "No conflicts", "没有冲突")}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button disabled={disabled} onClick={() => onConfirm("enable")}>
          {favoritesOnly
            ? text(
                locale,
                "Merge & enable favorites sync",
                "合并并开启收藏同步",
              )
            : text(locale, "Merge & enable sync", "合并并开启同步")}
        </Button>
        {!favoritesOnly && (
          <Button
            disabled={disabled}
            variant="outline"
            onClick={() => onConfirm("once")}
          >
            {text(locale, "Merge once", "仅合并一次")}
          </Button>
        )}
      </div>
    </div>
  );
}
