import "server-only";

type EnvVarName = "BLOB_READ_WRITE_TOKEN" | "DATABASE_URL" | "OPENAI_API_KEY";

export function getOptionalEnv(name: EnvVarName): string | null {
  const value = process.env[name]?.trim();

  return value ? value : null;
}

export function getRequiredEnv(name: EnvVarName, message?: string): string {
  const value = getOptionalEnv(name);

  if (!value) {
    throw new Error(message ?? `${name} is required.`);
  }

  return value;
}
