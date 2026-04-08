PRAGMA foreign_keys=OFF;

CREATE TABLE `__new_flashcards` (
  `id` text PRIMARY KEY NOT NULL,
  `front_text` text NOT NULL,
  `back_text` text NOT NULL,
  `explanation` text DEFAULT '' NOT NULL,
  `context_sentence` text NOT NULL,
  `next_review_date` integer DEFAULT (unixepoch() * 1000) NOT NULL,
  `interval` integer DEFAULT 0 NOT NULL,
  `ease_factor` real DEFAULT 2.5 NOT NULL,
  `step` integer DEFAULT 0 NOT NULL
);

INSERT INTO `__new_flashcards` (
  `id`,
  `front_text`,
  `back_text`,
  `explanation`,
  `context_sentence`,
  `next_review_date`,
  `interval`,
  `ease_factor`,
  `step`
)
SELECT
  `id`,
  `front_text`,
  `back_text`,
  `explanation`,
  `context_sentence`,
  (unixepoch() * 1000),
  0,
  2.5,
  0
FROM `flashcards`;

DROP TABLE `flashcards`;
ALTER TABLE `__new_flashcards` RENAME TO `flashcards`;

PRAGMA foreign_keys=ON;
