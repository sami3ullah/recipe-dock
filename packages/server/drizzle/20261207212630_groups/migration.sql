CREATE TABLE `group_member` (
	`group_id` text NOT NULL,
	`member_id` text NOT NULL,
	`joined_at` integer NOT NULL,
	CONSTRAINT `group_member_pk` PRIMARY KEY(`group_id`, `member_id`),
	CONSTRAINT `fk_group_member_group_id_groups_id_fk` FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_group_member_member_id_user_id_fk` FOREIGN KEY (`member_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `group_recipe` (
	`group_id` text NOT NULL,
	`recipe_id` text NOT NULL,
	`shared_at` integer NOT NULL,
	CONSTRAINT `group_recipe_pk` PRIMARY KEY(`group_id`, `recipe_id`),
	CONSTRAINT `fk_group_recipe_group_id_groups_id_fk` FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_group_recipe_recipe_id_recipe_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipe`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `groups` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`admin_id` text NOT NULL,
	`invite_token` text NOT NULL UNIQUE,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_groups_admin_id_user_id_fk` FOREIGN KEY (`admin_id`) REFERENCES `user`(`id`)
);
--> statement-breakpoint
ALTER TABLE `recipe` ADD `group_ids` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
CREATE INDEX `group_member_member_idx` ON `group_member` (`member_id`,`joined_at`);--> statement-breakpoint
CREATE INDEX `group_recipe_shared_idx` ON `group_recipe` (`group_id`,`shared_at`,`recipe_id`);--> statement-breakpoint
CREATE INDEX `group_recipe_recipe_idx` ON `group_recipe` (`recipe_id`);--> statement-breakpoint
CREATE INDEX `groups_admin_idx` ON `groups` (`admin_id`);