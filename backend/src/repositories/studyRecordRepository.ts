import {
  DeleteCommand,
  PutCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import { AppError } from "../lib/http.js";
import type { StudyRecord } from "../types.js";
import { documentClient } from "./sharedClient.js";

const tableName = process.env.DYNAMODB_TABLE_NAME;

if (!tableName) {
  throw new Error("DYNAMODB_TABLE_NAME is required");
}

export async function createStudyRecord(record: StudyRecord) {
  await documentClient.send(
    new PutCommand({
      TableName: tableName,
      Item: record,
    }),
  );
}

export async function listRecordsByDateRange(userId: string, fromIso: string, toIso: string) {
  const result = await documentClient.send(
    new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: "userId = :userId AND startAt BETWEEN :fromIso AND :toIso",
      ExpressionAttributeValues: {
        ":userId": userId,
        ":fromIso": fromIso,
        ":toIso": toIso,
      },
    }),
  );
  return (result.Items ?? []) as StudyRecord[];
}

export async function listAllRecords(userId: string) {
  const result = await documentClient.send(
    new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: "userId = :userId",
      ExpressionAttributeValues: {
        ":userId": userId,
      },
    }),
  );
  return (result.Items ?? []) as StudyRecord[];
}

export async function getRecordByRecordId(recordId: string) {
  const result = await documentClient.send(
    new QueryCommand({
      TableName: tableName,
      IndexName: "RecordIdIndex",
      KeyConditionExpression: "recordId = :recordId",
      ExpressionAttributeValues: {
        ":recordId": recordId,
      },
    }),
  );

  const record = (result.Items ?? [])[0] as StudyRecord | undefined;
  if (!record) {
    throw new AppError("対象の学習記録が見つかりません。", 404);
  }
  return record;
}

export async function replaceRecord(previous: StudyRecord, next: StudyRecord) {
  await documentClient.send(
    new DeleteCommand({
      TableName: tableName,
      Key: {
        userId: previous.userId,
        startAt: previous.startAt,
      },
    }),
  );

  await documentClient.send(
    new PutCommand({
      TableName: tableName,
      Item: next,
    }),
  );
}

export async function deleteRecord(record: StudyRecord) {
  await documentClient.send(
    new DeleteCommand({
      TableName: tableName,
      Key: {
        userId: record.userId,
        startAt: record.startAt,
      },
    }),
  );
}
