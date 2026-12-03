import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPlatformProxy } from "wrangler";

let dispose: () => Promise<void>;
let db: D1Database;

beforeAll(async () => {
  const platform = await getPlatformProxy<{ DB: D1Database }>({
    configPath: resolve("apps/api/wrangler.jsonc"),
    persist: false,
    remoteBindings: false,
  });
  dispose = platform.dispose;
  db = platform.env.DB;
  const migrations = (await readdir("migrations")).filter((name) => name.endsWith(".sql")).sort();
  for (const migration of migrations) {
    const sql = await readFile(resolve("migrations", migration), "utf8");
    await db.batch(sql.split("--> statement-breakpoint")
      .map((statement) => statement.trim()).filter(Boolean).map((statement) => db.prepare(statement)));
  }

  for (const siteId of ["a", "b"]) {
    await db.batch([
      db.prepare("INSERT INTO sites (id, site_key, name) VALUES (?1, ?1, ?1)").bind(siteId),
      db.prepare(`INSERT INTO festivals
        (id, site_id, festival_key, year, version, start_date, end_date, unlock_mode, config_json)
        VALUES (?1, ?1, 'festival', 2030, 1, '2030-01-01', '2030-01-04', 'daily', '{}')`).bind(siteId),
      db.prepare("INSERT INTO themes (id, site_id, theme_key, config_json) VALUES (?1, ?1, 'theme', '{}')").bind(siteId),
    ]);
  }
});

afterAll(async () => {
  await dispose?.();
});

function insertCalendar(
  calendarId: string,
  options: {
    siteId?: string;
    festivalId?: string;
    themeId?: string;
    quota?: number;
    status?: string;
    closesIn?: number;
    allowAnonymous?: number;
  } = {},
) {
  const {
    siteId = "a", festivalId = siteId, themeId = siteId, quota = 1,
    status = "active", closesIn = 3600, allowAnonymous = 1,
  } = options;

  return db.prepare(`INSERT INTO calendars (
    id, site_id, festival_id, theme_id, slug, nickname, title, timezone,
    start_date, end_date, unlock_mode, max_gifts_per_visitor, closes_at, allow_anonymous,
    status, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, 'Alex', 'Countdown', 'UTC',
    '2030-01-01', '2030-01-04', 'daily', ?, unixepoch() + ?, ?, ?, unixepoch(), unixepoch()
  )`).bind(calendarId, siteId, festivalId, themeId, calendarId, quota, closesIn, allowAnonymous, status);
}

function insertSlot(calendarId: string, slotNo: number) {
  return db.prepare(`INSERT INTO calendar_slots (id, calendar_id, slot_no, local_date, unlock_at)
    VALUES (?, ?, ?, '2030-01-01', unixepoch())`).bind(`${calendarId}-${slotNo}`, calendarId, slotNo);
}

function insertGift(slotId: string, giftId = slotId, visitor = "visitor") {
  return db.prepare(`INSERT INTO gifts (id, slot_id, visitor_hash, is_anonymous, message, gift_type, created_at)
    VALUES (?, ?, ?, 1, 'Wishing you well!', 'gift', unixepoch())`).bind(giftId, slotId, visitor);
}

describe("D1 constraints and atomic writes", () => {
  it("enforces both site-scoped foreign keys and permits a new festival version", async () => {
    await expect(insertCalendar("cross-site-festival", { festivalId: "b" }).run()).rejects.toThrow(/FOREIGN KEY/);
    await expect(insertCalendar("cross-site-theme", { themeId: "b" }).run()).rejects.toThrow(/FOREIGN KEY/);
    await db.prepare(`INSERT INTO festivals
      SELECT 'a-v2', site_id, festival_key, year, 2, start_date, end_date, unlock_mode, config_json
      FROM festivals WHERE id = 'a'`).run();
    expect(await db.prepare("SELECT version FROM festivals WHERE id = 'a-v2'").first("version")).toBe(2);
  });

  it("rolls back a failed calendar and slot batch", async () => {
    await expect(db.batch([insertCalendar("rollback-calendar"), insertSlot("rollback-calendar", 1),
      insertSlot("rollback-calendar", 1)])).rejects.toThrow(/UNIQUE/);
    expect(await db.prepare("SELECT id FROM calendars WHERE id = ?").bind("rollback-calendar").first()).toBeNull();
  });

  it("preserves a configurable quota on failure and after deleting a gift", async () => {
    const id = "config-quota";
    await db.batch([insertCalendar(id, { quota: 2 }), ...[1, 2, 3].map((number) => insertSlot(id, number))]);
    await expect(db.batch([insertGift(`${id}-1`), insertGift(`${id}-1`, "duplicate")])).rejects.toThrow("SLOT_TAKEN");
    expect(await db.prepare("SELECT used FROM gift_quotas WHERE calendar_id = ?").bind(id).first()).toBeNull();
    await db.batch([insertGift(`${id}-1`), insertGift(`${id}-2`)]);
    await db.prepare("DELETE FROM gifts WHERE slot_id = ?").bind(`${id}-1`).run();
    await expect(insertGift(`${id}-3`).run()).rejects.toThrow("GIFT_LIMIT");
    expect(await db.prepare("SELECT used FROM gift_quotas WHERE calendar_id = ?").bind(id).first("used")).toBe(2);
  });

  it("rejects a paused calendar, an expired calendar and anonymous gifts as distinct states", async () => {
    await db.batch([
      insertCalendar("paused", { status: "paused" }), insertSlot("paused", 1),
      insertCalendar("closed", { closesIn: -1 }), insertSlot("closed", 1),
      insertCalendar("anonymous-off", { allowAnonymous: 0 }), insertSlot("anonymous-off", 1),
    ]);
    await expect(insertGift("paused-1").run()).rejects.toThrow("CALENDAR_PAUSED");
    await expect(insertGift("closed-1").run()).rejects.toThrow("CALENDAR_CLOSED");
    await expect(insertGift("anonymous-off-1").run()).rejects.toThrow("FORBIDDEN");
  });
});
