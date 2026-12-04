-- =============================================
-- USER_PREFERENCES (Phase 7: bill & subscription alerts on/off)
--
-- One row per user for simple on/off settings that should follow the user
-- across devices. A missing row means "all defaults" (alerts ON).
-- Users manage only their own row (RLS).
-- =============================================
create table if not exists user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  bill_alerts_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table user_preferences enable row level security;

drop policy if exists "Users manage own preferences" on user_preferences;
create policy "Users manage own preferences" on user_preferences
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
