"use server";

import { asc, eq } from "drizzle-orm";

import { db } from "@/db";
import { documents, sentences } from "@/db/schema";

export type DocumentWithSentencesResult = {
  document: typeof documents.$inferSelect;
  sentences: Array<typeof sentences.$inferSelect>;
};

export async function getDocumentWithSentences(
  documentId: string,
): Promise<DocumentWithSentencesResult | null> {
  const normalizedDocumentId = documentId.trim();

  if (!normalizedDocumentId) {
    return null;
  }

  const [document] = await db
    .select()
    .from(documents)
    .where(eq(documents.id, normalizedDocumentId))
    .limit(1);

  if (!document) {
    return null;
  }

  const orderedSentences = await db
    .select()
    .from(sentences)
    .where(eq(sentences.documentId, document.id))
    .orderBy(asc(sentences.sequenceOrder))
    ;

  return {
    document,
    sentences: orderedSentences,
  };
}
