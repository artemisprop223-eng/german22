"use client";

import { useEffect, useState } from "react";

import {
  getApiKeyStatus,
  getStoredApiKey,
  saveApiKey,
} from "@/actions/settings-actions";

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Something went wrong. Please try again.";
}

export function SettingsForm() {
  const [apiKey, setApiKey] = useState("");
  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isActive = true;

    void (async () => {
      try {
        const apiKeyStatus = await getApiKeyStatus();

        if (!isActive) {
          return;
        }

        setHasSavedKey(apiKeyStatus.hasApiKey);

        if (apiKeyStatus.source === "settings") {
          const storedKey = await getStoredApiKey();

          if (!isActive) {
            return;
          }

          if (storedKey) {
            setApiKey(storedKey);
          }
        }

        if (apiKeyStatus.source === "environment") {
          setHasSavedKey(true);
        }
      } catch (error) {
        if (isActive) {
          setErrorMessage(getErrorMessage(error));
        }
      } finally {
        if (isActive) {
          setIsLoading(false);
        }
      }
    })();

    return () => {
      isActive = false;
    };
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSuccessMessage(null);
    setErrorMessage(null);
    setIsSaving(true);

    try {
      await saveApiKey(apiKey);
      setHasSavedKey(true);
      setSuccessMessage("API key saved for local development.");
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="rounded-[32px] border border-[#e0ebe4] bg-[linear-gradient(180deg,#fffefb_0%,#f1f7f3_100%)] p-8 shadow-[0_36px_80px_-46px_rgba(35,78,61,0.32)] sm:p-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.26em] text-stone-500">
            API Key
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-stone-900">
            Keep your local AI access quiet and ready
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-stone-500">
            Production should use{" "}
            <code className="rounded bg-white/80 px-2 py-1 font-mono text-[0.9em] text-stone-700">
              OPENAI_API_KEY
            </code>{" "}
            in the deployment environment. Saving here keeps a local fallback for development.
          </p>
        </div>

        <div
          className={`rounded-full border px-4 py-2 text-sm font-medium shadow-[0_18px_38px_-28px_rgba(41,37,36,0.28)] ${
            hasSavedKey
              ? "border-[#dbe8df] bg-[#edf7f2] text-emerald-700"
              : "border-white/85 bg-white/80 text-stone-600"
          }`}
        >
          {hasSavedKey ? "Saved Successfully" : isLoading ? "Checking..." : "Not saved"}
        </div>
      </div>

      <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
        <div className="space-y-3">
          <label className="block">
            <span className="mb-2 block text-sm font-medium text-stone-700">
              API Key
            </span>
            <input
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder="sk-..."
              autoComplete="off"
              className="w-full rounded-2xl border border-white/85 bg-white/85 px-5 py-4 text-sm text-stone-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] outline-none transition placeholder:text-stone-400 focus:border-[#dbe8df] focus:bg-white"
            />
          </label>
          <p className="text-sm leading-relaxed text-stone-500">
            Needed for import, audio, and analysis. Wird fur Import, Audio und Analyse verwendet.
          </p>
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="inline-flex items-center justify-center rounded-full bg-amber-700 px-6 py-3 text-sm font-medium text-white shadow-[0_20px_44px_-34px_rgba(146,64,14,0.5)] transition hover:bg-amber-800 disabled:cursor-not-allowed disabled:bg-amber-400"
        >
          {isSaving ? "Saving..." : "Save Settings"}
        </button>
      </form>

      {successMessage ? (
        <p className="mt-5 rounded-2xl border border-[#dbe8df] bg-[#edf7f2] px-4 py-3 text-sm text-emerald-700">
          {successMessage}
        </p>
      ) : null}

      {errorMessage ? (
        <p className="mt-5 rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {errorMessage}
        </p>
      ) : null}
    </section>
  );
}
