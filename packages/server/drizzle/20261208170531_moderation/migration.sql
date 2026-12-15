CREATE TABLE `report` (
	`id` text PRIMARY KEY,
	`reporter_id` text,
	`target_kind` text NOT NULL,
	`target_id` text NOT NULL,
	`recipe_id` text NOT NULL,
	`reason` text NOT NULL,
	`details` text,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	`resolved_at` integer,
	`resolved_by` text,
	`resolution_reason` text,
	CONSTRAINT `fk_report_reporter_id_user_id_fk` FOREIGN KEY (`reporter_id`) REFERENCES `user`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_report_recipe_id_recipe_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipe`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_report_resolved_by_user_id_fk` FOREIGN KEY (`resolved_by`) REFERENCES `user`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
ALTER TABLE `comment` ADD `moderator_hidden_at` integer;--> statement-breakpoint
ALTER TABLE `comment` ADD `moderator_hide_reason` text;--> statement-breakpoint
ALTER TABLE `member_profile` ADD `is_moderator` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `member_profile` ADD `suspended_at` integer;--> statement-breakpoint
ALTER TABLE `member_profile` ADD `suspension_reason` text;--> statement-breakpoint
ALTER TABLE `recipe` ADD `moderator_hidden_at` integer;--> statement-breakpoint
ALTER TABLE `recipe` ADD `moderator_hide_reason` text;--> statement-breakpoint
CREATE UNIQUE INDEX `report_reporter_target_uidx` ON `report` (`reporter_id`,`target_kind`,`target_id`);--> statement-breakpoint
CREATE INDEX `report_status_created_idx` ON `report` (`status`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `report_target_idx` ON `report` (`target_kind`,`target_id`);