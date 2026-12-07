import { sql } from "drizzle-orm";
import {
  check, foreignKey, index, integer, primaryKey, sqliteTable, text, unique, uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const sites = sqliteTable("sites", {
  id: text().notNull().primaryKey(),
  siteKey: text("site_key").notNull().unique(),
  name: text().notNull(),
  locale: text().notNull().default("en"),
  active: integer({ mode: "boolean" }).notNull().default(true),
  configJson: text("config_json").notNull().default("{}"),
});

export const siteDomains = sqliteTable("site_domains", {
  hostname: text().notNull().primaryKey(),
  siteId: text("site_id").notNull().references(() => sites.id),
  isPrimary: integer("is_primary", { mode: "boolean" }).notNull().default(false),
}, (table) => [
  uniqueIndex("site_domains_primary").on(table.siteId).where(sql`${table.isPrimary} = 1`),
]);

export const festivals = sqliteTable("festivals", {
  id: text().notNull().primaryKey(),
  siteId: text("site_id").notNull().references(() => sites.id),
  festivalKey: text("festival_key").notNull(),
  year: integer().notNull(),
  version: integer().notNull(),
  startDate: text("start_date").notNull(),
  endDate: text("end_date").notNull(),
  unlockMode: text("unlock_mode", { enum: ["daily", "festival_day"] }).notNull(),
  configJson: text("config_json").notNull(),
}, (table) => [
  unique("festivals_site_version").on(table.siteId, table.festivalKey, table.year, table.version),
  unique("festivals_site_id").on(table.siteId, table.id),
  check("festivals_positive_version", sql`${table.version} > 0`),
  check("festivals_unlock_mode", sql`${table.unlockMode} in ('daily', 'festival_day')`),
]);

export const themes = sqliteTable("themes", {
  id: text().notNull().primaryKey(),
  siteId: text("site_id").notNull().references(() => sites.id),
  themeKey: text("theme_key").notNull(),
  configJson: text("config_json").notNull(),
}, (table) => [
  unique("themes_site_key").on(table.siteId, table.themeKey),
  unique("themes_site_id").on(table.siteId, table.id),
]);

export const calendars = sqliteTable("calendars", {
  id: text().notNull().primaryKey(),
  siteId: text("site_id").notNull().references(() => sites.id),
  festivalId: text("festival_id").notNull(),
  themeId: text("theme_id").notNull(),
  slug: text().notNull().unique(),
  nickname: text().notNull(),
  title: text().notNull(),
  description: text().notNull().default(""),
  timezone: text().notNull(),
  startDate: text("start_date").notNull(),
  endDate: text("end_date").notNull(),
  unlockMode: text("unlock_mode", { enum: ["daily", "festival_day"] }).notNull(),
  maxGiftsPerVisitor: integer("max_gifts_per_visitor").notNull(),
  closesAt: integer("closes_at").notNull(),
  allowAnonymous: integer("allow_anonymous", { mode: "boolean" }).notNull().default(true),
  status: text({ enum: ["active", "paused", "disabled"] }).notNull().default("active"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, (table) => [
  foreignKey({ columns: [table.siteId, table.festivalId], foreignColumns: [festivals.siteId, festivals.id] }),
  foreignKey({ columns: [table.siteId, table.themeId], foreignColumns: [themes.siteId, themes.id] }),
  index("calendars_site_created").on(table.siteId, table.createdAt),
  check("calendars_status", sql`${table.status} in ('active', 'paused', 'disabled')`),
  check("calendars_unlock_mode", sql`${table.unlockMode} in ('daily', 'festival_day')`),
  check("calendars_positive_quota", sql`${table.maxGiftsPerVisitor} > 0`),
]);

export const calendarSlots = sqliteTable("calendar_slots", {
  id: text().notNull().primaryKey(),
  calendarId: text("calendar_id").notNull().references(() => calendars.id, { onDelete: "cascade" }),
  slotNo: integer("slot_no").notNull(),
  localDate: text("local_date").notNull(),
  unlockAt: integer("unlock_at").notNull(),
}, (table) => [
  unique("calendar_slots_number").on(table.calendarId, table.slotNo),
]);

export const gifts = sqliteTable("gifts", {
  id: text().notNull().primaryKey(),
  slotId: text("slot_id").notNull().unique().references(() => calendarSlots.id, { onDelete: "cascade" }),
  visitorHash: text("visitor_hash").notNull(),
  senderName: text("sender_name"),
  isAnonymous: integer("is_anonymous", { mode: "boolean" }).notNull(),
  message: text().notNull(),
  giftType: text("gift_type").notNull(),
  moderationStatus: text("moderation_status", { enum: ["visible", "hidden"] }).notNull().default("visible"),
  openedAt: integer("opened_at"),
  createdAt: integer("created_at").notNull(),
}, (table) => [
  check("gifts_moderation_status", sql`${table.moderationStatus} in ('visible', 'hidden')`),
  check("gifts_sender",
    sql`(${table.isAnonymous} = 1 and ${table.senderName} is null)
      or (${table.isAnonymous} = 0 and ${table.senderName} is not null)`),
]);

export const giftQuotas = sqliteTable("gift_quotas", {
  calendarId: text("calendar_id").notNull().references(() => calendars.id, { onDelete: "cascade" }),
  visitorHash: text("visitor_hash").notNull(),
  used: integer().notNull().default(0),
}, (table) => [
  primaryKey({ columns: [table.calendarId, table.visitorHash] }),
  check("gift_quotas_nonnegative", sql`${table.used} >= 0`),
]);

export const calendarAccess = sqliteTable("calendar_access", {
  id: text().notNull().primaryKey(),
  calendarId: text("calendar_id").notNull().references(() => calendars.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  kind: text({ enum: ["recovery", "session"] }).notNull(),
  expiresAt: integer("expires_at"),
  revokedAt: integer("revoked_at"),
  createdAt: integer("created_at").notNull(),
}, (table) => [
  index("access_calendar").on(table.calendarId),
  check("calendar_access_kind", sql`${table.kind} in ('recovery', 'session')`),
]);

export const reports = sqliteTable("reports", {
  id: text().notNull().primaryKey(),
  calendarId: text("calendar_id").notNull().references(() => calendars.id, { onDelete: "cascade" }),
  giftId: text("gift_id").references(() => gifts.id, { onDelete: "set null" }),
  reason: text().notNull(),
  status: text().notNull().default("pending"),
  createdAt: integer("created_at").notNull(),
}, (table) => [
  index("reports_status").on(table.status, table.createdAt),
  index("reports_calendar").on(table.calendarId),
  index("reports_gift").on(table.giftId),
]);

export const dailyStats = sqliteTable("daily_stats", {
  siteId: text("site_id").notNull().references(() => sites.id),
  day: text().notNull(),
  eventName: text("event_name").notNull(),
  count: integer().notNull().default(0),
}, (table) => [
  primaryKey({ columns: [table.siteId, table.day, table.eventName] }),
]);

export const idempotencyKeys = sqliteTable("idempotency_keys", {
  siteId: text("site_id").notNull().references(() => sites.id),
  scope: text().notNull(),
  keyHash: text("key_hash").notNull(),
  requestHash: text("request_hash").notNull(),
  resourceId: text("resource_id").notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [
  primaryKey({ columns: [table.siteId, table.scope, table.keyHash] }),
  index("idempotency_keys_created").on(table.createdAt),
]);

export const monetizationConfigs = sqliteTable("monetization_configs", {
  id: text().notNull().primaryKey(),
  siteId: text("site_id").notNull().references(() => sites.id),
  festivalId: text("festival_id"),
  scopeKey: text("scope_key").notNull(),
  mode: text({ enum: ["FREE", "ADS_ONLY", "PAID_ONLY", "HYBRID"] }).notNull(),
  active: integer({ mode: "boolean" }).notNull().default(true),
  version: integer().notNull(),
  updatedAt: integer("updated_at").notNull(),
}, (table) => [
  unique("monetization_configs_scope").on(table.siteId, table.scopeKey),
  foreignKey({ columns: [table.siteId, table.festivalId], foreignColumns: [festivals.siteId, festivals.id] }),
  check("monetization_configs_scope_key",
    sql`${table.scopeKey} = case when ${table.festivalId} is null then 'site' else 'festival:' || ${table.festivalId} end`),
  check("monetization_configs_mode", sql`${table.mode} in ('FREE', 'ADS_ONLY', 'PAID_ONLY', 'HYBRID')`),
  check("monetization_configs_version", sql`${table.version} > 0`),
]);

export const featureConfigs = sqliteTable("feature_configs", {
  siteId: text("site_id").notNull().references(() => sites.id),
  festivalId: text("festival_id"),
  scopeKey: text("scope_key").notNull(),
  featureKey: text("feature_key").notNull(),
  enabled: integer({ mode: "boolean" }).notNull(),
  accessMode: text("access_mode", { enum: ["free", "paid"] }).notNull(),
  priceMinor: integer("price_minor").notNull(),
  currency: text().notNull(),
  productKey: text("product_key"),
  active: integer({ mode: "boolean" }).notNull().default(true),
  version: integer().notNull(),
  updatedAt: integer("updated_at").notNull(),
}, (table) => [
  primaryKey({ columns: [table.siteId, table.scopeKey, table.featureKey] }),
  foreignKey({ columns: [table.siteId, table.festivalId], foreignColumns: [festivals.siteId, festivals.id] }),
  check("feature_configs_scope_key",
    sql`${table.scopeKey} = case when ${table.festivalId} is null then 'site' else 'festival:' || ${table.festivalId} end`),
  check("feature_configs_price", sql`${table.priceMinor} >= 0`),
  check("feature_configs_access_mode", sql`${table.accessMode} in ('free', 'paid')`),
  check("feature_configs_version", sql`${table.version} > 0`),
]);

export const adConfigs = sqliteTable("ad_configs", {
  siteId: text("site_id").notNull().primaryKey().references(() => sites.id),
  enabled: integer({ mode: "boolean" }).notNull().default(false),
  publisherId: text("publisher_id"),
  slotsJson: text("slots_json").notNull().default("[]"),
  routeAllowlistJson: text("route_allowlist_json").notNull().default("[]"),
  version: integer().notNull(),
}, (table) => [
  check("ad_configs_version", sql`${table.version} > 0`),
]);

export const products = sqliteTable("products", {
  id: text().notNull().primaryKey(),
  siteId: text("site_id").notNull(),
  festivalId: text("festival_id").notNull(),
  featureKey: text("feature_key").notNull(),
  productKey: text("product_key").notNull(),
  priceMinor: integer("price_minor").notNull(),
  currency: text().notNull(),
  provider: text({ enum: ["local", "waffo"] }).notNull().default("local"),
  providerProductId: text("provider_product_id"),
  active: integer({ mode: "boolean" }).notNull().default(true),
}, (table) => [
  foreignKey({ columns: [table.siteId, table.festivalId], foreignColumns: [festivals.siteId, festivals.id] }),
  unique("products_site_id").on(table.siteId, table.id),
  unique("products_price_version").on(table.siteId, table.festivalId, table.featureKey,
    table.productKey, table.priceMinor, table.currency),
  check("products_positive_price", sql`${table.priceMinor} > 0`),
]);

export const orders = sqliteTable("orders", {
  id: text().notNull().primaryKey(),
  siteId: text("site_id").notNull(),
  // The receipt keeps the calendar identity after the calendar is deleted.
  calendarId: text("calendar_id").notNull(),
  featureKey: text("feature_key").notNull(),
  productId: text("product_id").notNull(),
  priceMinor: integer("price_minor").notNull(),
  currency: text().notNull(),
  configVersion: text("config_version").notNull(),
  keyHash: text("key_hash").notNull(),
  status: text({ enum: ["pending", "paid", "cancelled", "refunded", "disputed"] }).notNull(),
  provider: text({ enum: ["local", "waffo"] }).notNull().default("local"),
  providerOrderId: text("provider_order_id"),
  checkoutSessionId: text("checkout_session_id"),
  checkoutUrl: text("checkout_url"),
  checkoutExpiresAt: integer("checkout_expires_at"),
  chargedMinor: integer("charged_minor"),
  createdAt: integer("created_at").notNull(),
}, (table) => [
  foreignKey({ columns: [table.siteId, table.productId], foreignColumns: [products.siteId, products.id] }),
  unique("orders_site_id").on(table.siteId, table.id),
  unique("orders_request_key").on(table.siteId, table.calendarId, table.keyHash),
  uniqueIndex("orders_current_feature").on(table.siteId, table.calendarId, table.featureKey)
    .where(sql`${table.status} IN ('pending', 'paid')`),
  uniqueIndex("orders_provider_order").on(table.siteId, table.providerOrderId)
    .where(sql`${table.providerOrderId} IS NOT NULL`),
  check("orders_status", sql`${table.status} IN ('pending', 'paid', 'cancelled', 'refunded', 'disputed')`),
  check("orders_positive_price", sql`${table.priceMinor} > 0`),
]);

export const paymentEvents = sqliteTable("payment_events", {
  siteId: text("site_id").notNull(),
  eventId: text("event_id").notNull(),
  orderId: text("order_id").notNull(),
  attemptId: text("attempt_id").notNull(),
  status: text({ enum: ["paid", "cancelled", "refunded", "disputed"] }).notNull(),
  receivedAt: integer("received_at").notNull(),
}, (table) => [
  primaryKey({ columns: [table.siteId, table.eventId] }),
  foreignKey({ columns: [table.siteId, table.orderId], foreignColumns: [orders.siteId, orders.id] }),
  index("payment_events_order").on(table.siteId, table.orderId),
  check("payment_events_status", sql`${table.status} IN ('paid', 'cancelled', 'refunded', 'disputed')`),
]);

export const entitlements = sqliteTable("entitlements", {
  siteId: text("site_id").notNull(),
  orderId: text("order_id").notNull(),
  grantedAt: integer("granted_at").notNull(),
  revokedAt: integer("revoked_at"),
}, (table) => [
  primaryKey({ columns: [table.siteId, table.orderId] }),
  foreignKey({ columns: [table.siteId, table.orderId], foreignColumns: [orders.siteId, orders.id] }),
]);

export const auditLogs = sqliteTable("audit_logs", {
  id: text().notNull().primaryKey(),
  siteId: text("site_id").notNull().references(() => sites.id),
  actorId: text("actor_id").notNull(),
  action: text({ enum: ["update", "rollback", "review", "hide", "dismiss"] }).notNull(),
  targetKey: text("target_key").notNull(),
  beforeJson: text("before_json"),
  afterJson: text("after_json").notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [
  index("audit_logs_site_target").on(table.siteId, table.targetKey, table.createdAt),
]);

export const requestLimits = sqliteTable("request_limits", {
  siteId: text("site_id").notNull().references(() => sites.id),
  action: text().notNull(),
  subject: text().notNull(),
  used: integer().notNull(),
  expiresAt: integer("expires_at").notNull(),
}, (table) => [
  primaryKey({ columns: [table.siteId, table.action, table.subject] }),
  index("request_limits_expires").on(table.expiresAt),
]);
