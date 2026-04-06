import type {
  AiEvaluationResponse,
  GenreSettingsResponse,
  RangeType,
  StudyRecord,
  SummaryResponse,
} from "./types";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000";
let authTokenProvider: null | (() => Promise<string | null>) = null;

type RecordInput = {
  startAt: string;
  endAt: string;
  genre: string;
  comment: string;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = authTokenProvider ? await authTokenProvider() : null;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.message ?? "API request failed");
  }

  return payload as T;
}

export function setAuthTokenProvider(provider: null | (() => Promise<string | null>)) {
  authTokenProvider = provider;
}

export async function createRecord(input: RecordInput) {
  return request<{ recordId: string; durationMinutes: number }>("/records", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateRecord(recordId: string, input: RecordInput) {
  return request<{ recordId: string; durationMinutes: number }>(`/records/${recordId}`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export async function deleteRecord(recordId: string) {
  return request<{ deleted: true }>(`/records/${recordId}`, {
    method: "DELETE",
  });
}

export async function fetchRecords(from: string, to: string) {
  return request<{ records: StudyRecord[] }>(`/records?from=${from}&to=${to}`);
}

export async function fetchDailyRecords(date: string) {
  return request<{ date: string; records: StudyRecord[] }>(`/records/daily?date=${date}`);
}

export async function fetchSummary() {
  return request<SummaryResponse>("/summary");
}

export async function fetchAiEvaluation(rangeType: RangeType) {
  return request<AiEvaluationResponse>("/ai-evaluation", {
    method: "POST",
    body: JSON.stringify({ rangeType }),
  });
}

export async function fetchGenres() {
  return request<GenreSettingsResponse>("/settings/genres");
}

export async function updateGenres(genres: string[]) {
  return request<GenreSettingsResponse>("/settings/genres", {
    method: "PUT",
    body: JSON.stringify({ genres }),
  });
}
