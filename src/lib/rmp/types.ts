export type RmpReview = {
  id: string;
  date: string | null;
  quality: number | null;
  difficulty: number | null;
  helpfulness: number | null;
  clarity: number | null;
  grade: string | null;
  attendance: string | null;
  textbook: string | null;
  online: boolean | null;
  forCredit: boolean | null;
  thumbsUp: number | null;
  thumbsDown: number | null;
  teacherReply: { comment: string; date: string | null } | null;
  comment: string;
  tags: string[];
  wouldTakeAgain: boolean | null;
};

export type RmpInstructor = {
  professorId: string;
  nameDotNumber: string | null;
  association: "verified" | "unconfirmed";
  name: string;
  profileUrl: string;
  reviewCount: number;
  recentReviewCount: number;
  recentQuality: number | null;
  recentDifficulty: number | null;
  recentQualityCount: number;
  recentDifficultyCount: number;
  historicalQuality: number | null;
  historicalQualityCount: number;
  historicalDifficulty: number | null;
  historicalDifficultyCount: number;
  latestReviewDate: string | null;
  reviews: RmpReview[];
  topTags: { tag: string; count: number }[];
};

export type RmpRosterProfile = {
  id: string;
  username: string;
  name: string;
  department: string;
  campuses: string[];
  active: boolean;
  quality: number | null;
  difficulty: number | null;
  wouldTakeAgain: number | null;
  sourceReviewCount: number;
  courses: {
    code: string;
    count: number;
    quality: number | null;
    difficulty: number | null;
  }[];
};

export type CourseRmpSummary = {
  /** Profile-wide source figures for requested roster identities, independent of course matches. */
  rosterProfiles?: RmpRosterProfile[] | null;
  status: "available" | "no-data" | "unavailable";
  instructors: RmpInstructor[];
  requestedInstructorCount: number;
  matchedInstructorCount: number;
  recentSince: string;
  refreshedAt: string | null;
};

export type CourseRmpInput = {
  subject: string;
  catalogNumber: string;
  campus: string;
  usernames: string[];
  instructorScope?: "selected" | "course-history";
};
