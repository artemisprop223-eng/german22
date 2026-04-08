"use server";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { settings } from "@/db/schema";
import { getOptionalEnv } from "@/lib/server-env";

const OPENAI_API_KEY_SETTING = "OPENAI_API_KEY" as const;
type ApiKeySource = "environment" | "settings" | "none";

async function getStoredApiKeyValue(): Promise<string | null> {
  const [storedApiKey] = await db
    .select({
      value: settings.value,
    })
    .from(settings)
    .where(eq(settings.key, OPENAI_API_KEY_SETTING))
    .limit(1);

  return storedApiKey?.value ?? null;
}

export async function saveApiKey(key: string): Promise<void> {
  const trimmedKey = key.trim();

  if (!trimmedKey) {
    throw new Error("Please enter an API key.");
  }

  await db
    .insert(settings)
    .values({
      key: OPENAI_API_KEY_SETTING,
      value: trimmedKey,
    })
    .onConflictDoUpdate({
      target: settings.key,
      set: {
        value: trimmedKey,
      },
    });
}

export async function getConfiguredApiKey(): Promise<string | null> {
  const environmentApiKey = getOptionalEnv("OPENAI_API_KEY");

  if (environmentApiKey) {
    return environmentApiKey;
  }

  return getStoredApiKeyValue();
}

export async function getApiKeyStatus(): Promise<{
  hasApiKey: boolean;
  source: ApiKeySource;
}> {
  const environmentApiKey = getOptionalEnv("OPENAI_API_KEY");

  if (environmentApiKey) {
    return {
      hasApiKey: true,
      source: "environment",
    };
  }

  const storedApiKey = await getStoredApiKeyValue();

  if (storedApiKey?.trim()) {
    return {
      hasApiKey: true,
      source: "settings",
    };
  }

  return {
    hasApiKey: false,
    source: "none",
  };
}

export async function getStoredApiKey(): Promise<string | null> {
  const apiKeyStatus = await getApiKeyStatus();

  if (apiKeyStatus.source !== "settings") {
    return null;
  }

  return getStoredApiKeyValue();
}
