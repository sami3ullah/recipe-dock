ALTER TABLE `recipe` ADD `tips` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `recipe` ADD `tags` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `recipe` ADD `cover_photo_id` text;