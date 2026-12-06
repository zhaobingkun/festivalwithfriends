import { cleanupAllSites } from "@festival/database/cleanup";
import type { ApiBindings } from "./http";

const defaultRetentionDays = 365;
type CleanupMode = "off" | "dry-run" | "apply";

function parseRetentionDays(raw: ApiBindings["CLEANUP_RETENTION_DAYS"]) {
  if (raw === undefined || raw === "") return defaultRetentionDays;
  const parsed = typeof raw === "number" ? raw : /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= 3650 ? parsed : undefined;
}

function parseCleanupMode(raw: ApiBindings["CLEANUP_MODE"]): CleanupMode | undefined {
  if (raw === undefined || raw === "") return "off";
  return raw === "off" || raw === "dry-run" || raw === "apply" ? raw : undefined;
}

export async function runScheduledCleanup(env: ApiBindings, nowSeconds: number) {
  const mode = parseCleanupMode(env.CLEANUP_MODE);
  const retentionDays = parseRetentionDays(env.CLEANUP_RETENTION_DAYS);
  if (!mode || retentionDays === undefined) {
    console.warn(JSON.stringify({ event: "scheduled_cleanup", mode: "off", reason: "invalid_config" }));
    return { mode: "off" as const, skipped: true as const, reason: "invalid_config" as const };
  }
  if (mode === "off") {
    console.info(JSON.stringify({ event: "scheduled_cleanup", mode: "off", retentionDays }));
    return { mode: "off" as const, retentionDays, skipped: true as const };
  }
  const result = await cleanupAllSites(env.DB, { now: nowSeconds, retentionDays, apply: mode === "apply" });
  console.info(JSON.stringify({
    event: "scheduled_cleanup",
    mode: result.mode,
    retentionDays: result.retentionDays,
    sitesProcessed: result.sitesProcessed,
    totals: result.totals,
  }));
  return { ...result, skipped: false as const };
}
