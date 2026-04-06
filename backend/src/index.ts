import type { APIGatewayProxyEvent, APIGatewayProxyEventV2 } from "aws-lambda";
import { json, AppError } from "./lib/http.js";
import { validateDateKey, validateRangeType } from "./lib/validation.js";
import { evaluateRecords } from "./services/aiEvaluationService.js";
import {
  createRecord,
  getDailyRecords,
  getRecords,
  getRecordsForAi,
  getSummary,
  removeRecord,
  updateRecord,
} from "./services/recordsService.js";
import { listGenres, saveGenres } from "./services/settingsService.js";
import type { GenreSettingsInput, StudyRecordInput } from "./types.js";

type ApiEvent = APIGatewayProxyEventV2 | APIGatewayProxyEvent;

function parseBody<T>(event: ApiEvent): T {
  if (!event.body) {
    throw new AppError("リクエストボディが必要です。", 400);
  }
  return JSON.parse(event.body) as T;
}

function getMethod(event: ApiEvent): string {
  if ("requestContext" in event && "http" in event.requestContext && event.requestContext.http?.method) {
    return event.requestContext.http.method;
  }
  if ("httpMethod" in event && event.httpMethod) {
    return event.httpMethod;
  }
  throw new AppError("HTTP method を解決できません。", 500);
}

function getPath(event: ApiEvent): string {
  if ("rawPath" in event && event.rawPath) {
    return event.rawPath;
  }
  if ("path" in event && event.path) {
    return event.path;
  }
  throw new AppError("Request path を解決できません。", 500);
}

function getUserId(event: ApiEvent): string {
  const requestContext = "requestContext" in event ? event.requestContext : undefined;
  const v2Claims = (requestContext as { authorizer?: { jwt?: { claims?: Record<string, unknown> } } } | undefined)
    ?.authorizer?.jwt?.claims;
  if (typeof v2Claims?.sub === "string" && v2Claims.sub) {
    return v2Claims.sub;
  }

  const v1Claims = (requestContext as { authorizer?: { claims?: Record<string, unknown> } } | undefined)?.authorizer?.claims;
  if (typeof v1Claims?.sub === "string" && v1Claims.sub) {
    return v1Claims.sub;
  }

  throw new AppError("Unauthorized", 401);
}

export const handler = async (event: ApiEvent) => {
  try {
    const method = getMethod(event);
    const rawPath = getPath(event);

    if (method === "OPTIONS") {
      return json(200, { ok: true });
    }

    const userId = getUserId(event);

    if (method === "POST" && rawPath.endsWith("/records")) {
      const body = parseBody<StudyRecordInput>(event);
      return json(200, await createRecord(userId, body));
    }

    if (method === "GET" && rawPath.endsWith("/records")) {
      const from = validateDateKey(event.queryStringParameters?.from, "from");
      const to = validateDateKey(event.queryStringParameters?.to, "to");
      return json(200, await getRecords(userId, from, to));
    }

    if (method === "GET" && rawPath.endsWith("/records/daily")) {
      const date = validateDateKey(event.queryStringParameters?.date, "date");
      return json(200, await getDailyRecords(userId, date));
    }

    if (method === "GET" && rawPath.endsWith("/summary")) {
      return json(200, await getSummary(userId));
    }

    if (method === "POST" && rawPath.endsWith("/ai-evaluation")) {
      const body = parseBody<{ rangeType: unknown }>(event);
      const rangeType = validateRangeType(body.rangeType);
      const records = await getRecordsForAi(userId, rangeType);
      return json(200, await evaluateRecords(records));
    }

    if (method === "GET" && rawPath.endsWith("/settings/genres")) {
      return json(200, await listGenres(userId));
    }

    if (method === "PUT" && rawPath.endsWith("/settings/genres")) {
      const body = parseBody<GenreSettingsInput>(event);
      return json(200, await saveGenres(userId, body));
    }

    const recordMatch = rawPath.match(/\/records\/([^/]+)$/);
    if (recordMatch && method === "PUT") {
      const body = parseBody<StudyRecordInput>(event);
      return json(200, await updateRecord(userId, recordMatch[1], body));
    }

    if (recordMatch && method === "DELETE") {
      return json(200, await removeRecord(userId, recordMatch[1]));
    }

    return json(404, { message: "Not found" });
  } catch (error) {
    if (error instanceof AppError) {
      return json(error.statusCode, { message: error.message });
    }
    const message = error instanceof Error ? error.message : "Internal server error";
    return json(500, { message });
  }
};
