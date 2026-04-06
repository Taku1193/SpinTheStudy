import { AppError } from "../lib/http.js";
import { dateKeyFromIso } from "../lib/date.js";
import type { AiEvaluationResult, StudyRecord } from "../types.js";

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const OPENAI_MODEL = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";

function buildPrompt(records: StudyRecord[]) {
  const recordLines = records.map((record) => ({
    date: dateKeyFromIso(record.startAt),
    durationMinutes: record.durationMinutes,
    genre: record.genre,
    comment: record.comment,
  }));

  return [
    "あなたは学習コーチです。",
    "渡された学習記録をもとに日本語で振り返りを作成してください。",
    "必ず JSON のみを返してください。Markdown や補足説明は禁止です。",
    "返却 JSON スキーマは以下です。",
    JSON.stringify(
      {
        summary: "string",
        goodPoints: ["string"],
        improvements: ["string"],
        actions: ["string"],
        nextRecommendation: "string",
      },
      null,
      2,
    ),
    "学習記録:",
    JSON.stringify(recordLines, null, 2),
  ].join("\n");
}

function validateAiResult(payload: unknown): AiEvaluationResult {
  if (
    typeof payload === "object" &&
    payload !== null &&
    typeof (payload as Record<string, unknown>).summary === "string" &&
    Array.isArray((payload as Record<string, unknown>).goodPoints) &&
    Array.isArray((payload as Record<string, unknown>).improvements) &&
    Array.isArray((payload as Record<string, unknown>).actions) &&
    typeof (payload as Record<string, unknown>).nextRecommendation === "string"
  ) {
    return payload as AiEvaluationResult;
  }
  throw new AppError("AI 応答の JSON 形式が不正です。", 500);
}

function extractOutputText(payload: unknown): string | null {
  if (
    typeof payload === "object" &&
    payload !== null &&
    typeof (payload as { output_text?: unknown }).output_text === "string"
  ) {
    return (payload as { output_text: string }).output_text;
  }

  if (
    typeof payload === "object" &&
    payload !== null &&
    Array.isArray((payload as { output?: unknown[] }).output)
  ) {
    for (const item of (payload as { output: unknown[] }).output) {
      if (
        typeof item === "object" &&
        item !== null &&
        Array.isArray((item as { content?: unknown[] }).content)
      ) {
        for (const content of (item as { content: unknown[] }).content) {
          if (
            typeof content === "object" &&
            content !== null &&
            typeof (content as { text?: unknown }).text === "string"
          ) {
            return (content as { text: string }).text;
          }
        }
      }
    }
  }

  return null;
}

export async function evaluateRecords(records: StudyRecord[]) {
  if (records.length === 0) {
    return { message: "対象期間に学習記録がないため評価できません。" };
  }

  if (!OPENAI_API_KEY) {
    throw new AppError("OPENAI_API_KEY が設定されていません。", 500);
  }

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      input: [
        {
          role: "system",
          content: [{ type: "input_text", text: "日本語で簡潔に評価してください。" }],
        },
        {
          role: "user",
          content: [{ type: "input_text", text: buildPrompt(records) }],
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "study_evaluation",
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["summary", "goodPoints", "improvements", "actions", "nextRecommendation"],
            properties: {
              summary: { type: "string" },
              goodPoints: { type: "array", items: { type: "string" } },
              improvements: { type: "array", items: { type: "string" } },
              actions: { type: "array", items: { type: "string" } },
              nextRecommendation: { type: "string" },
            },
          },
        },
      },
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new AppError(`OpenAI API の呼び出しに失敗しました: ${text}`, 500);
  }

  const payload = (await response.json()) as unknown;
  const outputText = extractOutputText(payload);

  if (!outputText) {
    throw new AppError("AI 応答を取得できませんでした。", 500);
  }

  return validateAiResult(JSON.parse(outputText));
}
