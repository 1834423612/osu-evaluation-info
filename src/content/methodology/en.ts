import type { MethodologyCopy } from "./types";
import { releaseLinks } from "./releases.ts";
export const methodology: MethodologyCopy = {
  className: "[--article-line-height:1.75] [--article-title-spacing:-0.015em]",
  title: "Behind the data",
  eyebrow: "WAHO! / DATA NOTES",
  intro:
    "Check the source and date behind a class listing, enrollment count, grade distribution or teaching evaluation.",
  navigation: "On this page",
  steps: [
    {
      title: "Read the source",
      detail: "Current OSU class search and published evaluation reports.",
    },
    {
      title: "Match the identity",
      detail: "The same course and campus; an exact OSU email for teachers.",
    },
    {
      title: "Keep the context",
      detail: "Separate instruments, sample sizes, dates, and source labels.",
    },
  ],
  sections: [
    {
      id: "classes",
      title: "Current classes",
      paragraphs: [
        "Complete course codes first query OSU directly. Titles, descriptions and tolerant matches use the synced catalog. Sources, timestamps and approximate matches are labelled; suggestions never change course or teacher identities.",
        "Opening a course refreshes official details in your browser; seat checks are separate live requests. Counts distinguish sections from campus-specific course entries. These are retrieval or sync times, not university publication times. Future classes may still lack a teacher or schedule.",
      ],
      links: [
        {
          label: "Ohio State class search",
          href: "https://classes.osu.edu/",
        },
      ],
    },
    {
      id: "offering-history",
      title: "Which terms have records?",
      paragraphs: [
        "The historical collection spans SU2012–AU2026 across six campuses. Spring (SP), summer (SU) and autumn (AU) refer to the term observed. Look up the full course number at a specific campus. Coverage varies by term. Wooster has only released grade records in this collection.",
        "OSU EARI reports Columbus enrollment. We use records with at least one student enrolled, preferring day 15 in the following year’s report to the original snapshot. The SP2027 report looks back at SP2026. Grade records, enrollment, section counts and capacity can cover different groups. Never add them together or use them as live seat counts.",
        "A regional schedule can list a class with zero or unknown enrollment. Neither confirms teaching or cancellation. Missing records leave the term unknown. Annual bulletins can help identify a course but cannot establish when it met. An evaluation may corroborate a section without supplying enrollment.",
        "These records reflect what we can see today. A term may appear in a later report or release. Its term code and the date of a reply do not establish when the data became public.",
        "If you opt in, the planner looks at the last five matching seasons on the same campus. Each year back halves the weight. A grade release or evidence that students enrolled carries more weight than a listing alone. Grade values have no effect. Each term counts once at most and inferred terms are excluded.",
        "If the recent catalog omits an entire season such as summer, a forecast requires grades or enrollment in both of the last two matching seasons. The planner still checks course identity, credit hours and prerequisites against the campus’s current catalog. The official schedule determines sections and seats.",
      ],
      links: [
        {
          label: "OSU EARI course enrollment",
          href: "https://eari.osu.edu/course_enrollment.aspx",
        },
        {
          label: "Columbus · ACCTMIS · SU2026 report",
          href: "https://eari.osu.edu/enrollment/queries/PSEnroll4.asp?DPT=ACCTMIS&YrQtr=20263&strm=1264",
        },
        {
          label: "Mansfield · AU2026 schedule",
          href: "https://solutions.org.ohio-state.edu/MNS/_Flat/MNS20264.html",
        },
        {
          label: "2025–26 Course Offerings Bulletin",
          href: "https://registrar.osu.edu/media/1cojczyq/course-offerings-bulletin-2025-2026-final.pdf",
        },
      ],
    },
    {
      id: "grade-distributions",
      title: "How to read grade distributions",
      paragraphs: [
        "Grade distributions released by The Ohio State University via Grades LLC. Coverage is limited to released sections from SU2019 through SU2026. The first request named SP2022–AU2024, but its six workbooks also contain earlier terms back to SU2019.",
        "Reported totals count all marks included in each release. Letter percentages use only A–E, including plus and minus grades. With no usable A–E total we show no percentages or GPA. A blank cell differs from a reported zero, a category missing from a template and a section withheld from release. These counts cannot predict your grade or how easy a course will be.",
      ],
      facts: [
        "The first release, SU2025 and AU2025 cover sections with at least ten A–E grades. The SP2025 response gives no separate threshold.",
        "SP2026 and SU2026 omit courses with fewer than ten enrolled students or student instructors. They include other marks such as W. Identical rows for multiple instructors in the same section count once. We neither split counts among instructors nor combine different class numbers with matching distributions.",
        "In the sixth workbook of the first release, 6,333 rows labeled 2020 Spr carried code 1208. We infer 1202 (SP2020) for those rows alone. This is our interpretation. OSU has not confirmed a correction. The 6,693 actual AU2020 rows keep 1208.",
      ],
      links: releaseLinks("en"),
    },
    {
      id: "evaluations",
      title: "Two instruments, two scores",
      paragraphs: [
        "Historical SEI and SSLE reports are imported into the project database. SEI uses the overall instructor rating, item 10. From Autumn 2025, the imported reports use SSLE’s reported all-item mean. The instruments stay separate; the most recently available one becomes the primary score.",
        "Each score includes its observation period, response count, response rate, and term trend. Import time describes database ingestion. Missing evidence remains unknown. Course history is never assigned to a current teacher without an identity match.",
      ],
    },
    {
      id: "weighting",
      title: "Recent evidence carries more weight",
      paragraphs: [
        "Within each instrument, the combined score weights reported means by response count and time, with a two-year half-life. Two-year-old evidence carries half the weight of current evidence. Term chart points use response weighting only.",
        "Coverage describes the amount and spread of evidence, not a statistical confidence interval. Responses are not unique people, and a team-taught section can produce an instructor-section record for each evaluated teacher.",
      ],
      facts: [
        "A directional signal needs 30 raw and 30 time-weighted responses, 2 instructor-section records, 2 terms, and an observation within 2 years.",
        "With that coverage: positive ≥4.2; caution ≤3.3; otherwise mixed. High coverage needs 100 raw responses and 3 instructor-section records; other eligible samples are moderate.",
        "Below those minimums, coverage is limited. Scores do not predict grades, workload, difficulty, or personal fit.",
      ],
    },
    {
      id: "matching",
      title: "Match courses and people carefully",
      paragraphs: [
        "Course history matches subject, catalog number, and campus. An official teacher score requires an exact OSU email within that course. Similar names alone never establish a match. Staff labels come from the official people directory; RMP reviews retain their own source and matching context.",
        "RMP stays separate from SEI and SSLE. Reviews are grouped by current-term teachers and historical profiles. Unconfirmed profiles show their own ratings and comments, but never enter course totals. The faculty library covers other courses.",
      ],
    },
    {
      id: "syllabi",
      title: "Published documents and your choices",
      paragraphs: [
        "Syllabi match the term, course, and class section. The university’s document update time is shown in your browser’s time zone; retrieval time is labelled separately. Saved archives remain available after a term or course is removed. PDF creation runs on your device using the published layout and fonts.",
        "Favorites and preferences stay in this browser. An updated saved syllabus keeps its notification until you explicitly mark it read. This is an independent explorer; confirm registration and degree requirements with Buckeye Link and university advising.",
      ],
    },
  ],
};
