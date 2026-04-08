CREATE TABLE `documents` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`source_language` text NOT NULL,
	`target_language` text NOT NULL,
	`status` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `flashcards` (
	`id` text PRIMARY KEY NOT NULL,
	`front_text` text NOT NULL,
	`back_text` text NOT NULL,
	`context_sentence` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sentences` (
	`id` text PRIMARY KEY NOT NULL,
	`document_id` text NOT NULL,
	`sequence_order` integer NOT NULL,
	`original_text` text NOT NULL,
	`translated_text` text NOT NULL,
	`audio_file_path` text,
	FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE cascade
);
