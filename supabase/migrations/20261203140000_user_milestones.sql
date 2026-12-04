-- =============================================
-- USER_MILESTONES (Phase 6: small-win celebrations)
--
-- Records which celebrations a user has already been shown, so each one
-- appears only once (e.g. 'first_import', 'goal_<id>_50',
-- 'under_budget_3_weeks'). Users manage their own rows; RLS keeps everyone
-- limited to their own.
-- =============================================
create table if not exists user_milestones (
  user_id uuid not null references auth.users(id) on delete cascade,
  milestone_key text not null,
  shown_at timestamptz not null default now(),
  primary key (user_id, milestone_key)
);

alter table user_milestones enable row level security;

drop policy if exists "Users manage own milestones" on user_milestones;
create policy "Users manage own milestones" on user_milestones
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
