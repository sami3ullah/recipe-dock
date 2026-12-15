CREATE TABLE `member_quick_filter` (
	`id` text PRIMARY KEY,
	`member_id` text NOT NULL,
	`facet_group` text NOT NULL,
	`value` text NOT NULL,
	`position` integer NOT NULL,
	CONSTRAINT `fk_member_quick_filter_member_id_user_id_fk` FOREIGN KEY (`member_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `recipe_cuisine` (
	`recipe_id` text NOT NULL,
	`cuisine` text NOT NULL,
	CONSTRAINT `recipe_cuisine_pk` PRIMARY KEY(`recipe_id`, `cuisine`),
	CONSTRAINT `fk_recipe_cuisine_recipe_id_recipe_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipe`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `recipe_food_category` (
	`recipe_id` text NOT NULL,
	`food_category` text NOT NULL,
	CONSTRAINT `recipe_food_category_pk` PRIMARY KEY(`recipe_id`, `food_category`),
	CONSTRAINT `fk_recipe_food_category_recipe_id_recipe_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipe`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `recipe_meal_type` (
	`recipe_id` text NOT NULL,
	`meal_type` text NOT NULL,
	CONSTRAINT `recipe_meal_type_pk` PRIMARY KEY(`recipe_id`, `meal_type`),
	CONSTRAINT `fk_recipe_meal_type_recipe_id_recipe_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipe`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `recipe_tag` (
	`recipe_id` text NOT NULL,
	`tag` text NOT NULL,
	CONSTRAINT `recipe_tag_pk` PRIMARY KEY(`recipe_id`, `tag`),
	CONSTRAINT `fk_recipe_tag_recipe_id_recipe_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipe`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `member_profile` ADD `quick_filters_customized` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `recipe` ADD `prep_minutes` integer;--> statement-breakpoint
ALTER TABLE `recipe` ADD `cook_minutes` integer;--> statement-breakpoint
ALTER TABLE `recipe` ADD `meal_types` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `recipe` ADD `cuisines` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `recipe` ADD `food_categories` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `member_quick_filter_unique_idx` ON `member_quick_filter` (`member_id`,`facet_group`,`value`);--> statement-breakpoint
CREATE INDEX `member_quick_filter_member_pos_idx` ON `member_quick_filter` (`member_id`,`position`);--> statement-breakpoint
CREATE INDEX `recipe_cuisine_value_idx` ON `recipe_cuisine` (`cuisine`);--> statement-breakpoint
CREATE INDEX `recipe_food_category_value_idx` ON `recipe_food_category` (`food_category`);--> statement-breakpoint
CREATE INDEX `recipe_meal_type_value_idx` ON `recipe_meal_type` (`meal_type`);--> statement-breakpoint
CREATE INDEX `recipe_tag_value_idx` ON `recipe_tag` (`tag`);--> statement-breakpoint
INSERT OR IGNORE INTO `recipe_tag` (`recipe_id`, `tag`)
SELECT `r`.`id`, `j`.`value`
FROM `recipe` `r`, json_each(`r`.`tags`) `j`
WHERE typeof(`j`.`value`) = 'text' AND length(`j`.`value`) > 0;
