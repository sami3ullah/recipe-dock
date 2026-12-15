-- Custom SQL migration file, put your code below! --
-- A Member is one Google account: Google `sub` (account_id) is unique per provider.
CREATE UNIQUE INDEX `account_provider_account_uq` ON `account` (`provider_id`, `account_id`);
