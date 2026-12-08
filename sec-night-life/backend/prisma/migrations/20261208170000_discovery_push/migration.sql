ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'NEARBY_VENUE_EVENT';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'FRIEND_LISTING';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'NEARBY_VENUE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'VENUE_COMPLIANCE';

CREATE TABLE IF NOT EXISTS "discovery_push_sent" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "entity_id" TEXT NOT NULL,
  "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "discovery_push_sent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "discovery_push_sent_user_id_kind_entity_id_key"
  ON "discovery_push_sent"("user_id", "kind", "entity_id");

CREATE INDEX IF NOT EXISTS "discovery_push_sent_kind_entity_id_idx"
  ON "discovery_push_sent"("kind", "entity_id");

CREATE INDEX IF NOT EXISTS "user_profiles_latitude_longitude_idx"
  ON "user_profiles"("latitude", "longitude");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'discovery_push_sent_user_id_fkey'
  ) THEN
    ALTER TABLE "discovery_push_sent"
      ADD CONSTRAINT "discovery_push_sent_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
