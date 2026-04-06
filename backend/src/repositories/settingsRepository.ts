import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import type { GenreSettings } from "../types.js";
import { documentClient } from "./sharedClient.js";

const settingsTableName = process.env.SETTINGS_TABLE_NAME;

if (!settingsTableName) {
  throw new Error("SETTINGS_TABLE_NAME is required");
}

export async function getGenreSettings(userId: string) {
  const result = await documentClient.send(
    new GetCommand({
      TableName: settingsTableName,
      Key: {
        userId,
        settingKey: "genres",
      },
    }),
  );
  return (result.Item as GenreSettings | undefined) ?? null;
}

export async function putGenreSettings(settings: GenreSettings) {
  await documentClient.send(
    new PutCommand({
      TableName: settingsTableName,
      Item: settings,
    }),
  );
}

