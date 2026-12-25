import type { StudyForm } from "./study-settings.ts";
const defaults = {
  assessmentV2: true,
  candidateValidation: true,
  visitScenarios: true,
  historyEvidence: true,
  portfolio: true,
  nativeStudyPdf: true,
  explanation: true,
  sections: true,
};
export type StudyFeatures = Readonly<typeof defaults>;

/** Build-time local rollout switches. No student data, persistence or URL overrides. */
export function parseStudyFeatures(disabled = ""): StudyFeatures {
  const options = { ...defaults };
  for (const name of disabled
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)) {
    if (!Object.hasOwn(options, name)) throw Error("unknown_study_feature");
    options[name as keyof StudyFeatures] = false;
  }
  return Object.freeze(options);
}
export const studyFeatures = parseStudyFeatures(
  process.env.NEXT_PUBLIC_WAHO_STUDY_DISABLED,
);

export function studyActions(
  features: StudyFeatures,
  request: Pick<StudyForm, "visitMode"> & { optionId?: string },
) {
  const unavailable =
    (!features.portfolio && !!request.optionId) ||
    (!features.visitScenarios && request.visitMode === "compare");
  return {
    unavailable,
    apply: features.candidateValidation && !unavailable,
    compare: features.portfolio && !unavailable,
  };
}
