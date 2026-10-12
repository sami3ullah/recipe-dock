PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_users` (
	`id` text(36) PRIMARY KEY,
	`email` text NOT NULL UNIQUE,
	`first_name` text NOT NULL,
	`last_name` text NOT NULL,
	`date_of_birth` text NOT NULL,
	`password_hash` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	CONSTRAINT "users_dob_valid" CHECK(date("date_of_birth") IS "date_of_birth")
);
--> statement-breakpoint
INSERT INTO `__new_users`(`id`, `email`, `first_name`, `last_name`, `date_of_birth`, `password_hash`, `created_at`, `updated_at`) SELECT `id`, `email`, `first_name`, `last_name`, `date_of_birth`, `password_hash`, `created_at`, `updated_at` FROM `users`;--> statement-breakpoint
DROP TABLE `users`;--> statement-breakpoint
ALTER TABLE `__new_users` RENAME TO `users`;--> statement-breakpoint
PRAGMA foreign_keys=ON;