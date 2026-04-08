"use server";

import OpenAI from "openai";

import { getConfiguredApiKey } from "./settings-actions";

export type PhraseAnalysisResult = {
  contextAwareExplanation: string;
  directTranslation: string;
  grammarExplanation: string;
};

const phraseAnalysisSchema = {
  name: "phrase_analysis",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      directTranslation: {
        type: "string",
      },
      grammarExplanation: {
        type: "string",
      },
      contextAwareExplanation: {
        type: "string",
      },
    },
    required: [
      "directTranslation",
      "grammarExplanation",
      "contextAwareExplanation",
    ],
  },
} as const;

function isPhraseAnalysisResult(value: unknown): value is PhraseAnalysisResult {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<PhraseAnalysisResult>;

  return (
    typeof candidate.directTranslation === "string" &&
    typeof candidate.grammarExplanation === "string" &&
    typeof candidate.contextAwareExplanation === "string"
  );
}

function normalizeDirectTranslationText(text: string): string {
  const trimmedText = text.trim();
  const quotedTranslationMatch = trimmedText.match(
    /translates to\s+["“](.+?)["”][.!?]?$/i,
  );

  if (quotedTranslationMatch?.[1]) {
    return quotedTranslationMatch[1].trim();
  }

  const unquotedTranslationMatch = trimmedText.match(/translates to\s+(.+?)[.!?]?$/i);

  if (unquotedTranslationMatch?.[1]) {
    return unquotedTranslationMatch[1].trim().replace(/^["“]|["”]$/g, "");
  }

  return trimmedText.replace(/^["“]|["”]$/g, "");
}

export async function analyzeCustomPhrase(
  phrase: string,
  contextSentence: string,
): Promise<PhraseAnalysisResult> {
  const normalizedPhrase = phrase.trim();
  const normalizedContext = contextSentence.trim();

  if (!normalizedPhrase) {
    throw new Error("Please select a phrase to analyze.");
  }

  if (!normalizedContext) {
    throw new Error("A surrounding sentence is required for analysis.");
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
    temperature: 0,
    max_tokens: 120,
    messages: [
      {
        role: "system",
        content:
          "You are a concise German tutor. Always answer in English. Return an ultra-short literal translation, one brief grammar note, and one short explanation of what the phrase is doing in this exact sentence.",
      },
      {
        role: "user",
        content: [
          "Analyze this custom-selected German phrase inside its sentence context.",
          `Phrase: ${normalizedPhrase}`,
          `Context sentence: ${normalizedContext}`,
          "Be extremely concise.",
          "directTranslation: 2 to 6 words.",
          "grammarExplanation: one short sentence.",
          "contextAwareExplanation: one short sentence about the phrase's meaning or role in this exact sentence.",
          "Return only the requested structured output.",
        ].join("\n"),
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: phraseAnalysisSchema,
    },
  });

  const message = completion.choices[0]?.message;

  if (message?.refusal) {
    throw new Error(message.refusal);
  }

  if (!message?.content) {
    throw new Error("The model did not return a phrase analysis.");
  }

  const parsedResult: unknown = JSON.parse(message.content);

  if (!isPhraseAnalysisResult(parsedResult)) {
    throw new Error("The model returned analysis data in an unexpected format.");
  }

  return {
    ...parsedResult,
    directTranslation: normalizeDirectTranslationText(
      parsedResult.directTranslation,
    ),
  };
}

export async function analyzePhrase(
  phrase: string,
  contextSentence: string,
): Promise<PhraseAnalysisResult> {
  return analyzeCustomPhrase(phrase, contextSentence);
}
