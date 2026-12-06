const day = 86_400;

export async function cleanupSite(db: D1Database, options: {
  siteId: string; now: number; retentionDays: number; apply?: boolean;
}) {
  const { siteId, now, retentionDays, apply } = options;
  if (!Number.isSafeInteger(now) || now < 0 || !Number.isSafeInteger(retentionDays) || retentionDays < 1 || retentionDays > 3650) {
    throw new Error("Choose a valid cleanup time and retention period.");
  }
  const cutoff = now - retentionDays * day;
  const expiredCalendars = "site_id = ?1 AND closes_at <= ?2";
  function statement(query: string, ...values: (number | string)[]) {
    const sql = apply ? `DELETE FROM ${query} RETURNING 1 AS count` : `SELECT COUNT(*) AS count FROM ${query}`;
    return db.prepare(sql).bind(...values);
  }
  const statements = [
    statement(`idempotency_keys
      WHERE site_id = ?1 AND (created_at <= ?3 OR EXISTS (
        SELECT 1 FROM calendars c WHERE ${expiredCalendars}
        AND ((idempotency_keys.scope = 'create' AND idempotency_keys.resource_id = c.id)
          OR idempotency_keys.scope = ('gift:' || c.id))
      ))
    `, siteId, cutoff, now - day),
    statement(`calendar_access WHERE kind = 'session'
      AND (expires_at <= ?2 OR revoked_at <= ?2)
      AND calendar_id IN (SELECT id FROM calendars WHERE site_id = ?1)
    `, siteId, now),
    statement("request_limits WHERE site_id = ?1 AND expires_at <= ?2", siteId, now),
    statement(`calendars WHERE ${expiredCalendars}`, siteId, cutoff),
  ];
  const [idempotencyKeys, sessions, rateLimits, calendars] = (await db.batch<{ count: number }>(statements))
    .map((result) => apply ? result.results.length : (result.results[0]?.count ?? 0));
  return { mode: apply ? "apply" : "dry-run", retentionDays, idempotencyKeys, sessions, rateLimits, calendars } as const;
}

export async function cleanupAllSites(db: D1Database, options: {
  now: number; retentionDays: number; apply?: boolean;
}) {
  const { now, retentionDays, apply } = options;
  if (!Number.isSafeInteger(now) || now < 0 || !Number.isSafeInteger(retentionDays) || retentionDays < 1 || retentionDays > 3650) {
    throw new Error("Choose a valid cleanup time and retention period.");
  }
  const { results: rows } = await db.prepare("SELECT id, site_key FROM sites ORDER BY id").all<{ id: string; site_key: string }>();
  const totals = { idempotencyKeys: 0, sessions: 0, rateLimits: 0, calendars: 0 };
  const sites: Array<{ siteKey: string; idempotencyKeys: number; sessions: number; rateLimits: number; calendars: number }> = [];
  for (const row of rows) {
    const result = await cleanupSite(db, { siteId: row.id, now, retentionDays, apply });
    totals.idempotencyKeys += result.idempotencyKeys;
    totals.sessions += result.sessions;
    totals.rateLimits += result.rateLimits;
    totals.calendars += result.calendars;
    sites.push({
      siteKey: row.site_key,
      idempotencyKeys: result.idempotencyKeys,
      sessions: result.sessions,
      rateLimits: result.rateLimits,
      calendars: result.calendars,
    });
  }
  return { mode: apply ? "apply" : "dry-run", retentionDays, sitesProcessed: sites.length, totals, sites } as const;
}
