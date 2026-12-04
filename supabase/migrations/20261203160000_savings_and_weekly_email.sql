-- =============================================
-- Phase 8: "Stride helped you save" + weekly recap email
--
-- tracked_subscriptions.cancel_intent_at — set when the user taps
--   "I want to cancel" on a detected subscription (a reminder; it is NOT
--   counted as savings until they confirm they actually cancelled).
-- user_preferences.weekly_email_enabled — the weekly recap on/off switch
--   (also flipped off by the email's unsubscribe link).
-- user_preferences.last_weekly_email_at — so a user never gets the same
--   week's recap twice, even if the scheduled job runs again.
-- user_preferences.last_test_email_at — limits "send me a test" to one
--   every 2 minutes.
-- Existing RLS policies on both tables already limit users to their own rows.
-- =============================================
alter table tracked_subscriptions add column if not exists cancel_intent_at timestamptz;

alter table user_preferences add column if not exists weekly_email_enabled boolean not null default true;
alter table user_preferences add column if not exists last_weekly_email_at timestamptz;
alter table user_preferences add column if not exists last_test_email_at timestamptz;
