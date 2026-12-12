-- Resume admin announcement delivery after the publish request ends.
ALTER TABLE "platform_announcements" ADD COLUMN IF NOT EXISTS "notify_cursor" TEXT;
ALTER TABLE "platform_announcements" ADD COLUMN IF NOT EXISTS "notify_completed_at" TIMESTAMP(3);

-- A new account created from a promoter event link.
ALTER TYPE "PromoterConversionType" ADD VALUE IF NOT EXISTS 'ACCOUNT_SIGNUP';
