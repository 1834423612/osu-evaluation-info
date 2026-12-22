export type TransferEvidence = {
  sources: {
    equivalencies: string;
    process: string;
    search: string;
    math: string;
    writing: string;
  };
  guides: Record<
    string,
    {
      school: string;
      course: string;
      target: string;
      url: string;
    }[]
  >;
  sections: Record<
    string,
    {
      school: string;
      course: string;
      name: string;
      hostHours?: number;
      url: string;
      policy: string;
      observed: string;
      section: string;
      dates: string;
      mode: "online" | "draft" | "verify" | "campus";
      note?: string;
      noteZh?: string;
    }[]
  >;
};

// Preserve the published target, including unsuffixed equivalencies. Never
// assume a match based on a similar code, or infer current seats from a guide.
export function transferGuide(data: TransferEvidence, code: string) {
  return Object.hasOwn(data.guides, code) ? data.guides[code] : [];
}
export function transferOptions(
  data: TransferEvidence,
  target: string,
  term: string,
) {
  const rows = Object.hasOwn(data.sections, target)
    ? data.sections[target]
    : [];
  return rows
    .map((row) => ({ ...row, sameTerm: term === row.observed }))
    .sort(
      (a, b) =>
        Number(b.sameTerm) - Number(a.sameTerm) ||
        Number(b.mode === "online") - Number(a.mode === "online"),
    );
}
