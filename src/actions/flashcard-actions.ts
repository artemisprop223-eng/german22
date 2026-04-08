"use server";

import { randomUUID } from "node:crypto";

import { asc, count, desc, eq, like, lte, or } from "drizzle-orm";

import { db } from "@/db";
import { flashcards } from "@/db/schema";

import { logWordsPracticed } from "./stats-actions";

export type SavedFlashcard = typeof flashcards.$inferSelect;
export type DueFlashcard = typeof flashcards.$inferSelect;
export type FlashcardItemType = "phrase" | "sentence";
export type SaveFlashcardOptions = {
  itemType?: FlashcardItemType;
  sourceDocumentId?: string | null;
  sourceDocumentTitle?: string | null;
  frontLanguage?: "de" | "en" | null;
};
export type SavedSentenceRecord = Pick<
  SavedFlashcard,
  | "id"
  | "frontText"
  | "backText"
  | "contextSentence"
  | "explanation"
  | "sourceDocumentId"
  | "sourceDocumentTitle"
  | "frontLanguage"
  | "nextReviewDate"
  | "itemType"
>;

const DAY_IN_MS = 24 * 60 * 60 * 1000;

export async function saveFlashcard(
  phrase: string,
  translation: string,
  explanation: string,
  context: string,
  options?: SaveFlashcardOptions,
): Promise<SavedFlashcard> {
  return saveCustomFlashcard(phrase, translation, explanation, context, options);
}

export async function saveCustomFlashcard(
  phrase: string,
  translation: string,
  explanation: string,
  contextSentence: string,
  options: SaveFlashcardOptions = {},
): Promise<SavedFlashcard> {
  const normalizedPhrase = phrase.trim();
  const normalizedTranslation = translation.trim();
  const normalizedExplanation = explanation.trim();
  const normalizedContext = contextSentence.trim();
  const normalizedItemType = options.itemType ?? "phrase";
  const normalizedSourceDocumentId = options.sourceDocumentId?.trim() || null;
  const normalizedSourceDocumentTitle = options.sourceDocumentTitle?.trim() || null;
  const normalizedFrontLanguage = options.frontLanguage?.trim() || null;

  if (!normalizedPhrase) {
    throw new Error("Please select a phrase before saving a flashcard.");
  }

  if (!normalizedTranslation) {
    throw new Error("A translation is required to save a flashcard.");
  }

  if (!normalizedExplanation) {
    throw new Error("An explanation is required to save a flashcard.");
  }

  if (!normalizedContext) {
    throw new Error("A context sentence is required to save a flashcard.");
  }

  const [flashcard] = await db
    .insert(flashcards)
    .values({
      id: randomUUID(),
      frontText: normalizedPhrase,
      backText: normalizedTranslation,
      explanation: normalizedExplanation,
      contextSentence: normalizedContext,
      itemType: normalizedItemType,
      sourceDocumentId: normalizedSourceDocumentId,
      sourceDocumentTitle: normalizedSourceDocumentTitle,
      frontLanguage: normalizedFrontLanguage,
      nextReviewDate: Date.now(),
      interval: 0,
      easeFactor: 2.5,
      step: 0,
      createdAt: new Date().toISOString(),
    })
    .returning();

  if (!flashcard) {
    throw new Error("Failed to save the flashcard.");
  }

  return flashcard;
}

export async function getDueFlashcards(): Promise<DueFlashcard[]> {
  return db
    .select()
    .from(flashcards)
    .where(lte(flashcards.nextReviewDate, Date.now()))
    .orderBy(asc(flashcards.nextReviewDate));
}

export async function getDueFlashcardCount(): Promise<number> {
  const [result] = await db
    .select({
      total: count(),
    })
    .from(flashcards)
    .where(lte(flashcards.nextReviewDate, Date.now()))
    ;

  return Number(result?.total ?? 0);
}

export async function getFlashcardCount(): Promise<number> {
  const [result] = await db
    .select({
      total: count(),
    })
    .from(flashcards)
    ;

  return Number(result?.total ?? 0);
}

