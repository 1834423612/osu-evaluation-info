"use client";

import { useMemo, useState } from "react";
import type { Plan } from "@/lib/planning/model";
import {
  readProgressId,
  rememberProgressId,
} from "@/lib/planning/program-directory";

export function useProgressProgram(scope: string, plan: Plan, ready: boolean) {
  const [memory, setMemory] = useState<Record<string, string>>({});
  const selected = useMemo(() => {
    if (!ready) return;
    const preferred = memory[scope];
    if (preferred && plan.programs.some((p) => p.id === preferred))
      return preferred;
    return readProgressId(scope, plan);
  }, [scope, ready, plan, memory]);
  function focusProgram(id: string | undefined, destination = scope) {
    // A mode without programs has no new choice to persist.
    if (!id) return;
    rememberProgressId(destination, id);
    setMemory((current) => ({ ...current, [destination]: id }));
  }
  return [selected, focusProgram] as const;
}
