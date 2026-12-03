CREATE TABLE `ad_configs` (
	`site_id` text PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT false NOT NULL,
	`publisher_id` text,
	`slots_json` text DEFAULT '[]' NOT NULL,
	`route_allowlist_json` text DEFAULT '[]' NOT NULL,
	`version` integer NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ad_configs_version" CHECK("ad_configs"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`action` text NOT NULL,
	`target_key` text NOT NULL,
	`before_json` text,
	`after_json` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `audit_logs_site_target` ON `audit_logs` (`site_id`,`target_key`,`created_at`);--> statement-breakpoint
CREATE TABLE `feature_configs` (
	`site_id` text NOT NULL,
	`festival_id` text,
	`scope_key` text NOT NULL,
	`feature_key` text NOT NULL,
	`enabled` integer NOT NULL,
	`access_mode` text NOT NULL,
	`price_minor` integer NOT NULL,
	`currency` text NOT NULL,
	`product_key` text,
	`active` integer DEFAULT true NOT NULL,
	`version` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`site_id`, `scope_key`, `feature_key`),
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`site_id`,`festival_id`) REFERENCES `festivals`(`site_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "feature_configs_scope_key" CHECK("feature_configs"."scope_key" = case when "feature_configs"."festival_id" is null then 'site' else 'festival:' || "feature_configs"."festival_id" end),
	CONSTRAINT "feature_configs_price" CHECK("feature_configs"."price_minor" >= 0),
	CONSTRAINT "feature_configs_access_mode" CHECK("feature_configs"."access_mode" in ('free', 'paid')),
	CONSTRAINT "feature_configs_version" CHECK("feature_configs"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE `monetization_configs` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`festival_id` text,
	`scope_key` text NOT NULL,
	`mode` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`version` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`site_id`,`festival_id`) REFERENCES `festivals`(`site_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "monetization_configs_scope_key" CHECK("monetization_configs"."scope_key" = case when "monetization_configs"."festival_id" is null then 'site' else 'festival:' || "monetization_configs"."festival_id" end),
	CONSTRAINT "monetization_configs_mode" CHECK("monetization_configs"."mode" in ('FREE', 'ADS_ONLY', 'PAID_ONLY', 'HYBRID')),
	CONSTRAINT "monetization_configs_version" CHECK("monetization_configs"."version" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `monetization_configs_scope` ON `monetization_configs` (`site_id`,`scope_key`);--> statement-breakpoint
CREATE TABLE `request_limits` (
	`site_id` text NOT NULL,
	`action` text NOT NULL,
	`subject` text NOT NULL,
	`used` integer NOT NULL,
	`expires_at` integer NOT NULL,
	PRIMARY KEY(`site_id`, `action`, `subject`),
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `request_limits_expires` ON `request_limits` (`expires_at`);