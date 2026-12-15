CREATE TABLE `comment` (
	`id` text PRIMARY KEY,
	`recipe_id` text NOT NULL,
	`author_id` text NOT NULL,
	`parent_id` text,
	`text` text NOT NULL,
	`created_at` integer NOT NULL,
	`edited_at` integer,
	`deleted_at` integer,
	CONSTRAINT `fk_comment_recipe_id_recipe_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipe`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_comment_author_id_user_id_fk` FOREIGN KEY (`author_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `recipe_favorite` (
	`member_id` text NOT NULL,
	`recipe_id` text NOT NULL,
	`favorited_at` integer NOT NULL,
	CONSTRAINT `recipe_favorite_pk` PRIMARY KEY(`member_id`, `recipe_id`),
	CONSTRAINT `fk_recipe_favorite_member_id_user_id_fk` FOREIGN KEY (`member_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_recipe_favorite_recipe_id_recipe_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipe`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `recipe_like` (
	`recipe_id` text NOT NULL,
	`member_id` text NOT NULL,
	`liked_at` integer NOT NULL,
	CONSTRAINT `recipe_like_pk` PRIMARY KEY(`recipe_id`, `member_id`),
	CONSTRAINT `fk_recipe_like_recipe_id_recipe_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipe`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_recipe_like_member_id_user_id_fk` FOREIGN KEY (`member_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `comment_recipe_created_idx` ON `comment` (`recipe_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `comment_author_created_idx` ON `comment` (`author_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `recipe_favorite_member_favorited_idx` ON `recipe_favorite` (`member_id`,`favorited_at`,`recipe_id`);--> statement-breakpoint
CREATE INDEX `recipe_like_recipe_liked_idx` ON `recipe_like` (`recipe_id`,`liked_at`);