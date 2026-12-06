import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { runScheduledCleanup } from "../apps/api/src/scheduled";
import { localDatabase } from "./helpers/local-db";

let db: D1Database;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ db, dispose } = await localDatabase());
  await db.batch([
    db.prepare("INSERT INTO sites (id, site_key, name, locale) VALUES ('site-a', 'site-a', 'Site A', 'en')"),
    db.prepare("INSERT INTO sites (id, site_key, name, locale) VALUES ('site-b', 'site-b', 'Site B', 'en')"),
    db.prepare(`INSERT INTO festivals (id, site_id, festival_key, year, version, start_date, end_date, unlock_mode, config_json)
      VALUES ('f-a', 'site-a', 'new-year', 2027, 1, '2026-12-25', '2027-01-01', 'daily', '{}'),
             ('f-b', 'site-b', 'new-year', 2027, 1, '2026-12-25', '2027-01-01', 'daily', '{}')`),
    db.prepare(`INSERT INTO themes (id, site_id, theme_key, config_json)
      VALUES ('t-a', 'site-a', 'midnight-gold', '{}'), ('t-b', 'site-b', 'midnight-gold', '{}')`),
  ]);
});

afterAll(async () => {
  await dispose();
});

describe("scheduled cleanup worker job", () => {
  it("skips safely when disabled or misconfigured, previews in dry-run, and applies across sites without logging secrets", async () => {
    const now = 2_000_000_000;
    const expiredClose = now - 366 * 86_400;
    const activeClose = now - 10 * 86_400;
    const secretWish = "Private wish text that must never appear in cron logs";
    const secretTokenHash = "tok-hash-expired-session";

    await db.batch([
      db.prepare(`INSERT INTO calendars
        (id, site_id, festival_id, theme_id, slug, nickname, title, description, timezone, start_date, end_date, unlock_mode, closes_at, max_gifts_per_visitor, allow_anonymous, status, created_at, updated_at)
        VALUES
        ('cal-a-old', 'site-a', 'f-a', 't-a', 'slug-a-old', 'OwnerA', 'Old A', '', 'UTC', '2026-12-25', '2027-01-01', 'daily', ?1, 3, 1, 'active', ?1, ?1),
        ('cal-a-keep', 'site-a', 'f-a', 't-a', 'slug-a-keep', 'OwnerKeep', 'Keep A', '', 'UTC', '2026-12-25', '2027-01-01', 'daily', ?2, 3, 1, 'active', ?2, ?2),
        ('cal-b-old', 'site-b', 'f-b', 't-b', 'slug-b-old', 'OwnerB', 'Old B', '', 'UTC', '2026-12-25', '2027-01-01', 'daily', ?1, 3, 1, 'active', ?1, ?1)
      `).bind(expiredClose, activeClose),
      db.prepare(`INSERT INTO calendar_slots (id, calendar_id, slot_no, local_date, unlock_at)
        VALUES ('slot-a-old', 'cal-a-old', 1, '2026-12-25', ?1), ('slot-a-keep', 'cal-a-keep', 1, '2026-12-25', ?2)`)
        .bind(expiredClose - 86_400, activeClose - 86_400),
      db.prepare(`INSERT INTO gifts (id, slot_id, visitor_hash, sender_name, is_anonymous, message, gift_type, created_at)
        VALUES ('gift-a-old', 'slot-a-old', 'visitor-a', 'Friend', 0, ?1, 'star', ?2)`)
        .bind(secretWish, expiredClose - 100),
      db.prepare(`INSERT INTO calendar_access (id, calendar_id, token_hash, kind, expires_at, created_at)
        VALUES ('sess-keep-old', 'cal-a-keep', ?1, 'session', ?2, ?2)`)
        .bind(secretTokenHash, now - 60),
      db.prepare(`INSERT INTO idempotency_keys (site_id, scope, key_hash, request_hash, resource_id, created_at)
        VALUES ('site-a', 'create', 'k-old', 'r1', 'cal-a-keep', ?1), ('site-b', 'create', 'k-b', 'r2', 'cal-b-old', ?2)`)
        .bind(now - 2 * 86_400, now),
      db.prepare(`INSERT INTO request_limits (site_id, action, subject, used, expires_at)
        VALUES ('site-a', 'create', 'sub-1', 1, ?1)`)
        .bind(now - 10),
    ]);

    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const baseEnv = { DB: db, APP_ENV: "production" };
      expect(await runScheduledCleanup(baseEnv, now)).toMatchObject({ mode: "off", skipped: true });
      expect(await runScheduledCleanup({ ...baseEnv, CLEANUP_MODE: "unknown" }, now))
        .toMatchObject({ mode: "off", skipped: true, reason: "invalid_config" });
      expect(await runScheduledCleanup({ ...baseEnv, CLEANUP_MODE: "apply", CLEANUP_RETENTION_DAYS: 0 }, now))
        .toMatchObject({ mode: "off", skipped: true, reason: "invalid_config" });

      const preview = await runScheduledCleanup({ ...baseEnv, CLEANUP_MODE: "dry-run", CLEANUP_RETENTION_DAYS: 365 }, now);
      expect(preview).toMatchObject({
        mode: "dry-run",
        retentionDays: 365,
        sitesProcessed: 2,
        skipped: false,
        totals: { idempotencyKeys: 2, sessions: 1, rateLimits: 1, calendars: 2 },
      });
      expect(await db.prepare("SELECT COUNT(*) AS count FROM calendars").first("count")).toBe(3);

      const applied = await runScheduledCleanup({ ...baseEnv, CLEANUP_MODE: "apply", CLEANUP_RETENTION_DAYS: "365" }, now);
      expect(applied).toMatchObject({
        mode: "apply",
        retentionDays: 365,
        sitesProcessed: 2,
        skipped: false,
        totals: { idempotencyKeys: 2, sessions: 1, rateLimits: 1, calendars: 2 },
      });
      expect(await db.prepare("SELECT id FROM calendars").all()).toMatchObject({ results: [{ id: "cal-a-keep" }] });
      expect(await db.prepare("SELECT COUNT(*) AS count FROM gifts").first("count")).toBe(0);

      const rerun = await runScheduledCleanup({ ...baseEnv, CLEANUP_MODE: "apply", CLEANUP_RETENTION_DAYS: 365 }, now);
      expect(rerun).toMatchObject({
        mode: "apply",
        totals: { idempotencyKeys: 0, sessions: 0, rateLimits: 0, calendars: 0 },
      });

      const logged = [...infoSpy.mock.calls, ...warnSpy.mock.calls].flat().join("\n");
      expect(logged).toContain('"event":"scheduled_cleanup"');
      expect(logged).not.toContain(secretWish);
      expect(logged).not.toContain(secretTokenHash);
      expect(logged).not.toContain("OwnerA");
    } finally {
      infoSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});
