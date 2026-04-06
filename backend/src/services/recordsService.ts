import crypto from "node:crypto";
import { computeSummary, getRangeByType, toDateRange, toDayRange } from "../lib/date.js";
import { validateRecordInput } from "../lib/validation.js";
import {
  createStudyRecord,
  deleteRecord,
  getRecordByRecordId,
  listAllRecords,
  listRecordsByDateRange,
  replaceRecord,
} from "../repositories/studyRecordRepository.js";
import type { StudyRecordInput } from "../types.js";
import { AppError } from "../lib/http.js";

export async function createRecord(userId: string, input: StudyRecordInput) {
  const validated = validateRecordInput(input);
  const now = new Date().toISOString();
  const record = {
    recordId: crypto.randomUUID(),
    userId,
    startAt: validated.startAt,
    endAt: validated.endAt,
    durationMinutes: validated.durationMinutes,
    genre: validated.genre,
    comment: validated.comment,
    createdAt: now,
    updatedAt: now,
  };
  await createStudyRecord(record);
  return { recordId: record.recordId, durationMinutes: record.durationMinutes };
}

export async function getRecords(userId: string, from: string, to: string) {
  const range = toDateRange(from, to);
  const records = await listRecordsByDateRange(userId, range.fromIso, range.toIso);
  return { records };
}

export async function getDailyRecords(userId: string, date: string) {
  const range = toDayRange(date);
  const records = await listRecordsByDateRange(userId, range.fromIso, range.toIso);
  return { date, records };
}

export async function updateRecord(userId: string, recordId: string, input: StudyRecordInput) {
  const existing = await getRecordByRecordId(recordId);
  if (existing.userId !== userId) {
    throw new AppError("対象の学習記録が見つかりません。", 404);
  }
  const validated = validateRecordInput(input);
  const nextRecord = {
    ...existing,
    startAt: validated.startAt,
    endAt: validated.endAt,
    durationMinutes: validated.durationMinutes,
    genre: validated.genre,
    comment: validated.comment,
    updatedAt: new Date().toISOString(),
  };
  await replaceRecord(existing, nextRecord);
  return { recordId: nextRecord.recordId, durationMinutes: nextRecord.durationMinutes };
}

export async function removeRecord(userId: string, recordId: string) {
  const record = await getRecordByRecordId(recordId);
  if (record.userId !== userId) {
    throw new AppError("対象の学習記録が見つかりません。", 404);
  }
  await deleteRecord(record);
  return { deleted: true as const };
}

export async function getSummary(userId: string) {
  const records = await listAllRecords(userId);
  return computeSummary(records);
}

export async function getRecordsForAi(userId: string, rangeType: "today" | "last7days" | "last30days" | "all") {
  if (rangeType === "all") {
    return listAllRecords(userId);
  }
  const range = getRangeByType(rangeType);
  const { fromIso, toIso } = toDateRange(range.from, range.to);
  return listRecordsByDateRange(userId, fromIso, toIso);
}
