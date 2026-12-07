ALTER TABLE `recipe` ADD `deleted_at` integer;--> statement-breakpoint
CREATE INDEX `recipe_deleted_idx` ON `recipe` (`deleted_at`);