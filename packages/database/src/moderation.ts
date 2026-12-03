type Report = { id: string; slug: string; calendarId: string; giftId: string | null; reason: string; status: string };

const matchingReport = `
  FROM reports r JOIN calendars c ON c.id = r.calendar_id
  WHERE c.site_id = ? AND r.id = ?
`;

export async function listReports(db: D1Database, siteId: string) {
  const { results } = await db.prepare(`
    SELECT r.id, c.slug, r.status, r.created_at AS createdAt
    FROM reports r JOIN calendars c ON c.id = r.calendar_id
    WHERE c.site_id = ? ORDER BY r.created_at DESC, r.id LIMIT 50
  `).bind(siteId).all();
  return results;
}

export async function moderateReport(db: D1Database, input: {
  siteId: string; reportId: string; actor: string; action: "review" | "hide" | "dismiss"; giftId?: string;
}) {
  const { siteId, reportId, actor, action } = input;
  if (!/^[a-zA-Z0-9._@-]{1,100}$/.test(actor)) throw new Error("An operator identifier is required.");

  const report = await db.prepare(`
    SELECT r.id, c.slug, c.id AS calendarId, r.gift_id AS giftId, r.status,
      CASE WHEN ?1 = 'review' THEN r.reason ELSE '' END AS reason
    ${matchingReport}
  `).bind(action, siteId, reportId).first<Report>();
  if (!report) throw new Error("Report not found for this site.");
  const auditId = crypto.randomUUID();

  if (action === "review") {
    const [audit, { results }] = await db.batch([
      db.prepare(`
        INSERT INTO audit_logs (id, site_id, actor_id, action, target_key, after_json, created_at)
        SELECT ?, c.site_id, ?, 'review', 'report:' || r.id, '{}', unixepoch() ${matchingReport}
      `).bind(auditId, actor, siteId, reportId),
      db.prepare(`
        SELECT g.id AS giftId, s.slot_no AS slotNo, g.moderation_status AS visibility
        FROM gifts g JOIN calendar_slots s ON s.id = g.slot_id
        WHERE s.calendar_id = ? AND EXISTS (SELECT 1 FROM audit_logs WHERE id = ?)
        ORDER BY s.slot_no
      `).bind(report.calendarId, auditId),
    ]);
    if (!audit.meta.changes) throw new Error("Report no longer exists.");
    const { id, slug, giftId, reason, status } = report;
    return { id, slug, giftId, reason, status, gifts: results, auditId };
  }

  const selected = report.giftId ?? input.giftId;
  if (action === "hide" && (!selected || (report.giftId && input.giftId && input.giftId !== report.giftId))) {
    throw new Error("Select a gift from the reported calendar.");
  }
  const targetStatus = action === "hide" ? "resolved" : "dismissed";
  const visibilityGuard = action === "hide" ? `AND EXISTS (
    SELECT 1 FROM gifts g JOIN calendar_slots s ON s.id = g.slot_id
    WHERE g.id = ? AND s.calendar_id = r.calendar_id
  )` : "";
  const statements = [
    db.prepare(`
      INSERT INTO audit_logs (id, site_id, actor_id, action, target_key, before_json, after_json, created_at)
      SELECT ?, c.site_id, ?, ?, 'report:' || r.id, json_object('status', r.status), ?, unixepoch()
      ${matchingReport} AND r.status = 'pending' ${visibilityGuard}
    `).bind(auditId, actor, action, JSON.stringify({
      status: targetStatus, ...(action === "hide" ? { giftId: selected, visibility: "hidden" } : {}),
    }), siteId, reportId, ...(action === "hide" ? [selected] : [])),
    db.prepare(`
      UPDATE reports SET status = ?, gift_id = COALESCE(gift_id, ?)
        WHERE id = ? AND EXISTS (SELECT 1 FROM audit_logs WHERE id = ?)
    `).bind(targetStatus, action === "hide" ? selected : null, reportId, auditId),
  ];
  if (action === "hide") statements.push(db.prepare(`
    UPDATE gifts SET moderation_status = 'hidden' WHERE id = ?
      AND EXISTS (SELECT 1 FROM audit_logs WHERE id = ?)
  `).bind(selected, auditId));

  const [audit] = await db.batch(statements);
  if (!audit.meta.changes) throw new Error("Report already handled or gift does not belong to the reported calendar.");
  return { reportId, status: targetStatus, auditId };
}
