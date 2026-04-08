CREATE TABLE "daily_stats" (
	"date" text PRIMARY KEY NOT NULL,
	"words_read" integer DEFAULT 0 NOT NULL,
	"words_practiced" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"source_language" text NOT NULL,
	"target_language" text NOT NULL,
	"status" text NOT NULL,
	"youtube_video_id" text,
	"local_file_path" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "flashcards" (
	"id" text PRIMARY KEY NOT NULL,
	"front_text" text NOT NULL,
	"back_text" text NOT NULL,
	"explanation" text DEFAULT '' NOT NULL,
	"context_sentence" text NOT NULL,
	"item_type" text DEFAULT 'phrase' NOT NULL,
	"source_document_id" text,
	"source_document_title" text,
	"front_language" text,
	"next_review_date" bigint DEFAULT (extract(epoch from now()) * 1000)::bigint NOT NULL,
	"interval" integer DEFAULT 0 NOT NULL,
	"ease_factor" double precision DEFAULT 2.5 NOT NULL,
	"step" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sentences" (
	"id" text PRIMARY KEY NOT NULL,
	"document_id" text NOT NULL,
	"sequence_order" integer NOT NULL,
	"original_text" text NOT NULL,
	"translated_text" text NOT NULL,
	"audio_file_path" text,
	"start_time" double precision,
	"duration" double precision
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sentences" ADD CONSTRAINT "sentences_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;