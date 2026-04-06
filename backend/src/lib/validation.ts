import { AppError } from "./http.js";
import { calculateDurationMinutes, floorIsoToMinute, isValidIsoDate, normalizeComment, normalizeGenre } from "./date.js";
import type { AiRangeType, GenreSettingsInput, StudyRecordInput } from "../types.js";

export function validateRecordInput(input: StudyRecordInput) {
  if (!input.startAt || !input.endAt) {
    throw new AppError("開始時刻と終了時刻は必須です。", 400);
  }
  if (!isValidIsoDate(input.startAt) || !isValidIsoDate(input.endAt)) {
    throw new AppError("開始時刻または終了時刻の形式が不正です。", 400);
  }
  if (new Date(input.startAt).getTime() >= new Date(input.endAt).getTime()) {
    throw new AppError("開始時刻は終了時刻より前である必要があります。", 400);
  }
  const normalizedStartAt = floorIsoToMinute(input.startAt);
  const durationMinutes = calculateDurationMinutes(input.startAt, input.endAt);
  if (durationMinutes < 1) {
    throw new AppError("学習時間は1分以上必要です。", 400);
  }
  const normalizedEndAt = new Date(new Date(normalizedStartAt).getTime() + durationMinutes * 60000).toISOString();

  return {
    startAt: normalizedStartAt,
    endAt: normalizedEndAt,
    durationMinutes,
    genre: normalizeGenre(input.genre),
    comment: normalizeComment(input.comment),
  };
}

export function validateRangeType(value: unknown): AiRangeType {
  if (value === "today" || value === "last7days" || value === "last30days" || value === "all") {
    return value;
  }
  throw new AppError("rangeType が不正です。", 400);
}

export function validateDateKey(value: string | undefined, field: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new AppError(`${field} は YYYY-MM-DD 形式で指定してください。`, 400);
  }
  return value;
}

export function validateGenreSettingsInput(input: GenreSettingsInput) {
  if (!Array.isArray(input.genres)) {
    throw new AppError("genres は配列で指定してください。", 400);
  }

  const genres = Array.from(
    new Set(
      input.genres
        .map((genre) => (typeof genre === "string" ? genre.trim() : ""))
        .filter((genre) => genre.length > 0),
    ),
  );

  if (!genres.includes("その他")) {
    genres.push("その他");
  }

  if (genres.length === 0) {
    throw new AppError("少なくとも1つのジャンルが必要です。", 400);
  }

  return genres;
}
