ALTER TABLE `flashcards` ADD `item_type` text DEFAULT 'phrase' NOT NULL;
ALTER TABLE `flashcards` ADD `source_document_id` text;
ALTER TABLE `flashcards` ADD `source_document_title` text;
ALTER TABLE `flashcards` ADD `front_language` text;
