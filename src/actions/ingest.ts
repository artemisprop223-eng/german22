"use server";

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import OpenAI from "openai";

import { db } from "@/db";
import { documents, sentences } from "@/db/schema";
import { createReadableDocumentTitle } from "@/lib/document-titles";
import { countWords } from "@/lib/word-count";

import { generateAudioForDocument } from "./audio-actions";
import { getConfiguredApiKey } from "./settings-actions";
import { logWordsRead } from "./stats-actions";

type AlignedSentence = {
  order: number;
  original: string;
  translation: string;
};

type IngestResponse = {
  aligned_sentences: AlignedSentence[];
};

export type IngestResult = {
  documentId: string;
  sentenceCount: number;
  audioReadyCount: number;
  audioStatus: "ready" | "partial" | "unavailable";
};

const alignedSentencesSchema = {
  name: "aligned_sentences_response",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      aligned_sentences: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            order: {
              type: "integer",
            },
            original: {
              type: "string",
            },
            translation: {
              type: "string",
            },
          },
          required: ["order", "original", "translation"],
        },
      },
    },
    required: ["aligned_sentences"],
  },
} as const;

function isIngestResponse(value: unknown): value is IngestResponse {
  if (!value || typeof value !== "object") {
    return false;
  }

  const maybeResponse = value as { aligned_sentences?: unknown };

  if (!Array.isArray(maybeResponse.aligned_sentences)) {
    return false;
  }

  return maybeResponse.aligned_sentences.every((item) => {
    if (!item || typeof item !== "object") {
      return false;
    }

    const maybeSentence = item as Partial<AlignedSentence>;

    return (
      Number.isInteger(maybeSentence.order) &&
      typeof maybeSentence.original === "string" &&
      typeof maybeSentence.translation === "string"
    );
  });
}

export async function ingestEnglishText(rawText: string): Promise<IngestResult> {
  const normalizedText = rawText.trim();

  if (!normalizedText) {
    throw new Error("Please paste some English text to process.");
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

  const completion = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      {
        role: "system",
        content:
          "You translate English into highly natural German and align the result sentence by sentence. Preserve meaning and tone, keep the original English sentence text, and return only the requested structured output.",
      },
      {
        role: "user",
        content: [
          "Translate the following English text into highly natural German.",
          "Split it into aligned sentence pairs.",
          "For each pair, return:",
          "- order: the sentence order as an integer",
          "- original: the original English sentence",
          "- translation: the German translation",
          "",
          normalizedText,
        ].join("\n"),
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: alignedSentencesSchema,
    },
  });

  const message = completion.choices[0]?.message;

  if (message?.refusal) {
    throw new Error(message.refusal);
  }

  if (!message?.content) {
    throw new Error("The model did not return any translated sentences.");
  }

  const parsedResponse: unknown = JSON.parse(message.content);

  if (!isIngestResponse(parsedResponse)) {
    throw new Error("The model returned data in an unexpected format.");
  }

  const orderedSentences = [...parsedResponse.aligned_sentences].sort(
    (left, right) => left.order - right.order,
  );

  if (orderedSentences.length === 0) {
    throw new Error("The model did not return any translated sentences.");
  }

  const documentId = randomUUID();

  await db.transaction(async (tx) => {
    await tx
      .insert(documents)
      .values({
        id: documentId,
        title: createReadableDocumentTitle(normalizedText),
        sourceLanguage: "English",
        targetLanguage: "German",
        status: "ready",
      });

    await tx
      .insert(sentences)
      .values(
        orderedSentences.map((sentence) => ({
          id: randomUUID(),
          documentId,
          sequenceOrder: sentence.order,
          originalText: sentence.original,
          translatedText: sentence.translation,
          audioFilePath: null,
        })),
      );
  });

  const totalWordsRead = orderedSentences.reduce(
    (total, sentence) => total + countWords(sentence.translation),
    0,
  );

  await logWordsRead(totalWordsRead);

  try {
    await generateAudioForDocument(documentId);
  } catch (error) {
    console.error(`Failed to prepare document audio for ${documentId}:`, error);
  }

  const storedSentences = await db
    .select({
      audioFilePath: sentences.audioFilePath,
    })
    .from(sentences)
    .where(eq(sentences.documentId, documentId))
    ;

  const audioReadyCount = storedSentences.filter(
    (sentence) => Boolean(sentence.audioFilePath),
  ).length;

  const audioStatus =
    audioReadyCount === orderedSentences.length
      ? "ready"
      : audioReadyCount > 0
        ? "partial"
        : "unavailable";

  return {
    documentId,
    sentenceCount: orderedSentences.length,
    audioReadyCount,
    audioStatus,
  };
}
