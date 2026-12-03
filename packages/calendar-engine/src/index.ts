import { Temporal } from "@js-temporal/polyfill";

export type UnlockMode = "daily" | "festival_day";

export function normalizeTimezone(value: string): string | undefined {
  if (!/^[a-z][a-z0-9._+-]*(?:\/[a-z0-9._+-]+)*$/i.test(value)) return undefined;
  try {
    return new Intl.DateTimeFormat("en", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

export function dateCount(startDate: string, endDate: string) {
  return Temporal.PlainDate.from(startDate).until(Temporal.PlainDate.from(endDate)).days + 1;
}

export function calendarSchedule(config: { startDate: string; endDate: string; unlockMode: UnlockMode }, timezone: string) {
  const { startDate, endDate, unlockMode } = config;
  const dates = dateCount(startDate, endDate);
  if (dates < 1 || dates > 31) throw new RangeError("A festival must span 1–31 days.");
  const start = Temporal.PlainDate.from(startDate);
  const end = Temporal.PlainDate.from(endDate);
  const seconds = (date: Temporal.PlainDate) => date.toZonedDateTime(timezone).epochMilliseconds / 1000;

  const slots = Array.from({ length: dates }, (_, index) => {
    const date = start.add({ days: index });
    return { slotNo: index + 1, localDate: date.toString(), unlockAt: seconds(unlockMode === "daily" ? date : end) };
  });
  return { slots, closesAt: seconds(end.add({ days: 1 })) };
}
