CREATE TABLE `member_profile` (
	`member_id` text PRIMARY KEY,
	`display_name` text,
	`country` text,
	CONSTRAINT `fk_member_profile_member_id_user_id_fk` FOREIGN KEY (`member_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
