CREATE TABLE `original` (
	`id` text PRIMARY KEY,
	`owner_id` text NOT NULL,
	`kind` text NOT NULL,
	`text` text,
	`photo_ids` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_original_owner_id_user_id_fk` FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `recipe_import` (
	`id` text PRIMARY KEY,
	`owner_id` text NOT NULL,
	`original_id` text NOT NULL,
	`status` text NOT NULL,
	`retry_count` integer DEFAULT 0 NOT NULL,
	`retry_after` integer,
	`recipe_ids` text DEFAULT '[]' NOT NULL,
	`suggested_tags` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_recipe_import_owner_id_user_id_fk` FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `recipe` ADD `original_id` text;--> statement-breakpoint
ALTER TABLE `recipe` ADD `import_id` text;--> statement-breakpoint
CREATE INDEX `original_owner_idx` ON `original` (`owner_id`);--> statement-breakpoint
CREATE INDEX `recipe_original_idx` ON `recipe` (`original_id`);--> statement-breakpoint
CREATE INDEX `import_owner_created_idx` ON `recipe_import` (`owner_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `import_status_retry_idx` ON `recipe_import` (`status`,`retry_after`);--> statement-breakpoint
CREATE INDEX `import_original_idx` ON `recipe_import` (`original_id`);