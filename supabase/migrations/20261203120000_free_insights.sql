-- =============================================
-- FREE_INSIGHTS (Phase 4: one free AI insight per month for free users)
--
-- One row per user per calendar month ('YYYY-MM'). The server route
-- api/free-insight.js claims the row BEFORE calling Claude, so the AI is
-- called at most once per user per month no matter how often Home loads.
--
-- Security: users may only READ their own rows. There are deliberately no
-- insert/update/delete policies — only the server (service-role key) writes,
-- so nobody can delete their row from the browser to get extra AI calls.
--
-- NOT YET APPLIED to production. Apply with the Supabase SQL editor or
-- `supabase db push` after review.
-- =============================================
create table if not exists free_insights (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  status text not null default 'pending' check (status in ('pending', 'ready')),
  kind text,          -- 'subscriptions' | 'category_jump' | 'top_category'
  insight text,       -- the sentence shown to the user
  facts jsonb,        -- the real numbers the sentence was written from
  source text check (source in ('ai', 'template')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, month)
);

alter table free_insights enable row level security;

drop policy if exists "Users can view own free insights" on free_insights;
create policy "Users can view own free insights" on free_insights
  for select using (auth.uid() = user_id);
