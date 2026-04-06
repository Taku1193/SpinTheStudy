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

export type StudyRecordInput = {
  startAt: string;
  endAt: string;
  genre?: string;
  comment?: string;
};

export type AiRangeType = "today" | "last7days" | "last30days" | "all";

export type AiEvaluationResult = {
  summary: string;
  goodPoints: string[];
  improvements: string[];
  actions: string[];
  nextRecommendation: string;
};

export type GenreSettings = {
  userId: string;
  settingKey: "genres";
  genres: string[];
  updatedAt: string;
};

export type GenreSettingsInput = {
  genres: string[];
};
