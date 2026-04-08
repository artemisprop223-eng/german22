"use server";

import { eq } from "drizzle-orm";
import OpenAI from "openai";

import { db } from "@/db";
import { documents, sentences } from "@/db/schema";
import { putPublicBlob } from "@/lib/blob-storage";

import { getSentencesForDocument } from "./db-actions";
import { getConfiguredApiKey } from "./settings-actions";

export type GenerateAudioResult = {
  documentId: string;
  documentTitle: string;
  generatedCount: number;
  skippedCount: number;
  totalCount: number;
};

const quickAudioVoiceByLanguage = {
  en: "alloy",
  de: "echo",
} as const;

const documentAudioVoice = "shimmer" as const;

export async function generateAudioForDocument(
  documentId: string,
): Promise<GenerateAudioResult> {
  const normalizedDocumentId = documentId.trim();

  if (!normalizedDocumentId) {
    throw new Error("A document ID is required.");
  }

  const apiKey = await getConfiguredApiKey();

  if (!apiKey?.trim()) {
    throw new Error(
      "Please configure OPENAI_API_KEY or save your API key in Settings first.",
    );
  }

  const [document] = await db
    .select({
      id: documents.id,
      title: documents.title,
    })
    .from(documents)
    .where(eq(documents.id, normalizedDocumentId))
    .limit(1);

  if (!document) {
    throw new Error("Document not found.");
  }

  const orderedSentences = await getSentencesForDocument(document.id);

  if (orderedSentences.length === 0) {
    throw new Error("No sentences were found for this document.");
  }

  const openai = new OpenAI({
    apiKey,
  });

  let generatedCount = 0;
  let skippedCount = 0;

  for (const sentence of orderedSentences) {
    if (sentence.audioFilePath) {
      skippedCount += 1;
      continue;
    }

    const speechResponse = await openai.audio.speech.create({
      model: "tts-1",
      voice: documentAudioVoice,
      input: sentence.translatedText,
      response_format: "mp3",
    });

    const audioBuffer = await speechResponse.arrayBuffer();
    const blob = await putPublicBlob({
      body: audioBuffer,
      contentType: "audio/mpeg",
      pathname: `audio/sentence-${sentence.id}.mp3`,
    });

    await db
      .update(sentences)
      .set({
        audioFilePath: blob.url,
      })
      .where(eq(sentences.id, sentence.id))
      ;

    generatedCount += 1;
  }

  return {
    documentId: document.id,
    documentTitle: document.title,
    generatedCount,
    skippedCount,
    totalCount: orderedSentences.length,
  };
}

export async function generateQuickAudio(
  text: string,
  language: "en" | "de",
): Promise<string> {
  const normalizedText = text.trim();

  if (!normalizedText) {
    throw new Error("Text is required to generate audio.");
  }

  const apiKey = await getConfiguredApiKey();

  if (!apiKey?.trim()) {
    throw new Error(
      "Please configure OPENAI_API_KEY or save your API key in Settings first.",
    );
  }

  const openai = new OpenAI({
    apiKey,
  });

  const speechResponse = await openai.audio.speech.create({
    model: "tts-1",
    voice: quickAudioVoiceByLanguage[language],
    input: normalizedText,
    response_format: "mp3",
  });

  const audioBuffer = Buffer.from(await speechResponse.arrayBuffer());
  const base64Audio = audioBuffer.toString("base64");

  return `data:audio/mp3;base64,${base64Audio}`;
}
