CREATE TABLE `calendar_access` (
	`id` text PRIMARY KEY NOT NULL,
	`calendar_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`kind` text NOT NULL,
	`expires_at` integer,
	`revoked_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`calendar_id`) REFERENCES `calendars`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "calendar_access_kind" CHECK("calendar_access"."kind" in ('recovery', 'session'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `calendar_access_token_hash_unique` ON `calendar_access` (`token_hash`);--> statement-breakpoint
CREATE INDEX `access_calendar` ON `calendar_access` (`calendar_id`);--> statement-breakpoint
CREATE TABLE `calendar_slots` (
	`id` text PRIMARY KEY NOT NULL,
	`calendar_id` text NOT NULL,
	`slot_no` integer NOT NULL,
	`local_date` text NOT NULL,
	`unlock_at` integer NOT NULL,
	FOREIGN KEY (`calendar_id`) REFERENCES `calendars`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `calendar_slots_number` ON `calendar_slots` (`calendar_id`,`slot_no`);--> statement-breakpoint
CREATE TABLE `calendars` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`festival_id` text NOT NULL,
	`theme_id` text NOT NULL,
	`slug` text NOT NULL,
	`nickname` text NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`timezone` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`unlock_mode` text NOT NULL,
	`max_gifts_per_visitor` integer NOT NULL,
	`closes_at` integer NOT NULL,
	`allow_anonymous` integer DEFAULT true NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`site_id`,`festival_id`) REFERENCES `festivals`(`site_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`site_id`,`theme_id`) REFERENCES `themes`(`site_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "calendars_status" CHECK("calendars"."status" in ('active', 'paused', 'disabled')),
	CONSTRAINT "calendars_unlock_mode" CHECK("calendars"."unlock_mode" in ('daily', 'festival_day')),
	CONSTRAINT "calendars_positive_quota" CHECK("calendars"."max_gifts_per_visitor" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `calendars_slug_unique` ON `calendars` (`slug`);--> statement-breakpoint
CREATE INDEX `calendars_site_created` ON `calendars` (`site_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `daily_stats` (
	`site_id` text NOT NULL,
	`day` text NOT NULL,
	`event_name` text NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`site_id`, `day`, `event_name`),
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `festivals` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`festival_key` text NOT NULL,
	`year` integer NOT NULL,
	`version` integer NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`unlock_mode` text NOT NULL,
	`config_json` text NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "festivals_positive_version" CHECK("festivals"."version" > 0),
	CONSTRAINT "festivals_unlock_mode" CHECK("festivals"."unlock_mode" in ('daily', 'festival_day'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `festivals_site_version` ON `festivals` (`site_id`,`festival_key`,`year`,`version`);--> statement-breakpoint
CREATE UNIQUE INDEX `festivals_site_id` ON `festivals` (`site_id`,`id`);--> statement-breakpoint
CREATE TABLE `gift_quotas` (
	`calendar_id` text NOT NULL,
	`visitor_hash` text NOT NULL,
	`used` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`calendar_id`, `visitor_hash`),
	FOREIGN KEY (`calendar_id`) REFERENCES `calendars`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "gift_quotas_nonnegative" CHECK("gift_quotas"."used" >= 0)
);
--> statement-breakpoint
CREATE TABLE `gifts` (
	`id` text PRIMARY KEY NOT NULL,
	`slot_id` text NOT NULL,
	`visitor_hash` text NOT NULL,
	`sender_name` text,
	`is_anonymous` integer NOT NULL,
	`message` text NOT NULL,
	`gift_type` text NOT NULL,
	`moderation_status` text DEFAULT 'visible' NOT NULL,
	`opened_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`slot_id`) REFERENCES `calendar_slots`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "gifts_moderation_status" CHECK("gifts"."moderation_status" in ('visible', 'hidden')),
	CONSTRAINT "gifts_sender" CHECK(("gifts"."is_anonymous" = 1 and "gifts"."sender_name" is null)
      or ("gifts"."is_anonymous" = 0 and "gifts"."sender_name" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gifts_slot_id_unique` ON `gifts` (`slot_id`);--> statement-breakpoint
CREATE TABLE `idempotency_keys` (
	`site_id` text NOT NULL,
	`scope` text NOT NULL,
	`key_hash` text NOT NULL,
	`request_hash` text NOT NULL,
	`resource_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`site_id`, `scope`, `key_hash`),
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idempotency_keys_created` ON `idempotency_keys` (`created_at`);--> statement-breakpoint
CREATE TABLE `reports` (
	`id` text PRIMARY KEY NOT NULL,
	`calendar_id` text NOT NULL,
	`gift_id` text,
	`reason` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`calendar_id`) REFERENCES `calendars`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`gift_id`) REFERENCES `gifts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `reports_status` ON `reports` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `reports_calendar` ON `reports` (`calendar_id`);--> statement-breakpoint
CREATE INDEX `reports_gift` ON `reports` (`gift_id`);--> statement-breakpoint
CREATE TABLE `site_domains` (
	`hostname` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`is_primary` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `site_domains_primary` ON `site_domains` (`site_id`) WHERE "site_domains"."is_primary" = 1;--> statement-breakpoint
CREATE TABLE `sites` (
	`id` text PRIMARY KEY NOT NULL,
	`site_key` text NOT NULL,
	`name` text NOT NULL,
	`locale` text DEFAULT 'en' NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`config_json` text DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sites_site_key_unique` ON `sites` (`site_key`);--> statement-breakpoint
CREATE TABLE `themes` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`theme_key` text NOT NULL,
	`config_json` text NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `themes_site_key` ON `themes` (`site_id`,`theme_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `themes_site_id` ON `themes` (`site_id`,`id`);