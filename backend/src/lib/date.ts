import type { AiRangeType, StudyRecord } from "../types.js";

const timezoneOffsetMinutes = Number(process.env.APP_TIMEZONE_OFFSET_MINUTES ?? "540");

export function isValidIsoDate(value: string): boolean {
  return !Number.isNaN(new Date(value).getTime());
}

export function calculateDurationMinutes(startAt: string, endAt: string): number {
  return Math.floor((new Date(endAt).getTime() - new Date(startAt).getTime()) / 60000);
}

export function floorIsoToMinute(value: string): string {
  const date = new Date(value);
  date.setUTCSeconds(0, 0);
  return date.toISOString();
}

export function normalizeGenre(value?: string): string {
  const normalized = value?.trim();
  return normalized ? normalized : "その他";
}

export function normalizeComment(value?: string): string {
  return value?.trim() ?? "";
}

export function dateKeyFromIso(iso: string): string {
  const date = new Date(new Date(iso).getTime() + timezoneOffsetMinutes * 60000);
  return date.toISOString().slice(0, 10);
}

export function toDayRange(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const startUtc = Date.UTC(year, month - 1, day, 0, 0, 0, 0) - timezoneOffsetMinutes * 60000;
  const endUtc = Date.UTC(year, month - 1, day + 1, 0, 0, 0, 0) - timezoneOffsetMinutes * 60000 - 1;
  return {
    fromIso: new Date(startUtc).toISOString(),
    toIso: new Date(endUtc).toISOString(),
  };
}

export function toDateRange(from: string, to: string) {
  const start = toDayRange(from).fromIso;
  const end = toDayRange(to).toIso;
  return {
    fromIso: start,
    toIso: end,
  };
}

export function getRangeByType(rangeType: AiRangeType) {
  const now = new Date(Date.now() + timezoneOffsetMinutes * 60000);
  const to = new Date(now);
  const from = new Date(now);

  if (rangeType === "today") {
    return {
      from: now.toISOString().slice(0, 10),
      to: now.toISOString().slice(0, 10),
    };
  }

  if (rangeType === "last7days") {
    from.setUTCDate(from.getUTCDate() - 6);
  }

  if (rangeType === "last30days") {
    from.setUTCDate(from.getUTCDate() - 29);
  }

  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
  };
}

export function computeSummary(records: StudyRecord[]) {
  const todayKey = dateKeyFromIso(new Date().toISOString());
  const last7Start = new Date(todayKey);
  const last30Start = new Date(todayKey);
  last7Start.setUTCDate(last7Start.getUTCDate() - 6);
  last30Start.setUTCDate(last30Start.getUTCDate() - 29);

  let todayMinutes = 0;
  let totalMinutes = 0;
  let last7DaysMinutes = 0;
  let last30DaysMinutes = 0;

  for (const record of records) {
    totalMinutes += record.durationMinutes;
    const localDateKey = dateKeyFromIso(record.startAt);
    if (localDateKey === todayKey) {
      todayMinutes += record.durationMinutes;
    }
    if (localDateKey >= last7Start.toISOString().slice(0, 10)) {
      last7DaysMinutes += record.durationMinutes;
    }
    if (localDateKey >= last30Start.toISOString().slice(0, 10)) {
      last30DaysMinutes += record.durationMinutes;
    }
  }

  return { todayMinutes, totalMinutes, last7DaysMinutes, last30DaysMinutes };
}
