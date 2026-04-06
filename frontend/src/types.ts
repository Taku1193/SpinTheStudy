export type StudyRecord = {
  recordId: string;
  userId: string;
  startAt: string;
  endAt: string;
  durationMinutes: number;
  genre: string;
  comment: string;
  createdAt: string;
  updatedAt: string;
};

export type SummaryResponse = {
  todayMinutes: number;
  totalMinutes: number;
  last7DaysMinutes: number;
  last30DaysMinutes: number;
};

export type AiEvaluationResult = {
  summary: string;
  goodPoints: string[];
  improvements: string[];
  actions: string[];
  nextRecommendation: string;
};

export type AiEvaluationResponse =
  | AiEvaluationResult
  | {
      message: string;
    };

export type RangeType = "today" | "last7days" | "last30days" | "all";

export type GenreSettingsResponse = {
  genres: string[];
};
