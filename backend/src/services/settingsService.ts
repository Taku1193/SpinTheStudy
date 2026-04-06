import { validateGenreSettingsInput } from "../lib/validation.js";
import { getGenreSettings, putGenreSettings } from "../repositories/settingsRepository.js";
import type { GenreSettingsInput } from "../types.js";

const defaultGenres = ["AWS", "TypeScript", "資格学習", "英語", "その他"];

export async function listGenres(userId: string) {
  const settings = await getGenreSettings(userId);
  return { genres: settings?.genres ?? defaultGenres };
}

export async function saveGenres(userId: string, input: GenreSettingsInput) {
  const genres = validateGenreSettingsInput(input);
  await putGenreSettings({
    userId,
    settingKey: "genres",
    genres,
    updatedAt: new Date().toISOString(),
  });
  return { genres };
}
