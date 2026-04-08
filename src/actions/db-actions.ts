"use server";

import { randomUUID } from "node:crypto";

import { asc, desc, eq } from "drizzle-orm";

import { db } from "@/db";
import { documents, sentences } from "@/db/schema";
import { deleteBlobIfPresent } from "@/lib/blob-storage";
import { countWords } from "@/lib/word-count";

export type CreateDocumentInput = Pick<
  typeof documents.$inferInsert,
  "title" | "sourceLanguage" | "targetLanguage" | "status"
>;

export type DocumentRecord = typeof documents.$inferSelect;
export type SentenceRecord = typeof sentences.$inferSelect;
export type LibraryDocumentRecord = DocumentRecord & {
  sentenceCount: number;
  audioReadyCount: number;
  wordCount: number;
};

export type DeleteDocumentResult = {
  deletedAudioFileCount: number;
  deletedDocumentId: string;
};

export async function createDocument(
  input: CreateDocumentInput,
): Promise<DocumentRecord> {
  const [document] = await db
    .insert(documents)
    .values({
      id: randomUUID(),
      ...input,
    })
    .returning();

  if (!document) {
    throw new Error("Failed to create document.");
  }

  return document;
}

export async function getSentencesForDocument(
  documentId: DocumentRecord["id"],
): Promise<SentenceRecord[]> {
  return db
    .select()
    .from(sentences)
    .where(eq(sentences.documentId, documentId))
    .orderBy(asc(sentences.sequenceOrder));
}

export async function getDocuments(): Promise<LibraryDocumentRecord[]> {
  const rows = await db
    .select({
      id: documents.id,
      title: documents.title,
      sourceLanguage: documents.sourceLanguage,
      targetLanguage: documents.targetLanguage,
      status: documents.status,
      youtubeVideoId: documents.youtubeVideoId,
      localFilePath: documents.localFilePath,
      createdAt: documents.createdAt,
      sentenceId: sentences.id,
      sentenceOriginalText: sentences.originalText,
      sentenceAudioFilePath: sentences.audioFilePath,
    })
    .from(documents)
    .leftJoin(sentences, eq(sentences.documentId, documents.id))
    .orderBy(desc(documents.createdAt));

  const recordsByDocumentId = new Map<string, LibraryDocumentRecord>();

  for (const row of rows) {
    const existingRecord = recordsByDocumentId.get(row.id);

    if (existingRecord) {
      if (row.sentenceId) {
        existingRecord.sentenceCount += 1;
        existingRecord.wordCount += countWords(row.sentenceOriginalText ?? "");

        if (row.sentenceAudioFilePath) {
          existingRecord.audioReadyCount += 1;
        }
      }

      continue;
    }

    const nextRecord: LibraryDocumentRecord = {
      id: row.id,
      title: row.title,
      sourceLanguage: row.sourceLanguage,
      targetLanguage: row.targetLanguage,
      status: row.status,
      youtubeVideoId: row.youtubeVideoId,
      localFilePath: row.localFilePath,
      createdAt: row.createdAt,
      sentenceCount: row.sentenceId ? 1 : 0,
      audioReadyCount: row.sentenceAudioFilePath ? 1 : 0,
      wordCount: row.sentenceId ? countWords(row.sentenceOriginalText ?? "") : 0,
    };

    recordsByDocumentId.set(row.id, nextRecord);
  }

  return rows
    .map((row) => row.id)
    .filter((documentId, index, allIds) => allIds.indexOf(documentId) === index)
    .map((documentId) => recordsByDocumentId.get(documentId))
    .filter((document): document is LibraryDocumentRecord => Boolean(document));
}

export async function deleteDocument(
  documentId: DocumentRecord["id"],
): Promise<DeleteDocumentResult> {
  const normalizedDocumentId = documentId.trim();

  if (!normalizedDocumentId) {
    throw new Error("A document ID is required.");
  }

  const [document] = await db
    .select({
      id: documents.id,
      localFilePath: documents.localFilePath,
    })
    .from(documents)
    .where(eq(documents.id, normalizedDocumentId))
    .limit(1);

  if (!document) {
    throw new Error("Document not found.");
  }

  const audioFiles = [
    ...new Set(
      (await db
        .select({
          audioFilePath: sentences.audioFilePath,
        })
        .from(sentences)
        .where(eq(sentences.documentId, document.id))
        )
        .flatMap((sentence) => {
          if (!sentence.audioFilePath) {
            return [];
          }

          return [sentence.audioFilePath];
        }),
    ),
  ];

  await db.delete(documents).where(eq(documents.id, document.id));

  const deletedAudioFiles = await Promise.all(
    audioFiles.map((audioFilePath) => deleteBlobIfPresent(audioFilePath)),
  );

  if (document.localFilePath) {
    await deleteBlobIfPresent(document.localFilePath);
  }

  return {
    deletedAudioFileCount: deletedAudioFiles.filter(Boolean).length,
    deletedDocumentId: document.id,
  };
}
