import { sql } from "drizzle-orm";
import {
  bigint,
  doublePrecision,
  integer,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const documents = pgTable("documents", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  sourceLanguage: text("source_language").notNull(),
  targetLanguage: text("target_language").notNull(),
  status: text("status").notNull(),
  youtubeVideoId: text("youtube_video_id"),
  localFilePath: text("local_file_path"),
  createdAt: timestamp("created_at", {
    mode: "string",
    withTimezone: true,
  })
    .notNull()
    .defaultNow(),
});

export const sentences = pgTable("sentences", {
  id: text("id").primaryKey(),
  documentId: text("document_id")
    .notNull()
    .references(() => documents.id, { onDelete: "cascade" }),
  sequenceOrder: integer("sequence_order").notNull(),
  originalText: text("original_text").notNull(),
  translatedText: text("translated_text").notNull(),
  audioFilePath: text("audio_file_path"),
  startTime: doublePrecision("start_time"),
  duration: doublePrecision("duration"),
});

export const flashcards = pgTable("flashcards", {
  id: text("id").primaryKey(),
  frontText: text("front_text").notNull(),
  backText: text("back_text").notNull(),
  explanation: text("explanation").notNull().default(""),
  contextSentence: text("context_sentence").notNull(),
  itemType: text("item_type").notNull().default("phrase"),
  sourceDocumentId: text("source_document_id"),
  sourceDocumentTitle: text("source_document_title"),
  frontLanguage: text("front_language"),
  nextReviewDate: bigint("next_review_date", { mode: "number" })
    .notNull()
    .default(sql`(extract(epoch from now()) * 1000)::bigint`),
  interval: integer("interval").notNull().default(0),
  easeFactor: doublePrecision("ease_factor").notNull().default(2.5),
  step: integer("step").notNull().default(0),
  createdAt: timestamp("created_at", {
    mode: "string",
    withTimezone: true,
  })
    .notNull()
    .defaultNow(),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const dailyStats = pgTable("daily_stats", {
  date: text("date").primaryKey(),
  wordsRead: integer("words_read").notNull().default(0),
  wordsPracticed: integer("words_practiced").notNull().default(0),
});

export type Document = typeof documents.$inferSelect;
export type NewDocument = typeof documents.$inferInsert;
export type Sentence = typeof sentences.$inferSelect;
export type NewSentence = typeof sentences.$inferInsert;
export type Flashcard = typeof flashcards.$inferSelect;
export type NewFlashcard = typeof flashcards.$inferInsert;
export type Setting = typeof settings.$inferSelect;
export type NewSetting = typeof settings.$inferInsert;
export type DailyStat = typeof dailyStats.$inferSelect;
export type NewDailyStat = typeof dailyStats.$inferInsert;
