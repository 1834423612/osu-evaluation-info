"use client";

import { useState, type ReactElement } from "react";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/lib/i18n";
import { PlanningDialog } from "./planning-surface";

export function PlanAction({
  locale,
  title,
  description,
  item,
  label,
  trigger,
  confirm,
}: {
  locale: Locale;
  title: string;
  description: string;
  item: string;
  label: string;
  trigger: (open: () => void) => ReactElement;
  confirm: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {trigger(() => setOpen(true))}
      {open && (
        <PlanningDialog
          open
          guard={false}
          onOpenChange={setOpen}
          title={title}
          description={description}
          closeLabel={locale === "zh" ? "关闭" : "Close"}
        >
          <div className="grid gap-4">
            <p className="rounded-lg bg-muted px-3 py-2 text-control font-medium wrap-anywhere">
              {item}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                {locale === "zh" ? "取消" : "Cancel"}
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  setOpen(false);
                  confirm();
                }}
              >
                {label}
              </Button>
            </div>
          </div>
        </PlanningDialog>
      )}
    </>
  );
}
