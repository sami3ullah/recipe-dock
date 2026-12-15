CREATE TABLE `recipe` (
	`id` text PRIMARY KEY,
	`owner_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`yield_count` integer,
	`yield_noun` text,
	`total_time_minutes` integer,
	`ingredient_sections` text NOT NULL,
	`ingredients` text NOT NULL,
	`steps` text NOT NULL,
	`state` text NOT NULL,
	`visibility` text,
	`version` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`first_published_at` integer,
	`first_public_at` integer,
	`last_published_at` integer,
	CONSTRAINT `fk_recipe_owner_id_user_id_fk` FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `recipe_owner_updated_idx` ON `recipe` (`owner_id`,`updated_at`,`id`);--> statement-breakpoint
CREATE INDEX `recipe_owner_published_idx` ON `recipe` (`owner_id`,`last_published_at`);