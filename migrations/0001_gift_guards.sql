CREATE TRIGGER gift_guard BEFORE INSERT ON gifts BEGIN
  SELECT CASE
    WHEN c.status = 'disabled' THEN RAISE(ABORT, 'FORBIDDEN')
    WHEN c.closes_at <= unixepoch() THEN RAISE(ABORT, 'CALENDAR_CLOSED')
    WHEN c.status = 'paused' THEN RAISE(ABORT, 'CALENDAR_PAUSED')
    WHEN NEW.is_anonymous = 1 AND c.allow_anonymous = 0 THEN RAISE(ABORT, 'FORBIDDEN')
    WHEN EXISTS (SELECT 1 FROM gifts WHERE slot_id = NEW.slot_id) THEN RAISE(ABORT, 'SLOT_TAKEN')
    WHEN COALESCE(q.used, 0) >= c.max_gifts_per_visitor THEN RAISE(ABORT, 'GIFT_LIMIT')
  END
  FROM calendar_slots s JOIN calendars c ON c.id = s.calendar_id
  LEFT JOIN gift_quotas q ON q.calendar_id = c.id AND q.visitor_hash = NEW.visitor_hash
  WHERE s.id = NEW.slot_id;
END;
--> statement-breakpoint
CREATE TRIGGER gift_count AFTER INSERT ON gifts BEGIN
  INSERT INTO gift_quotas (calendar_id, visitor_hash, used)
  SELECT calendar_id, NEW.visitor_hash, 1 FROM calendar_slots WHERE id = NEW.slot_id
  ON CONFLICT (calendar_id, visitor_hash) DO UPDATE SET used = used + 1;
END;
