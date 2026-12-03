import { describe, expect, it } from "vitest";
import { calendarSchedule, normalizeTimezone } from "../packages/calendar-engine/src/index";
import { festivalConfig } from "../packages/festival-config/src/index";
import fixture from "../configs/festivals/new-year-2027.json";

const epoch = (value: string) => Date.parse(value) / 1000;

describe("calendar date configuration", () => {
  it("builds eight slots across New Year in Los Angeles and Tokyo", () => {
    const config = festivalConfig.parse(fixture);
    const la = calendarSchedule(config, "America/Los_Angeles");
    const tokyo = calendarSchedule(config, "Asia/Tokyo");
    expect(la.slots).toHaveLength(8);
    expect(tokyo.slots.map(({ localDate }) => localDate)).toEqual(la.slots.map(({ localDate }) => localDate));
    expect(la.slots[0].unlockAt).toBe(epoch("2026-12-25T08:00:00Z"));
    expect(tokyo.slots.at(-1)?.unlockAt).toBe(epoch("2026-12-31T15:00:00Z"));
    expect(la.closesAt).toBe(epoch("2027-01-02T08:00:00Z"));
    expect(tokyo.closesAt).toBe(epoch("2027-01-01T15:00:00Z"));
  });

  it("uses the last local day's boundary in Festival Day mode", () => {
    const config = festivalConfig.parse({ ...fixture, unlockMode: "festival_day" });
    const schedule = calendarSchedule(config, "Asia/Tokyo");
    expect(new Set(schedule.slots.map(({ unlockAt }) => unlockAt))).toEqual(new Set([epoch("2026-12-31T15:00:00Z")]));
  });

  it("handles a DST transition through local dates rather than 24-hour intervals", () => {
    const config = { startDate: "2027-03-13", endDate: "2027-03-16", unlockMode: "daily" } as const;
    const { slots } = calendarSchedule(config, "America/Los_Angeles");
    expect(slots[2].unlockAt - slots[1].unlockAt).toBe(23 * 3600);
    expect(slots[3].unlockAt - slots[2].unlockAt).toBe(24 * 3600);
  });

  it("rejects invalid zones, dates, reversed or oversized ranges, and inconsistent themes", () => {
    expect(normalizeTimezone("America/NotARealCity")).toBeUndefined();
    expect(normalizeTimezone("+05:00")).toBeUndefined();
    expect(normalizeTimezone("GMT")).toBe("UTC");
    for (const changes of [
      { startDate: "2026-02-30" },
      { startDate: "2027-01-02" },
      { startDate: "2026-10-01" },
      { themeKeys: ["wrong-theme"] },
      { giftTypes: ["star", "star"] },
    ]) {
      expect(festivalConfig.safeParse({ ...fixture, ...changes }).success).toBe(false);
    }
  });
});
