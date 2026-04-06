import type { StudyRecord } from "./types";

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remain = minutes % 60;
  if (hours === 0) {
    return `${remain}分`;
  }
  return `${hours}時間${remain}分`;
}

export function formatTimerDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function pad(n: number): string {
  return `${n}`.padStart(2, "0");
}

export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function toDateTimeLocalValue(iso: string): string {
  const date = new Date(iso);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromDateTimeLocalValue(value: string): string {
  return new Date(value).toISOString();
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function getRangeDays(days: number): { from: string; to: string } {
  const today = new Date();
  const start = new Date(today);
  start.setDate(today.getDate() - (days - 1));
  return { from: toDateKey(start), to: toDateKey(today) };
}

export function addDays(baseDate: Date, days: number): Date {
  const next = new Date(baseDate);
  next.setDate(baseDate.getDate() + days);
  return next;
}

export function getWeekRange(baseDate: Date): { from: string; to: string } {
  const start = new Date(baseDate);
  const mondayOffset = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - mondayOffset);
  const end = addDays(start, 6);
  return { from: toDateKey(start), to: toDateKey(end) };
}

export function getMonthRange(baseDate: Date): { from: string; to: string } {
  const first = new Date(baseDate.getFullYear(), baseDate.getMonth(), 1);
  const last = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 0);
  return { from: toDateKey(first), to: toDateKey(last) };
}

export function getYearRange(baseDate: Date): { from: string; to: string } {
  const first = new Date(baseDate.getFullYear(), 0, 1);
  const last = new Date(baseDate.getFullYear(), 11, 31);
  return { from: toDateKey(first), to: toDateKey(last) };
}

export function getMonthGrid(baseDate: Date): Date[] {
  const firstDay = new Date(baseDate.getFullYear(), baseDate.getMonth(), 1);
  const startOffset = firstDay.getDay();
  const gridStart = new Date(firstDay);
  gridStart.setDate(firstDay.getDate() - startOffset);

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(gridStart);
    date.setDate(gridStart.getDate() + index);
    return date;
  });
}

export function groupRecordsByDate(records: StudyRecord[]): Set<string> {
  return new Set(
    records.map((record) => {
      const date = new Date(record.startAt);
      return toDateKey(date);
    }),
  );
}
