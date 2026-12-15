ALTER TABLE `recipe` ADD `marked_spots` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `recipe` ADD `checked_against_original_at` integer;