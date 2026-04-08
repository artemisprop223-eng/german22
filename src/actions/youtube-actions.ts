"use server";

import { randomUUID } from "node:crypto";

import {
  YoutubeTranscriptDisabledError,
  YoutubeTranscriptNotAvailableError,
  YoutubeTranscriptTooManyRequestError,
  YoutubeTranscriptVideoUnavailableError,
  fetchTranscript,
  type TranscriptResponse,
} from "youtube-transcript";

import { db } from "@/db";
import { documents, sentences } from "@/db/schema";
import {
  getSourceLanguageLabel,
  normalizeTranscriptText,
  translateGermanTranscriptChunks,
  type TimedTranscriptChunk,
} from "@/lib/timed-transcript";
import { countWords } from "@/lib/word-count";

import { getConfiguredApiKey } from "./settings-actions";
import { logWordsRead } from "./stats-actions";

export type IngestYouTubeResult = {
  documentId: string;
  sentenceCount: number;
  videoId: string;
};

function extractYouTubeVideoId(url: string): string {
  const normalizedUrl = url.trim();

  if (/^[a-zA-Z0-9_-]{11}$/.test(normalizedUrl)) {
    return normalizedUrl;
  }

  try {
    const parsedUrl = new URL(normalizedUrl);
    const hostname = parsedUrl.hostname.replace(/^www\./, "");

    if (hostname === "youtu.be") {
      return parsedUrl.pathname.replace("/", "").slice(0, 11);
    }

    if (
      hostname === "youtube.com" ||
      hostname === "m.youtube.com" ||
      hostname === "music.youtube.com"
    ) {
      const videoId = parsedUrl.searchParams.get("v");

      if (videoId) {
        return videoId.slice(0, 11);
      }

      const [, section, id] = parsedUrl.pathname.split("/");

      if (
        id &&
        ["embed", "shorts", "live", "v"].includes(section ?? "")
      ) {
        return id.slice(0, 11);
      }
    }
  } catch {
    const fallbackMatch = normalizedUrl.match(
      /(?:youtu\.be\/|v=|\/embed\/|\/shorts\/|\/live\/)([a-zA-Z0-9_-]{11})/,
    );

    if (fallbackMatch) {
      return fallbackMatch[1];
    }
  }

  throw new Error("Please enter a valid YouTube URL.");
}

function getTimeScale(transcript: TranscriptResponse[]): number {
  const maxDuration = Math.max(...transcript.map((item) => item.duration), 0);

  return maxDuration > 60 ? 1000 : 1;
}

function buildTranscriptChunks(transcript: TranscriptResponse[]): TimedTranscriptChunk[] {
  const timeScale = getTimeScale(transcript);
  const normalizedEntries = transcript
    .map((entry) => ({
      text: normalizeTranscriptText(entry.text),
      startTime: entry.offset / timeScale,
      duration: entry.duration / timeScale,
    }))
    .filter((entry) => entry.text.length > 0);

  const chunks: TimedTranscriptChunk[] = [];
  let buffer: {
    original: string;
    startTime: number;
    duration: number;
  } | null = null;

  for (let index = 0; index < normalizedEntries.length; index += 1) {
    const entry = normalizedEntries[index];
    const nextEntry = normalizedEntries[index + 1] ?? null;

    if (!buffer) {
      buffer = {
        original: entry.text,
        startTime: entry.startTime,
        duration: entry.duration,
      };
    } else {
      buffer.original = normalizeTranscriptText(`${buffer.original} ${entry.text}`);
      buffer.duration += entry.duration;
    }

    const gapToNext = nextEntry
      ? nextEntry.startTime - (entry.startTime + entry.duration)
      : null;

    const shouldFlush =
      /[.!?…]["')\]]*$/.test(buffer.original) ||
      buffer.original.length >= 170 ||
      buffer.duration >= 12 ||
      gapToNext === null ||
      (gapToNext !== null && gapToNext > 1.8);

    if (shouldFlush) {
      chunks.push({
        order: chunks.length + 1,
        original: buffer.original,
        startTime: Number(buffer.startTime.toFixed(3)),
        duration: Number(buffer.duration.toFixed(3)),
      });

      buffer = null;
    }
  }

  if (buffer) {
    chunks.push({
      order: chunks.length + 1,
      original: buffer.original,
      startTime: Number(buffer.startTime.toFixed(3)),
      duration: Number(buffer.duration.toFixed(3)),
    });
  }

  return chunks;
}

function createYouTubeDocumentTitle(videoId: string, firstChunk?: string): string {
  if (!firstChunk) {
    return `YouTube ${videoId}`;
  }

  const trimmed = firstChunk.trim();

  if (trimmed.length <= 58) {
    return `YouTube · ${trimmed}`;
  }

  return `YouTube · ${trimmed.slice(0, 55).trimEnd()}...`;
}

function mapTranscriptError(error: unknown): Error {
  if (
    error instanceof YoutubeTranscriptDisabledError ||
    error instanceof YoutubeTranscriptNotAvailableError
  ) {
    return new Error(
      "This YouTube video does not have captions available. Try another video with CC enabled.",
    );
  }

  if (error instanceof YoutubeTranscriptVideoUnavailableError) {
    return new Error("This YouTube video is unavailable.");
  }

  if (error instanceof YoutubeTranscriptTooManyRequestError) {
    return new Error(
      "YouTube temporarily blocked transcript requests. Please try again in a little while.",
    );
  }

  if (error instanceof Error) {
    return error;
  }

  return new Error("Unable to fetch the YouTube transcript.");
}

export async function ingestYouTubeVideo(url: string): Promise<IngestYouTubeResult> {
  const normalizedUrl = url.trim();

  if (!normalizedUrl) {
    throw new Error("Please paste a YouTube URL.");
  }

  const apiKey = await getConfiguredApiKey();

  if (!apiKey?.trim()) {
    throw new Error(
      "Please configure OPENAI_API_KEY or save your API key in Settings first.",
    );
  }

  const videoId = extractYouTubeVideoId(normalizedUrl);

  let transcript: TranscriptResponse[];

  try {
    transcript = await fetchTranscript(videoId);
  } catch (error) {
    throw mapTranscriptError(error);
  }

  if (transcript.length === 0) {
    throw new Error("This YouTube video does not have transcript text to import.");
  }

  const chunks = buildTranscriptChunks(transcript);

  if (chunks.length === 0) {
    throw new Error("The transcript could not be grouped into readable chunks.");
  }

  const translatedChunks = await translateGermanTranscriptChunks(apiKey, chunks);

  const documentId = randomUUID();
  const sourceLanguage = getSourceLanguageLabel(transcript[0]?.lang);

  await db.transaction(async (tx) => {
    await tx
      .insert(documents)
      .values({
        id: documentId,
        title: createYouTubeDocumentTitle(videoId, translatedChunks[0]?.original),
        sourceLanguage,
        targetLanguage: "English",
        status: "ready",
        youtubeVideoId: videoId,
      });

    await tx
      .insert(sentences)
      .values(
        translatedChunks.map((chunk) => ({
          id: randomUUID(),
          documentId,
          sequenceOrder: chunk.order,
          originalText: chunk.original,
          translatedText: chunk.translation,
          audioFilePath: null,
          startTime: chunk.startTime,
          duration: chunk.duration,
        })),
      );
  });

  const totalWordsRead = translatedChunks.reduce(
    (total, chunk) => total + countWords(chunk.original),
    0,
  );

  await logWordsRead(totalWordsRead);

  return {
    documentId,
    sentenceCount: translatedChunks.length,
    videoId,
  };
}
