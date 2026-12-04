-- =============================================
-- Cost savings: Plaid clean-up, on-demand Plaid products, AI Coach limit
--
-- plaid_items.products — which Plaid products this bank connection has
--   consented to. New connections only get 'transactions'; 'investments' or
--   'liabilities' are added later, only when the user asks for them.
-- user_preferences.last_seen_at — the last day the user opened the app
--   (written at most once a day). The daily clean-up job uses it to find
--   bank connections nobody has looked at for 30+ days.
-- ai_usage — AI Coach messages used per user per calendar month (UTC).
--   Only the server (service role) can change it, through
--   claim_ai_message / release_ai_message; users can read their own rows so
--   the app can show "X messages left this month".
-- =============================================
alter table plaid_items add column if not exists products text[] not null default '{transactions}';

alter table user_preferences add column if not exists last_seen_at timestamptz;

create table if not exists ai_usage (
  user_id uuid references auth.users(id) on delete cascade not null,
  month text not null,                 -- 'YYYY-MM' (UTC)
  count integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, month)
);
alter table ai_usage enable row level security;
drop policy if exists "Users can view own ai usage" on ai_usage;
create policy "Users can view own ai usage" on ai_usage
  for select using (auth.uid() = user_id);

-- Takes one message from this month's allowance. Returns the new count, or
-- NULL when the user has already used p_limit messages. Atomic, so two
-- messages sent at the same moment can't both slip past the limit.
create or replace function claim_ai_message(p_user_id uuid, p_limit integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_month text := to_char(now() at time zone 'utc', 'YYYY-MM');
  v_count integer;
begin
  insert into ai_usage (user_id, month, count)
  values (p_user_id, v_month, 1)
  on conflict (user_id, month) do update
    set count = ai_usage.count + 1, updated_at = now()
    where ai_usage.count < p_limit
  returning count into v_count;
  return v_count; -- NULL when the WHERE above blocked the update
end;
$$;

-- Gives a message back when the AI call failed, so errors don't eat the allowance.
create or replace function release_ai_message(p_user_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update ai_usage set count = greatest(count - 1, 0), updated_at = now()
  where user_id = p_user_id and month = to_char(now() at time zone 'utc', 'YYYY-MM');
$$;

revoke all on function claim_ai_message(uuid, integer) from public, anon, authenticated;
revoke all on function release_ai_message(uuid) from public, anon, authenticated;
grant execute on function claim_ai_message(uuid, integer) to service_role;
grant execute on function release_ai_message(uuid) to service_role;
