"use client";
import { useEffect, useState } from "react";
import type { Plan } from "@/lib/planning/model";
import { extendWorkload } from "@/lib/planning/reference-workload";
import type {
  Program,
  NextTermSource,
} from "@/lib/planning/next-term-reference";
import {
  referenceUrl,
  referenceEdition,
  referenceCareerKey,
  type SampleIndex,
  type SampleDetail,
  type RefTree,
  type ProgramCatalog,
} from "@/lib/planning/reference-model";
import { applicableSample } from "@/lib/planning/public-samples";
import { sameReference } from "@/lib/planning/reference-plan";

async function read<T>(
  signal: AbortSignal,
  params: Record<string, string | number>,
): Promise<T> {
  const result = await fetch(referenceUrl(params), {
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache:
      params.view === "catalog" || params.view === "tree"
        ? "no-store"
        : "default",
  });
  if (!result.ok) throw Error("unavailable");
  return result.json();
}

/** Data is usable only for the exact selected public reference. Never send an audit or private plan id. */
export function useNextTermSource(
  program: Program | undefined,
  plan: Plan,
  campus: string,
  sampleId: string,
) {
  const ref = program?.reference;
  const scope = ref
    ? [ref.edition, ref.treeId, ref.programId, ref.versionId, campus].join("|")
    : "";
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    scope: string;
    data?: NextTermSource;
    plan: Plan;
  }>();
  const [list, setList] = useState<SampleIndex | null>();
  const [detail, setDetail] = useState<{
    scope: string;
    sampleId: string;
    data?: SampleDetail;
  }>();
  const active = !!ref;
  useEffect(() => {
    if (!active) return;
    const c = new AbortController();
    read<SampleIndex>(c.signal, { view: "examples" })
      .then((value) => {
        if (!c.signal.aborted)
          setList(
            value.edition === referenceEdition && Array.isArray(value.samples)
              ? value
              : null,
          );
      })
      .catch(() => {
        if (!c.signal.aborted) setList(null);
      });
    return () => c.abort();
  }, [active, attempt]);
  useEffect(() => {
    if (!program || !ref) return;
    const c = new AbortController();
    const identity = { program: ref.programId, version: ref.versionId };
    Promise.all([
      read<RefTree>(c.signal, { view: "tree", ...identity }),
      read<ProgramCatalog>(c.signal, { view: "catalog", ...identity, campus }),
    ])
      .then(async ([tree, catalog]) => {
        if (c.signal.aborted) return;
        if (
          !sameReference(program, tree) ||
          tree.edition !== referenceEdition ||
          catalog.edition !== referenceEdition ||
          catalog.campus !== campus ||
          catalog.programId !== identity.program ||
          catalog.versionId !== identity.version ||
          !Array.isArray(catalog.terms) ||
          !Array.isArray(catalog.offerings)
        )
          throw Error("mismatch");
        const full = await extendWorkload(
          catalog,
          referenceCareerKey(tree.program) ?? "",
          plan,
          c.signal,
        );
        if (!c.signal.aborted)
          setState({ scope, plan, data: { tree, catalog: full } });
      })
      .catch(() => {
        if (!c.signal.aborted) setState({ scope, plan });
      });
    return () => c.abort();
  }, [program, ref, plan, campus, scope, attempt]);
  const ready = state?.scope === scope && state.plan === plan;
  const source = ready ? state.data : undefined;
  async function verify(signal: AbortSignal) {
    if (!source) throw Error("missing_reference");
    const { tree, catalog } = source;
    const identity = { program: tree.program.id, version: tree.version.id };
    const [fresh, version] = await Promise.all([
      read<ProgramCatalog>(signal, { view: "catalog", ...identity, campus }),
      read<RefTree>(signal, { view: "tree", ...identity }),
    ]);
    if (JSON.stringify(tree) !== JSON.stringify(version))
      throw Error("changed_version");
    const current = await extendWorkload(
      fresh,
      referenceCareerKey(tree.program) ?? "",
      plan,
      signal,
    );
    signal.throwIfAborted();
    if (JSON.stringify(current) !== JSON.stringify(catalog))
      throw Error("changed_publication");
  }
  const samples = source
    ? (list?.samples.filter((s) => applicableSample(s, source.tree)) ?? [])
    : [];
  const selected = samples.find((s) => s.id === sampleId);
  useEffect(() => {
    if (!selected || !source) return;
    const c = new AbortController();
    const id = source.tree.program.id;
    read<SampleDetail>(c.signal, {
      view: "sample",
      program: id,
      example: selected.id,
    })
      .then((value) => {
        if (c.signal.aborted) return;
        if (
          value.edition !== source.tree.edition ||
          value.programId !== id ||
          value.sample.id !== selected.id ||
          !applicableSample(value.sample, source.tree) ||
          !Array.isArray(value.periods) ||
          value.periods.length !== selected.periods
        )
          throw Error("mismatch");
        setDetail({ scope, sampleId, data: value });
      })
      .catch(() => {
        if (!c.signal.aborted) setDetail({ scope, sampleId });
      });
    return () => c.abort();
  }, [source, selected, scope, sampleId, attempt]);
  const current =
    selected && detail?.scope === scope && detail.sampleId === sampleId
      ? detail
      : undefined;
  return {
    source,
    samples,
    selected,
    example: current?.data,
    verify,
    loading: active && !ready,
    failed: active && ready && !source,
    sampleFailed: list === null || (!!current && !current.data),
    sampleLoading: active && (list === undefined || (!!selected && !current)),
    retry: () => {
      setState(undefined);
      setList(undefined);
      setDetail(undefined);
      setAttempt((n) => n + 1);
    },
  };
}
