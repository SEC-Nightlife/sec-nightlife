-- Dashboard ticket counts filter tickets by event.
CREATE INDEX IF NOT EXISTS "tickets_event_id_idx" ON "tickets"("event_id");
