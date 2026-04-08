import OpenAI from "openai";

import { createReadableDocumentTitle, createReadableFileTitle } from "@/lib/document-titles";

type StructuredTimedTranscriptResponse = {
  aligned_chunks: TranslatedTimedTranscriptChunk[];
};

export type TimedTranscriptChunk = {
  order: number;
  original: string;
  startTime: number;
  duration: number;
};

export type TimestampedTextSegment = {
  end: number;
  start: number;
  text: string;
};

export type TranslatedTimedTranscriptChunk = TimedTranscriptChunk & {
  translation: string;
};

const alignedTimedTranscriptSchema = {
  name: "aligned_timed_transcript_chunks",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      aligned_chunks: {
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
            startTime: {
              type: "number",
            },
            duration: {
              type: "number",
            },
          },
          required: [
            "order",
            "original",
            "translation",
            "startTime",
            "duration",
          ],
        },
      },
    },
    required: ["aligned_chunks"],
  },
} as const;

export function normalizeTranscriptText(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;!?])/g, "$1")
    .trim();
}

export function getSourceLanguageLabel(lang?: string): string {
  switch (lang) {
    case "de":
      return "German";
    case "en":
      return "English";
    case "es":
      return "Spanish";
    case "fr":
      return "French";
    case "pt":
      return "Portuguese";
    default:
      return lang ? lang.toUpperCase() : "Transcript";
  }
}

export function buildWhisperTranscriptChunks(
  segments: TimestampedTextSegment[],
): TimedTranscriptChunk[] {
  return segments
    .map((segment, index) => {
      const normalizedText = normalizeTranscriptText(segment.text);

      if (!normalizedText) {
        return null;
      }

      return {
        order: index + 1,
        original: normalizedText,
        startTime: Number(segment.start.toFixed(3)),
        duration: Number(Math.max(segment.end - segment.start, 0.4).toFixed(3)),
      };
    })
    .filter((chunk): chunk is TimedTranscriptChunk => chunk !== null);
}

export function createUploadDocumentTitle(
  fileName: string,
  firstChunk?: string,
): string {
  const chunkTitle = createReadableDocumentTitle(firstChunk ?? "", "");

  if (chunkTitle) {
    return chunkTitle;
  }

  return createReadableFileTitle(fileName);
}

function isStructuredTimedTranscriptResponse(
  value: unknown,
): value is StructuredTimedTranscriptResponse {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as { aligned_chunks?: unknown };

  if (!Array.isArray(candidate.aligned_chunks)) {
    return false;
  }

  return candidate.aligned_chunks.every((item) => {
    if (!item || typeof item !== "object") {
      return false;
    }

    const chunk = item as Partial<TranslatedTimedTranscriptChunk>;

    return (
      Number.isInteger(chunk.order) &&
      typeof chunk.original === "string" &&
      typeof chunk.translation === "string" &&
      typeof chunk.startTime === "number" &&
      Number.isFinite(chunk.startTime) &&
      typeof chunk.duration === "number" &&
      Number.isFinite(chunk.duration)
    );
  });
}

async function requestAlignedTranscriptChunks({
  apiKey,
  chunks,
  systemPrompt,
  userInstructions,
}: {
  apiKey: string;
  chunks: TimedTranscriptChunk[];
  systemPrompt: string;
  userInstructions: string[];
}): Promise<TranslatedTimedTranscriptChunk[]> {
  if (chunks.length === 0) {
    throw new Error("No transcript chunks were available to translate.");
  }

  const openai = new OpenAI({
    apiKey,
  });

  const completion = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      {
        role: "system",
        content: systemPrompt,
      },
      {
        role: "user",
        content: [...userInstructions, "", JSON.stringify(chunks)].join("\n"),
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: alignedTimedTranscriptSchema,
    },
  });

  const message = completion.choices[0]?.message;

  if (message?.refusal) {
    throw new Error(message.refusal);
  }

  if (!message?.content) {
    throw new Error("The model did not return translated transcript chunks.");
  }

  const parsedResponse: unknown = JSON.parse(message.content);

  if (!isStructuredTimedTranscriptResponse(parsedResponse)) {
    throw new Error("The model returned transcript data in an unexpected format.");
  }

  if (parsedResponse.aligned_chunks.length !== chunks.length) {
    throw new Error("The model returned an incomplete aligned transcript.");
  }

  const chunkByOrder = new Map(chunks.map((chunk) => [chunk.order, chunk]));

  return parsedResponse.aligned_chunks
    .map((chunk) => {
      const sourceChunk = chunkByOrder.get(chunk.order);

      if (!sourceChunk) {
        throw new Error("The model returned transcript chunks in an unexpected order.");
      }

      const normalizedOriginal = chunk.original.trim();
      const normalizedTranslation = chunk.translation.trim();

      if (!normalizedOriginal || !normalizedTranslation) {
        throw new Error("The model returned an empty text field for part of the transcript.");
      }

      return {
        ...sourceChunk,
        original: normalizedOriginal,
        translation: normalizedTranslation,
      };
    })
    .sort((left, right) => left.order - right.order);
}

export async function translateGermanTranscriptChunks(
  apiKey: string,
  chunks: TimedTranscriptChunk[],
): Promise<TranslatedTimedTranscriptChunk[]> {
  return requestAlignedTranscriptChunks({
    apiKey,
    chunks,
    systemPrompt:
      "You translate German transcript chunks into highly natural English. Keep order, preserve the original German transcript text exactly, and copy startTime and duration exactly from the input. Return only the requested structured output.",
    userInstructions: [
      "Translate these German transcript chunks into highly natural English.",
      "Keep the order, original, startTime, and duration exactly as provided.",
      "The `original` field is German.",
      "The `translation` field must be English.",
      "Only translate the `translation` field.",
    ],
  });
}

export async function translateSourceTranscriptToGermanEnglish(
  apiKey: string,
  chunks: TimedTranscriptChunk[],
  sourceLanguageLabel: string,
): Promise<TranslatedTimedTranscriptChunk[]> {
  return requestAlignedTranscriptChunks({
    apiKey,
    chunks,
    systemPrompt:
      "You turn transcript chunks into aligned German and English study pairs. Keep order and copy startTime and duration exactly from the input. The `original` field must always be natural German. The `translation` field must always be natural English. If the spoken text is already German, preserve it as closely as possible in `original`. Return only the requested structured output.",
    userInstructions: [
      `The uploaded media was transcribed from ${sourceLanguageLabel}.`,
      "Convert these timed transcript chunks into aligned German and English study pairs.",
      "Keep the order, startTime, and duration exactly as provided.",
      "The `original` field must be German.",
      "The `translation` field must be English.",
      "If the transcript is already German, preserve its wording in `original` as closely as possible.",
      "Only rewrite the text fields.",
    ],
  });
}
