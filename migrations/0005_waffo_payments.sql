ALTER TABLE `orders` ADD `provider` text DEFAULT 'local' NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `provider_order_id` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `checkout_session_id` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `checkout_url` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `checkout_expires_at` integer;--> statement-breakpoint
ALTER TABLE `orders` ADD `charged_minor` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `orders_provider_order` ON `orders` (`site_id`,`provider_order_id`) WHERE "orders"."provider_order_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `provider` text DEFAULT 'local' NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `provider_product_id` text;