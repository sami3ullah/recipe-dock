CREATE TABLE `data_export` (
	`id` text PRIMARY KEY,
	`owner_id` text NOT NULL,
	`status` text NOT NULL,
	`r2_key` text,
	`size_bytes` integer,
	`requested_at` integer NOT NULL,
	`completed_at` integer,
	`expires_at` integer,
	CONSTRAINT `fk_data_export_owner_id_user_id_fk` FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `member_profile` ADD `deletion_scheduled_at` integer;--> statement-breakpoint
ALTER TABLE `notification` ADD `export_id` text;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_comment` (
	`id` text PRIMARY KEY,
	`recipe_id` text NOT NULL,
	`author_id` text,
	`parent_id` text,
	`text` text NOT NULL,
	`created_at` integer NOT NULL,
	`edited_at` integer,
	`deleted_at` integer,
	`moderator_hidden_at` integer,
	`moderator_hide_reason` text,
	CONSTRAINT `fk_comment_recipe_id_recipe_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipe`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_comment_author_id_user_id_fk` FOREIGN KEY (`author_id`) REFERENCES `user`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
INSERT INTO `__new_comment`(`id`, `recipe_id`, `author_id`, `parent_id`, `text`, `created_at`, `edited_at`, `deleted_at`, `moderator_hidden_at`, `moderator_hide_reason`) SELECT `id`, `recipe_id`, `author_id`, `parent_id`, `text`, `created_at`, `edited_at`, `deleted_at`, `moderator_hidden_at`, `moderator_hide_reason` FROM `comment`;--> statement-breakpoint
DROP TABLE `comment`;--> statement-breakpoint
ALTER TABLE `__new_comment` RENAME TO `comment`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `comment_recipe_created_idx` ON `comment` (`recipe_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `comment_author_created_idx` ON `comment` (`author_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `data_export_owner_requested_idx` ON `data_export` (`owner_id`,`requested_at`);--> statement-breakpoint
CREATE INDEX `data_export_status_expires_idx` ON `data_export` (`status`,`expires_at`);