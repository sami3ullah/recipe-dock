CREATE TABLE `recipe_cuisines` (
	`recipe_id` text NOT NULL,
	`cuisine` text NOT NULL,
	CONSTRAINT `recipe_cuisines_pk` PRIMARY KEY(`recipe_id`, `cuisine`),
	CONSTRAINT `fk_recipe_cuisines_recipe_id_recipes_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `recipe_food_categories` (
	`recipe_id` text NOT NULL,
	`food_category` text NOT NULL,
	CONSTRAINT `recipe_food_categories_pk` PRIMARY KEY(`recipe_id`, `food_category`),
	CONSTRAINT `fk_recipe_food_categories_recipe_id_recipes_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `recipe_meal_types` (
	`recipe_id` text NOT NULL,
	`meal_type` text NOT NULL,
	CONSTRAINT `recipe_meal_types_pk` PRIMARY KEY(`recipe_id`, `meal_type`),
	CONSTRAINT `fk_recipe_meal_types_recipe_id_recipes_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `recipe_shares` (
	`recipe_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text DEFAULT 'viewer' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	CONSTRAINT `recipe_shares_pk` PRIMARY KEY(`recipe_id`, `user_id`),
	CONSTRAINT `fk_recipe_shares_recipe_id_recipes_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_recipe_shares_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `recipe_tags` (
	`recipe_id` text NOT NULL,
	`tag` text NOT NULL,
	CONSTRAINT `recipe_tags_pk` PRIMARY KEY(`recipe_id`, `tag`),
	CONSTRAINT `fk_recipe_tags_recipe_id_recipes_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `recipes` (
	`id` text(36) PRIMARY KEY,
	`owner_id` text NOT NULL,
	`title` text NOT NULL,
	`servings` text DEFAULT '2 people' NOT NULL,
	`prep_minutes` integer,
	`cook_minutes` integer,
	`status` text,
	`icon` text DEFAULT 'pot' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	CONSTRAINT `fk_recipes_owner_id_users_id_fk` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `user_quick_filters` (
	`id` text(36) PRIMARY KEY,
	`user_id` text NOT NULL,
	`facet_group` text NOT NULL,
	`value` text NOT NULL,
	`position` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	CONSTRAINT `fk_user_quick_filters_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `users` ADD `quick_filters_customized` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `recipe_cuisines_val_idx` ON `recipe_cuisines` (`cuisine`);--> statement-breakpoint
CREATE INDEX `recipe_food_categories_val_idx` ON `recipe_food_categories` (`food_category`);--> statement-breakpoint
CREATE INDEX `recipe_meal_types_val_idx` ON `recipe_meal_types` (`meal_type`);--> statement-breakpoint
CREATE INDEX `recipe_shares_user_id_idx` ON `recipe_shares` (`user_id`);--> statement-breakpoint
CREATE INDEX `recipe_tags_val_idx` ON `recipe_tags` (`tag`);--> statement-breakpoint
CREATE INDEX `recipes_owner_id_idx` ON `recipes` (`owner_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `user_quick_filters_unique_idx` ON `user_quick_filters` (`user_id`,`facet_group`,`value`);--> statement-breakpoint
CREATE INDEX `user_quick_filters_order_idx` ON `user_quick_filters` (`user_id`,`position`);