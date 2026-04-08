CREATE TABLE `daily_stats` (
	`date` text PRIMARY KEY NOT NULL,
	`words_read` integer DEFAULT 0 NOT NULL,
	`words_practiced` integer DEFAULT 0 NOT NULL
);
