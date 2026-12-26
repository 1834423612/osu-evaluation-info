// These are presentation choices only. Never copy a semester, plan, course,
// search string, acknowledgment or solver response into this channel.
export const studyViewChoices = {
  planView: ["board", "map", "official", "import"],
  progressView: ["catalog", "mine", "education"],
  studyPane: ["settings", "schedule"],
  studyFormat: ["json", "pdf", "png"],
  studyLanguage: ["en", "zh"],
  studyTab: [
    "terms",
    "compare",
    "checks",
    "campus",
    "degree",
    "sections",
    "save",
  ],
  studyPage: [
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
    "9",
    "10",
    "11",
    "12",
    "13",
    "14",
    "15",
    "16",
    "17",
    "18",
    "19",
    "20",
    "21",
    "22",
    "23",
    "24",
  ],
  studyJson: ["v1", "v2"],
  studyChecks: ["open", "closed"],
  studyFocus: ["all", "critical"],
  studyChoices: ["all", "bundle", "official", "observed"],
} as const;

// Presentation can change while a worker is running. Keep every other URL
// key, particularly the incoming plan, tool and semester, in the resume check.
export function studyAddress(search: string) {
  const params = new URLSearchParams(search);
  params.delete("gradeMode");
  for (const name of Object.keys(studyViewChoices)) params.delete(name);
  const query = params.toString();
  return query ? "?" + query : "";
}
