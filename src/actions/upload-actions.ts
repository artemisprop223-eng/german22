"use server";

import { randomUUID } from "node:crypto";

import OpenAI from "openai";
import type { TranscriptionSegment } from "openai/resources/audio/transcriptions";

import { db } from "@/db";
import { documents, sentences } from "@/db/schema";
import { deleteBlobIfPresent } from "@/lib/blob-storage";
import {
  formatMediaFileSize,
  isSupportedLocalMediaUpload,
  isWithinWhisperUploadLimit,
  maxWhisperUploadSizeLabel,
  resolveUploadFileExtension,
} from "@/lib/local-media";
import {
  buildWhisperTranscriptChunks,
  createUploadDocumentTitle,
  getSourceLanguageLabel,
  translateSourceTranscriptToGermanEnglish,
  type TranslatedTimedTranscriptChunk,
} from "@/lib/timed-transcript";
import { countWords } from "@/lib/word-count";

import { getConfiguredApiKey } from "./settings-actions";
import { logWordsRead } from "./stats-actions";

export type TranscribeAndProcessInput = {
  blobUrl: string;
  fileName: string;
  mimeType: string;
  size: number;
};

export type TranscribeAndProcessResult = {
  documentId: string;
  localFilePath: string;
  sentenceCount: number;
  title: string;
};

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "The upload could not be processed.";
}

function isTranscriptionSegment(
  value: TranscriptionSegment | undefined,
): value is TranscriptionSegment {
  return Boolean(
    value &&
      typeof value.text === "string" &&
      typeof value.start === "number" &&
      Number.isFinite(value.start) &&
      typeof value.end === "number" &&
      Number.isFinite(value.end),
  );
}

function isVercelBlobUrl(url: string): boolean {
  try {
    const parsedUrl = new URL(url);

    return (
      parsedUrl.protocol === "https:" &&
      parsedUrl.hostname.includes(".blob.vercel-storage.com")
    );
  } catch {
    return false;
  }
}

async function fetchBlobBackedFile(input: TranscribeAndProcessInput): Promise<File> {
  const response = await fetch(input.blobUrl, {
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error("The uploaded media could not be downloaded from storage.");
  }

  const contentType =
    input.mimeType.trim() ||
    response.headers.get("content-type")?.trim() ||
    "application/octet-stream";

  return new File([await response.arrayBuffer()], input.fileName, {
    type: contentType,
  });
}

export async function transcribeAndProcess(
  input: TranscribeAndProcessInput,
): Promise<TranscribeAndProcessResult> {
  const normalizedBlobUrl = input.blobUrl.trim();
  const normalizedFileName = input.fileName.trim();
  const normalizedMimeType = input.mimeType.trim();

  if (!normalizedBlobUrl || !isVercelBlobUrl(normalizedBlobUrl)) {
    throw new Error("Please upload a valid audio or video file first.");
  }

  if (!normalizedFileName) {
    throw new Error("The uploaded file name is missing.");
  }

  if (!Number.isFinite(input.size) || input.size <= 0) {
    throw new Error("The uploaded file is empty.");
  }

  if (!isWithinWhisperUploadLimit(input.size)) {
    throw new Error(
      `This file is ${formatMediaFileSize(input.size)}. OpenAI Whisper currently accepts files up to ${maxWhisperUploadSizeLabel} per upload, so please try a smaller media file.`,
    );
  }

  if (!isSupportedLocalMediaUpload(normalizedFileName, normalizedMimeType)) {
    throw new Error(
      "Unsupported file format. Upload mp4, mp3, m4a, wav, webm, ogg, flac, mpeg, or mpga.",
    );
  }

  const fileExtension = resolveUploadFileExtension(
    normalizedFileName,
    normalizedMimeType,
  );

  if (!fileExtension) {
    throw new Error("Could not determine a valid file extension for the upload.");
  }

  const apiKey = await getConfiguredApiKey();

  if (!apiKey?.trim()) {
    throw new Error(
      "Please configure OPENAI_API_KEY or save your API key in Settings first.",
    );
  }

  const uploadedFile = await fetchBlobBackedFile({
    ...input,
    blobUrl: normalizedBlobUrl,
    fileName: normalizedFileName,
    mimeType: normalizedMimeType,
  });

  const openai = new OpenAI({
    apiKey,
  });

  let transcription;

  try {
    transcription = await openai.audio.transcriptions.create({
      file: uploadedFile,
      model: "whisper-1",
      response_format: "verbose_json",
      timestamp_granularities: ["segment"],
    });
  } catch (error) {
    await deleteBlobIfPresent(normalizedBlobUrl);

    if (
      error instanceof Error &&
      /25\s*mb|too large|maximum content size|content size limit/i.test(
        error.message,
      )
    ) {
      throw new Error(
        `OpenAI Whisper rejected the upload because it is larger than ${maxWhisperUploadSizeLabel}. Please try a smaller media file.`,
      );
    }

    throw new Error(`AI transcription failed: ${getErrorMessage(error)}`);
  }

  const transcriptionSegments = (transcription.segments ?? []).filter(
    isTranscriptionSegment,
  );

  if (transcriptionSegments.length === 0) {
    await deleteBlobIfPresent(normalizedBlobUrl);
    throw new Error("Whisper did not return any timestamped segments for this file.");
  }

  const transcriptChunks = buildWhisperTranscriptChunks(transcriptionSegments);

  if (transcriptChunks.length === 0) {
    await deleteBlobIfPresent(normalizedBlobUrl);
    throw new Error("The transcription could not be turned into readable transcript chunks.");
  }

  const documentId = randomUUID();
  let documentPersisted = false;
  let translatedChunks: TranslatedTimedTranscriptChunk[];

  try {
    translatedChunks = await translateSourceTranscriptToGermanEnglish(
      apiKey,
      transcriptChunks,
      getSourceLanguageLabel(transcription.language),
    );

    const documentTitle = createUploadDocumentTitle(
      normalizedFileName,
      translatedChunks[0]?.original,
    );

    await db.transaction(async (tx) => {
      await tx.insert(documents).values({
        id: documentId,
        title: documentTitle,
        sourceLanguage: "German",
        targetLanguage: "English",
        status: "ready",
        localFilePath: normalizedBlobUrl,
      });

      await tx.insert(sentences).values(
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

    documentPersisted = true;
 
    const totalWordsRead = translatedChunks.reduce(
      (total, chunk) => total + countWords(chunk.original),
      0,
    );

    await logWordsRead(totalWordsRead);

    return {
      documentId,
      localFilePath: normalizedBlobUrl,
      sentenceCount: translatedChunks.length,
      title: documentTitle,
    };
  } catch (error) {
    if (!documentPersisted) {
      await deleteBlobIfPresent(normalizedBlobUrl);
    }

    throw error;
  }
}
