CREATE TRIGGER gift_sent_stat AFTER INSERT ON gifts BEGIN
  INSERT INTO daily_stats (site_id, day, event_name, count)
  SELECT c.site_id, date(NEW.created_at, 'unixepoch'), 'gift_sent', 1
  FROM calendar_slots s JOIN calendars c ON c.id = s.calendar_id
  WHERE s.id = NEW.slot_id
  ON CONFLICT (site_id, day, event_name) DO UPDATE SET count = count + 1;
END;
--> statement-breakpoint
CREATE TRIGGER gift_opened_stat AFTER UPDATE OF opened_at ON gifts
WHEN OLD.opened_at IS NULL AND NEW.opened_at IS NOT NULL BEGIN
  INSERT INTO daily_stats (site_id, day, event_name, count)
  SELECT c.site_id, date(NEW.opened_at, 'unixepoch'), 'gift_opened', 1
  FROM calendar_slots s JOIN calendars c ON c.id = s.calendar_id
  WHERE s.id = NEW.slot_id
  ON CONFLICT (site_id, day, event_name) DO UPDATE SET count = count + 1;
END;
