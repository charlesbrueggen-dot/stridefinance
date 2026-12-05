-- =============================================
-- Household security fixes (security review, 2026-12-05)
--
-- 1. Anyone could join ANY household just by inserting a household_members
--    row with that household's id — no invite code needed — and then read and
--    edit that family's income, expenses, accounts, transactions, goals and
--    budgets. Now a direct insert is only allowed into a household you
--    created yourself (the "create household" step). Everyone else joins
--    through redeem_household_invite().
-- 2. Invite codes could be used by any number of people for 7 days. They are
--    now single-use: redeeming one deletes it.
-- 3. Guessing invite codes had no limit. redeem_household_invite() now allows
--    10 tries per user per hour. A wrong code returns NULL instead of raising
--    an error, so the attempt is still recorded (an error would roll it back).
-- 4. The household helper functions could be called by signed-out visitors.
--    Now only signed-in users can call them.
-- =============================================

-- 1. Creators can see the household they created (needed by the insert check
--    below, and by createHousehold()'s insert().select()).
drop policy if exists "Creators can view their household" on households;
create policy "Creators can view their household" on households for select
  using (created_by = auth.uid());

drop policy if exists "Users can add their own membership" on household_members;
drop policy if exists "Creators can add themselves to their household" on household_members;
create policy "Creators can add themselves to their household" on household_members for insert
  with check (
    user_id = auth.uid()
    and exists (select 1 from households h where h.id = household_id and h.created_by = auth.uid())
  );

-- 3. Attempt log for the rate limit. No policies: only the function below
--    (security definer) reads or writes it.
create table if not exists household_invite_attempts (
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index if not exists household_invite_attempts_user_time
  on household_invite_attempts (user_id, attempted_at);
alter table household_invite_attempts enable row level security;

-- 2 + 3. Single-use, rate-limited redemption.
create or replace function redeem_household_invite(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_household_id uuid;
  v_recent integer;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;

  select count(*) into v_recent
  from household_invite_attempts
  where user_id = v_uid and attempted_at > now() - interval '1 hour';
  if v_recent >= 10 then
    raise exception 'Too many invite code attempts. Please wait an hour and try again.';
  end if;

  delete from household_invite_attempts where attempted_at < now() - interval '1 day';
  insert into household_invite_attempts (user_id) values (v_uid);

  delete from household_invite_codes
  where code = p_code and expires_at > now()
  returning household_id into v_household_id;

  if v_household_id is null then
    return null; -- wrong or expired code; the app shows "invalid or expired"
  end if;

  insert into household_members (household_id, user_id)
  values (v_household_id, v_uid)
  on conflict (user_id) do update set household_id = excluded.household_id, joined_at = now();

  return v_household_id;
end;
$$;

-- 4. Signed-in users only.
revoke all on function redeem_household_invite(text) from public, anon;
revoke all on function my_household_id() from public, anon;
revoke all on function my_household_user_ids() from public, anon;
grant execute on function redeem_household_invite(text) to authenticated;
grant execute on function my_household_id() to authenticated;
grant execute on function my_household_user_ids() to authenticated;
