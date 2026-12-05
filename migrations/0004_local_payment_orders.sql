CREATE TABLE `entitlements` (
	`site_id` text NOT NULL,
	`order_id` text NOT NULL,
	`granted_at` integer NOT NULL,
	`revoked_at` integer,
	PRIMARY KEY(`site_id`, `order_id`),
	FOREIGN KEY (`site_id`,`order_id`) REFERENCES `orders`(`site_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`calendar_id` text NOT NULL,
	`feature_key` text NOT NULL,
	`product_id` text NOT NULL,
	`price_minor` integer NOT NULL,
	`currency` text NOT NULL,
	`config_version` text NOT NULL,
	`key_hash` text NOT NULL,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`site_id`,`product_id`) REFERENCES `products`(`site_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "orders_status" CHECK("orders"."status" IN ('pending', 'paid', 'cancelled', 'refunded', 'disputed')),
	CONSTRAINT "orders_positive_price" CHECK("orders"."price_minor" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `orders_current_feature` ON `orders` (`site_id`,`calendar_id`,`feature_key`) WHERE "orders"."status" IN ('pending', 'paid');--> statement-breakpoint
CREATE UNIQUE INDEX `orders_site_id` ON `orders` (`site_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `orders_request_key` ON `orders` (`site_id`,`calendar_id`,`key_hash`);--> statement-breakpoint
CREATE TABLE `payment_events` (
	`site_id` text NOT NULL,
	`event_id` text NOT NULL,
	`order_id` text NOT NULL,
	`attempt_id` text NOT NULL,
	`status` text NOT NULL,
	`received_at` integer NOT NULL,
	PRIMARY KEY(`site_id`, `event_id`),
	FOREIGN KEY (`site_id`,`order_id`) REFERENCES `orders`(`site_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "payment_events_status" CHECK("payment_events"."status" IN ('paid', 'cancelled', 'refunded', 'disputed'))
);
--> statement-breakpoint
CREATE INDEX `payment_events_order` ON `payment_events` (`site_id`,`order_id`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`festival_id` text NOT NULL,
	`feature_key` text NOT NULL,
	`product_key` text NOT NULL,
	`price_minor` integer NOT NULL,
	`currency` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`site_id`,`festival_id`) REFERENCES `festivals`(`site_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "products_positive_price" CHECK("products"."price_minor" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `products_site_id` ON `products` (`site_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `products_price_version` ON `products` (`site_id`,`festival_id`,`feature_key`,`product_key`,`price_minor`,`currency`);