CREATE VIRTUAL TABLE `recipe_fts` USING fts5(
  `recipe_id` UNINDEXED,
  `title`,
  `ingredients`,
  `tags`,
  `author_name`,
  tokenize = 'unicode61 remove_diacritics 2'
);--> statement-breakpoint
INSERT INTO `recipe_fts` (`recipe_id`, `title`, `ingredients`, `tags`, `author_name`)
SELECT
  r.id,
  r.title,
  COALESCE((SELECT group_concat(json_extract(value, '$.name'), ' ') FROM json_each(r.ingredients)), ''),
  COALESCE((SELECT group_concat(value, ' ') FROM json_each(r.tags)), ''),
  COALESCE(mp.display_name, u.name, '')
FROM recipe r
JOIN user u ON u.id = r.owner_id
LEFT JOIN member_profile mp ON mp.member_id = r.owner_id
WHERE r.state = 'published' AND r.deleted_at IS NULL;