export async function getSavedSentenceFlashcards(): Promise<SavedSentenceRecord[]> {
  return db
    .select({
      id: flashcards.id,
      frontText: flashcards.frontText,
      backText: flashcards.backText,
      contextSentence: flashcards.contextSentence,
      explanation: flashcards.explanation,
      sourceDocumentId: flashcards.sourceDocumentId,
      sourceDocumentTitle: flashcards.sourceDocumentTitle,
      frontLanguage: flashcards.frontLanguage,
      nextReviewDate: flashcards.nextReviewDate,
      itemType: flashcards.itemType,
    })
    .from(flashcards)
    .where(
      or(
        eq(flashcards.itemType, "sentence"),
        like(
          flashcards.explanation,
          "Saved directly from a synced YouTube transcript sentence.%",
        ),
        like(
          flashcards.explanation,
          "Saved directly from a synced local media transcript sentence.%",
        ),
      ),
    )
    .orderBy(desc(flashcards.createdAt), desc(flashcards.id));
}

export async function deleteSavedSentence(
  sentenceId: string,
): Promise<SavedSentenceRecord> {
  const normalizedSentenceId = sentenceId.trim();

  if (!normalizedSentenceId) {
    throw new Error("A saved sentence ID is required.");
  }

  const [deletedSentence] = await db
    .delete(flashcards)
    .where(eq(flashcards.id, normalizedSentenceId))
    .returning({
      id: flashcards.id,
      frontText: flashcards.frontText,
      backText: flashcards.backText,
      contextSentence: flashcards.contextSentence,
      explanation: flashcards.explanation,
      sourceDocumentId: flashcards.sourceDocumentId,
      sourceDocumentTitle: flashcards.sourceDocumentTitle,
      frontLanguage: flashcards.frontLanguage,
      nextReviewDate: flashcards.nextReviewDate,
      itemType: flashcards.itemType,
    });

  if (!deletedSentence) {
    throw new Error("Saved sentence not found.");
  }

  return deletedSentence;
}

export async function processReview(
  cardId: string,
  grade: "easy" | "good" | "hard",
): Promise<DueFlashcard> {
  const normalizedCardId = cardId.trim();

  if (!normalizedCardId) {
    throw new Error("A flashcard ID is required.");
  }

  const [existingCard] = await db
    .select()
    .from(flashcards)
    .where(eq(flashcards.id, normalizedCardId))
    .limit(1);

  if (!existingCard) {
    throw new Error("Flashcard not found.");
  }

  const now = Date.now();
  let nextInterval = existingCard.interval;
  let nextEaseFactor = existingCard.easeFactor;
  let nextStep = existingCard.step;

  if (grade === "hard") {
    nextInterval = 0;
    nextStep = 0;
    nextEaseFactor = Math.max(1.3, existingCard.easeFactor - 0.15);
  }

  if (grade === "good") {
    nextStep = existingCard.step + 1;
    nextInterval =
      existingCard.interval <= 0
        ? 1
        : Math.max(1, Math.round(existingCard.interval * existingCard.easeFactor));
  }

  if (grade === "easy") {
    nextStep = existingCard.step + 1;
    nextEaseFactor = existingCard.easeFactor + 0.15;
    nextInterval =
      existingCard.interval <= 0
        ? 4
        : Math.max(
            2,
            Math.round(existingCard.interval * existingCard.easeFactor * 1.5),
          );
  }

  const nextReviewDate =
    grade === "hard" ? now : now + Math.max(1, nextInterval) * DAY_IN_MS;

  const [updatedCard] = await db
    .update(flashcards)
    .set({
      interval: nextInterval,
      easeFactor: nextEaseFactor,
      step: nextStep,
      nextReviewDate,
    })
    .where(eq(flashcards.id, normalizedCardId))
    .returning();

  if (!updatedCard) {
    throw new Error("Failed to update the flashcard review.");
  }

  await logWordsPracticed(1);

  return updatedCard;
}
