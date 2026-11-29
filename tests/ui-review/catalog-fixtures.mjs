import { course as savedCourse, syllabus } from "../user-data/fixtures.mjs";
import { buildMetrics } from "../../src/lib/evaluations/scoring.ts";
import { aggregateRmpInsights } from "../../src/lib/rmp/insights.ts";

export const date = "2026-11-23T16:00:00.000Z";
const teacher = { name: "Sam Field", email: "field.1@osu.edu" };
const rows = [
  {
    instrument: "SSLE",
    term: "Spring 2026",
    term_sort_key: 20261,
    responses: 26,
    invited: 32,
    weighted_rating_total: 115,
    records: 2,
  },
];
const metrics = buildMetrics(rows, new Date(date));
export const evaluation = {
  status: "available",
  primary: metrics[0],
  metrics,
  instructors: [
    {
      ...teacher,
      nameDotNumber: "field.1",
      currentlyListed: true,
      match: "exact-email",
      primary: metrics[0],
      metrics,
    },
  ],
  source: {
    provider: "OSU",
    url: "https://registrar.osu.edu/",
    mode: "postgres",
    importedAt: date,
    latestTerm: "Spring 2026",
    coverage: "Synthetic course history",
  },
  methodologyVersion: "response-decay-v1",
};
export const course = structuredClone(savedCourse);
course.description =
  "Limits, derivatives and integrals of elementary functions, with applications to optimization and related rates.";
course.evaluation = evaluation;
const section = {
  ...course.sections[0],
  campusCode: "COL",
  courseId: course.courseId,
  termCode: course.termCode,
  instructors: [teacher],
  instructionMode: "In Person",
  session: "Regular Academic Session",
};
const meeting = {
  ...section.meetings[0],
  startDate: "2026-08-25",
  endDate: "2026-12-09",
  location: "Mathematics Tower 100",
};
course.sections = [
  {
    ...section,
    meetings: [
      meeting,
      {
        ...meeting,
        days: [4],
        startTime: "10:00",
        endTime: "10:55",
        location: "Mathematics Tower 110",
      },
    ],
  },
  {
    ...section,
    id: "s2",
    classNumber: "12346",
    section: "002",
    meetings: [
      {
        ...meeting,
        days: [1, 3],
        startTime: "14:00",
        endTime: "15:20",
        location: "Mathematics Tower 120",
      },
    ],
  },
  {
    ...section,
    id: "s3",
    classNumber: "12347",
    section: "003",
    instructionMode: "Online asynchronous",
    meetings: [],
  },
];
const rawReviews = [
  [
    5,
    3,
    ["Clear grading criteria", "Caring"],
    "The grading guide made it easy to check my work.",
  ],
  [
    4,
    4,
    ["Lots of homework", "Clear grading criteria"],
    "Problem sets took time, but the worked examples helped.",
  ],
  [
    4,
    2,
    ["Amazing lectures", "Caring"],
    "The derivative examples in lecture were clear.",
  ],
  [
    5,
    3,
    ["Clear grading criteria", "Amazing lectures"],
    "Office hours helped me prepare for the integration exam.",
  ],
  [
    4,
    4,
    ["Lots of homework", "Get ready to read"],
    "Reading the examples before class helped with quizzes.",
  ],
];
export const reviews = rawReviews.map(
  ([quality, difficulty, tags, comment], i) => ({
    id: "review-" + (i + 1),
    course: "MATH1151",
    active: true,
    date: "2026-10-" + (20 - i),
    quality,
    difficulty,
    tags,
    comment,
    helpfulness: null,
    clarity: null,
    grade: null,
    attendance: null,
    textbook: null,
    online: null,
    forCredit: true,
    thumbsUp: 0,
    thumbsDown: 0,
    teacherReply: null,
    wouldTakeAgain: true,
  }),
);
const counts = new Map();
for (const { tags } of reviews)
  for (const tag of tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
const tags = [...counts]
  .map(([tag, count]) => ({ tag, count }))
  .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
const mean = (key) =>
  reviews.reduce((sum, r) => sum + r[key], 0) / reviews.length;
export const profile = {
  id: "123",
  name: teacher.name,
  department: "Mathematics",
  campuses: ["Columbus"],
  username: "field.1",
  officialName: teacher.name,
  active: true,
  quality: mean("quality"),
  difficulty: mean("difficulty"),
  wouldTakeAgain: 100,
  sourceReviewCount: reviews.length,
  storedReviewCount: reviews.length,
  archivedReviewCount: 0,
  updatedAt: date,
  tags,
  distribution: {},
};
export const rmpSummary = {
  status: "available",
  requestedInstructorCount: 1,
  matchedInstructorCount: 1,
  recentSince: "2024-11-23",
  refreshedAt: date,
  instructors: [
    {
      professorId: profile.id,
      nameDotNumber: profile.username,
      association: "verified",
      name: teacher.name,
      profileUrl: "https://www.ratemyprofessors.com/professor/123",
      reviewCount: reviews.length,
      recentReviewCount: reviews.length,
      recentQuality: profile.quality,
      recentQualityCount: reviews.length,
      recentDifficulty: profile.difficulty,
      recentDifficultyCount: reviews.length,
      historicalDifficulty: null,
      historicalDifficultyCount: 0,
      historicalQuality: null,
      historicalQualityCount: 0,
      latestReviewDate: reviews[0].date,
      reviews,
      topTags: tags,
    },
  ],
};
export const insight = aggregateRmpInsights(rmpSummary);
export const facets = [
  {
    slug: "campus",
    title: "Campus",
    items: [{ value: "col", label: "Columbus", selected: true, count: 1 }],
  },
  {
    slug: "subject",
    title: "Subject",
    items: [{ value: "MATH", label: "Mathematics", selected: false, count: 1 }],
  },
  {
    slug: "instruction-mode",
    title: "Instruction mode",
    items: [{ value: "P", label: "In Person", selected: false, count: 1 }],
  },
];
export function syllabusResponse(resource) {
  const entry = syllabus.entry;
  const data =
    resource === "terms"
      ? [
          {
            id: entry.termId,
            name: entry.termName,
            code: entry.termCode,
            status: "published",
            published: true,
            startsAt: "2026-08-25",
            endsAt: "2026-12-09",
          },
        ]
      : resource === "entries"
        ? [entry]
        : resource === "references"
          ? [{ entry, instructors: [teacher.name], sameInstructor: true }]
          : {
              entry,
              snapshotId: "review-snapshot",
              modifiedAt: date,
              components: [
                {
                  id: "overview",
                  type: "content",
                  order: 1,
                  locale: "en",
                  html: "<h2>Course overview</h2><p>Limits, derivatives and applications.</p>",
                },
              ],
            };
  return { data, source: "official-relay", fetchedAt: date };
}
