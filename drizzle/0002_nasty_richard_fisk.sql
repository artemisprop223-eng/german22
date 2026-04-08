PRAGMA foreign_keys=OFF;

CREATE TABLE `__new_documents` (
  `id` text PRIMARY KEY NOT NULL,
  `title` text NOT NULL,
  `source_language` text NOT NULL,
  `target_language` text NOT NULL,
  `status` text NOT NULL,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);

INSERT INTO `__new_documents` (
  `id`,
  `title`,
  `source_language`,
  `target_language`,
  `status`,
  `created_at`
)
SELECT
  `id`,
  `title`,
  `source_language`,
  `target_language`,
  `status`,
  CURRENT_TIMESTAMP
FROM `documents`;

DROP TABLE `documents`;
ALTER TABLE `__new_documents` RENAME TO `documents`;

PRAGMA foreign_keys=ON;
