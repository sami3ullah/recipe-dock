CREATE TABLE `notification` (
	`id` text PRIMARY KEY,
	`recipient_id` text NOT NULL,
	`kind` text NOT NULL,
	`event_key` text NOT NULL,
	`actor_ids` text NOT NULL,
	`recipe_id` text,
	`comment_id` text,
	`group_id` text,
	`target_title` text,
	`group_name` text,
	`read_at` integer,
	`created_at` integer NOT NULL,
	`bumped_at` integer NOT NULL,
	CONSTRAINT `fk_notification_recipient_id_user_id_fk` FOREIGN KEY (`recipient_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_notification_recipe_id_recipe_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipe`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notification_recipient_event_idx` ON `notification` (`recipient_id`,`event_key`);--> statement-breakpoint
CREATE INDEX `notification_recipient_bumped_idx` ON `notification` (`recipient_id`,`bumped_at`,`id`);--> statement-breakpoint
CREATE INDEX `notification_recipient_unread_idx` ON `notification` (`recipient_id`,`read_at`);--> statement-breakpoint
CREATE INDEX `notification_recipe_idx` ON `notification` (`recipe_id`);--> statement-breakpoint
CREATE INDEX `notification_comment_idx` ON `notification` (`comment_id`);--> statement-breakpoint
CREATE INDEX `notification_group_idx` ON `notification` (`group_id`);--> statement-breakpoint
CREATE INDEX `notification_bumped_idx` ON `notification` (`bumped_at`);