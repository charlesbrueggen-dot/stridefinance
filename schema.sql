-- =============================================
-- Stride Finance - Supabase Database Schema
-- Run this entire file in your Supabase SQL Editor
-- =============================================

-- INCOME
create table if not exists income (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  source text not null,
  amount numeric(12,2) not null,
  date date not null,
  notes text,
  created_at timestamptz default now()
);
alter table income enable row level security;
create policy "Users can manage own income" on income for all using (auth.uid() = user_id);

-- EXPENSES
create table if not exists expenses (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  description text not null,
  amount numeric(12,2) not null,
  category text not null default 'Needs',
  subcategory text default 'Other',
  date date not null,
  notes text,
  recurring boolean default false,
  created_at timestamptz default now()
);
alter table expenses enable row level security;
create policy "Users can manage own expenses" on expenses for all using (auth.uid() = user_id);

-- ASSETS (for Net Worth)
create table if not exists assets (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  name text not null,
  value numeric(12,2) not null,
  category text default 'Other',
  purchase_date date,
  notes text,
  created_at timestamptz default now()
);
alter table assets enable row level security;
create policy "Users can manage own assets" on assets for all using (auth.uid() = user_id);

-- ACCOUNTS
create table if not exists accounts (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  name text not null,
  type text not null default 'Checking',
  balance numeric(12,2) default 0,
  institution text,
  notes text,
  created_at timestamptz default now()
);
alter table accounts enable row level security;
create policy "Users can manage own accounts" on accounts for all using (auth.uid() = user_id);

-- INVESTMENTS
create table if not exists investments (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  symbol text not null,
  name text,
  type text default 'Stock',
  shares numeric(12,4) not null,
  avg_cost numeric(12,4) not null,
  current_price numeric(12,4),
  portfolio_pct numeric(6,2),
  sector text default 'Other',
  created_at timestamptz default now()
);
alter table investments enable row level security;
create policy "Users can manage own investments" on investments for all using (auth.uid() = user_id);

-- GOALS
create table if not exists goals (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  title text not null,
  target_amount numeric(12,2) not null,
  current_amount numeric(12,2) default 0,
  target_date date,
  category text default 'Other',
  priority text default 'medium',
  created_at timestamptz default now()
);
alter table goals enable row level security;
create policy "Users can manage own goals" on goals for all using (auth.uid() = user_id);

-- LOANS
create table if not exists loans (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  person_name text not null,
  type text not null default 'lent',
  amount numeric(12,2) not null,
  interest_rate numeric(6,2) default 0,
  loan_date date not null,
  notes text,
  settled boolean default false,
  created_at timestamptz default now()
);
alter table loans enable row level security;
create policy "Users can manage own loans" on loans for all using (auth.uid() = user_id);

-- ACCOUNT_TRANSACTIONS (Plaid-synced + manually entered + CSV-imported transactions)
-- This table existed in production but was never scripted here — it was already being
-- ALTERed by the CSV-dedupe migrations below without ever having been CREATEd in
-- this file. This is its original base shape; reverse-engineered from the
-- live schema on 2026-07-17 (via information_schema + pg_policies) so this file is a
-- complete, accurate reference again. plaid_transaction_id, status, and the 'plaid'
-- source_type value are added by the Plaid migration block below (2026-07-19).
create table if not exists account_transactions (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  account_id uuid references accounts(id) on delete set null,
  description text not null,
  amount numeric(12,2) not null,
  date date not null default current_date,
  kind text not null default 'expense' check (kind in ('expense', 'income', 'transfer')),
  category text,
  subcategory text,
  source text,
  merchant text,
  card_last4 text,
  card_type text,
  auto_categorized boolean default false,
  label text,
  notes text,
  source_type text default 'manual',
  external_id text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table account_transactions enable row level security;
create policy "Users manage own transactions" on account_transactions for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Generic "bump updated_at on write" trigger function, reused by any table with an
-- updated_at column (currently just account_transactions).
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;
create trigger trg_acct_txn_updated_at before update on account_transactions
  for each row execute function set_updated_at();

-- =============================================
-- PLAID BANK SYNC (migration: replace_teller_with_plaid, applied 2026-07-19)
-- A schema reshape, not a data migration; see api/plaid/_sync-core.js for the sync logic.
-- Already applied to the live database; kept here so the schema file stays a
-- complete reference.
-- =============================================

-- One row per Plaid Item (one bank login, can cover multiple accounts).
-- access_token is used by the backend (service role) to call the Plaid API
-- on the user's behalf. cursor is /transactions/sync's pagination cursor,
-- persisted between syncs.
create table if not exists plaid_items (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  item_id text not null,                    -- Plaid item id
  access_token text not null,               -- Plaid access token
  institution_id text,
  institution_name text,
  status text default 'connected' check (status in ('connected', 'disconnected')),
  last_synced_at timestamptz,
  created_at timestamptz default now(),
  cursor text,
  unique (user_id, item_id)
);
alter table plaid_items enable row level security;
create policy "Users can view own plaid items"
  on plaid_items for select using (auth.uid() = user_id);

-- Hardening (migration: restrict_plaid_access_token_column, applied 2026-07-28):
-- RLS above is row-level only, so a user could otherwise SELECT their own
-- access_token directly (bank API credential) via a raw query, even though the
-- app itself never requests that column (see src/hooks/usePlaid.js's explicit
-- column list). Column-level REVOKE blocks it regardless of RLS, for both the
-- anon and authenticated roles; the service role used by api/plaid/*.js is
-- unaffected.
revoke select (access_token) on table plaid_items from authenticated, anon;

-- Plaid link columns on accounts
alter table accounts add column if not exists plaid_account_id text;
alter table accounts add column if not exists plaid_item_id uuid references plaid_items(id) on delete set null;
alter table accounts add constraint accounts_user_plaid_account_unique unique (user_id, plaid_account_id);

-- Plaid columns on account_transactions. Plaid's /accounts/get returns each account's cached
-- balance for free — so there's no running_balance column here at all.
alter table account_transactions add column if not exists plaid_transaction_id text unique;
alter table account_transactions add column if not exists status text default 'posted' check (status in ('posted', 'pending'));
alter table account_transactions drop constraint if exists account_transactions_source_type_check;
alter table account_transactions add constraint account_transactions_source_type_check
  check (source_type = any (array['manual'::text, 'csv_import'::text, 'plaid'::text]));

-- =============================================
-- CSV IMPORT DEDUPE (migrations: account_transactions_csv_import_dedupe_index,
-- account_transactions_csv_import_dedupe_constraint_fix; applied 2026-07-16).
-- Already applied to the live database; kept here so the schema file stays a
-- complete reference.
-- =============================================

-- external_id is set by the CSV importer (account + date + kind + amount +
-- normalized description). This unique constraint makes re-uploading the same
-- statement idempotent via upsert(..., { onConflict: 'user_id,external_id' }).
-- Must be a full (non-partial) constraint — PostgREST's upsert ON CONFLICT
-- inference can't target a partial index. Postgres already treats NULLs as
-- distinct in unique constraints, so rows from manual sources (which
-- never set external_id) can still repeat freely without a partial predicate.
alter table account_transactions add constraint account_transactions_user_external_id_key unique (user_id, external_id);

-- =============================================
-- TABLES ADDED DIRECTLY TO THE LIVE DATABASE (never scripted here first)
-- The five tables below existed in production but were missing from this file.
-- Definitions were reverse-engineered from the live schema on 2026-07-17 (via
-- information_schema + pg_policies) so this file is a complete, accurate
-- reference again.
-- =============================================

-- BALANCE (manual balance snapshots shown on the Balance page)
create table if not exists balance (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade,
  label text,
  amount numeric not null default 0,
  type text,
  date date,
  notes text,
  created_at timestamptz default now()
);
alter table balance enable row level security;
create policy "Users can view their own balance"   on balance for select using (auth.uid() = user_id);
create policy "Users can insert their own balance" on balance for insert with check (auth.uid() = user_id);
create policy "Users can update their own balance" on balance for update using (auth.uid() = user_id);
create policy "Users can delete their own balance" on balance for delete using (auth.uid() = user_id);

-- BALANCE_ACCOUNTS / BALANCE_GAINS (supporting breakdown tables for the Balance page)
create table if not exists balance_accounts (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade,
  name text,
  type text,
  balance numeric default 0,
  notes text,
  created_at timestamptz default now()
);
alter table balance_accounts enable row level security;
create policy "Users can manage their accounts" on balance_accounts for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists balance_gains (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade,
  description text,
  amount numeric default 0,
  type text,
  date date,
  notes text,
  created_at timestamptz default now()
);
alter table balance_gains enable row level security;
create policy "Users can manage their gains" on balance_gains for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- SUBSCRIPTIONS (Stripe Pro subscription state)
-- Written only by the server-side Stripe webhook (api/webhook.js), which authenticates
-- with the service role key and therefore bypasses RLS entirely — it does not need, and
-- must not be given, an explicit write policy here. End users can only read their own row.
--
-- SECURITY NOTE (2026-07-17): production briefly had an additional policy here,
-- "Service role can manage subscriptions", scoped to `public` with `USING (true)` for
-- ALL commands — despite its name it applied to every signed-in user, not just the
-- service role, letting anyone grant themselves Pro status for free via the client SDK.
-- It was dropped directly against the live database. Do not re-add a write policy for
-- `public`/`authenticated` on this table.
create table if not exists subscriptions (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade unique not null,
  stripe_customer_id text,
  stripe_subscription_id text,
  status text default 'free',
  price_id text,
  current_period_end timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table subscriptions enable row level security;
create policy "Users can view own subscription" on subscriptions for select using (auth.uid() = user_id);

-- TRACKED_SUBSCRIPTIONS (detected/manually-added recurring charges, Subscriptions page)
create table if not exists tracked_subscriptions (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  merchant_key text not null,
  name text not null,
  amount numeric not null,
  frequency text not null default 'monthly' check (frequency in ('weekly', 'monthly', 'yearly')),
  status text not null default 'active' check (status in ('active', 'cancelled')),
  last_charge_date date,
  cancel_url text,
  cancelled_at timestamptz,
  category text not null default 'Other',
  next_billing_date date,
  previous_amount numeric,
  price_changed_at timestamptz,
  source text not null default 'detected' check (source in ('detected', 'manual')),
  created_at timestamptz not null default now()
);
alter table tracked_subscriptions enable row level security;
create policy "Users manage own tracked subscriptions" on tracked_subscriptions for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- =============================================
-- BUDGETS (per category+subcategory monthly $ limit, Goals & Budgets page)
-- Existed live but was missing from this file (same situation as
-- account_transactions above) — reverse-engineered via list_tables on
-- 2026-07-28, at which point the `rollover` column below was also added.
-- =============================================
create table if not exists budgets (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  category text not null,
  subcategory text not null,
  monthly_limit numeric not null,
  created_at timestamptz default now()
);
alter table budgets enable row level security;
create policy "Users manage own budgets" on budgets for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Envelope-budgeting rollover (migration: add_budgets_rollover_column, applied 2026-07-28).
-- When true, Budgets.jsx carries a category's unspent (or overspent) amount into the next
-- month's effective limit, computed on the fly from spend history — no separate ledger table.
alter table budgets add column if not exists rollover boolean not null default false;

-- =============================================
-- TRANSACTION_RULES (migration: create_transaction_rules_table, applied 2026-07-28)
-- User-defined auto-categorization rules, checked before the built-in keyword rules in
-- useTransactions.js's autoCategorize(). Managed from the "Rules" tab on Accounts.jsx.
-- =============================================
create table if not exists transaction_rules (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  match_field text not null default 'description' check (match_field in ('description', 'merchant')),
  match_value text not null,
  set_kind text check (set_kind in ('expense', 'income', 'transfer')),
  set_category text,
  set_subcategory text,
  set_label text,
  priority int not null default 0,
  created_at timestamptz not null default now()
);
alter table transaction_rules enable row level security;
create policy "Users manage own transaction rules" on transaction_rules for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- =============================================
-- HOUSEHOLD SHARING (migration: create_household_sharing, applied 2026-07-28)
-- Lets a small group of users share core money data with each other. Opt-in and
-- additive — a solo user with no household sees zero behavior change.
-- Shared scope (v1): accounts, account_transactions, income, expenses, goals, budgets.
-- NOT shared: investments, loans, subscriptions, AI Coach — those stay personal-only.
-- Managed from Settings.jsx via src/hooks/useHousehold.js.
-- =============================================
create table if not exists households (
  id uuid default gen_random_uuid() primary key,
  name text not null default 'My Household',
  created_by uuid references auth.users(id) on delete cascade not null,
  created_at timestamptz not null default now()
);
alter table households enable row level security;

-- unique(user_id): a user belongs to at most one household at a time (MVP simplification).
create table if not exists household_members (
  household_id uuid references households(id) on delete cascade not null,
  user_id uuid references auth.users(id) on delete cascade not null unique,
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
alter table household_members enable row level security;

create table if not exists household_invite_codes (
  id uuid default gen_random_uuid() primary key,
  household_id uuid references households(id) on delete cascade not null,
  code text not null unique,
  created_by uuid references auth.users(id) on delete cascade not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table household_invite_codes enable row level security;

create policy "Members can view their household" on households for select
  using (id in (select household_id from household_members where user_id = auth.uid()));
create policy "Users can create a household" on households for insert
  with check (created_by = auth.uid());

-- Joining someone ELSE happens via redeem_household_invite() below, not a direct insert —
-- the insert policy here only covers adding your own membership row.
create policy "Members can view their household roster" on household_members for select
  using (household_id in (select household_id from household_members hm where hm.user_id = auth.uid()));
create policy "Users can add their own membership" on household_members for insert
  with check (user_id = auth.uid());
create policy "Users can leave their household" on household_members for delete
  using (user_id = auth.uid());

-- Deliberately NOT selectable by code alone (would let anyone enumerate codes) — redemption
-- goes through redeem_household_invite() instead, which runs with elevated privileges
-- specifically to look up a code without needing a public SELECT policy.
create policy "Members can view their household's invite codes" on household_invite_codes for select
  using (household_id in (select household_id from household_members where user_id = auth.uid()));
create policy "Members can create invite codes for their household" on household_invite_codes for insert
  with check (household_id in (select household_id from household_members where user_id = auth.uid()));
create policy "Members can revoke their household's invite codes" on household_invite_codes for delete
  using (household_id in (select household_id from household_members where user_id = auth.uid()));

-- Fix (migration: fix_household_rls_infinite_recursion, applied 2026-07-28):
-- The "Members can view their household roster" policy above self-references
-- household_members from within its own USING clause. Postgres has to re-evaluate
-- that same RLS-protected table to check the policy, which re-triggers the policy,
-- forever — "infinite recursion detected in policy for relation household_members"
-- (42P17). This wasn't just a household_members problem: every other shared-scope
-- table's policy also subqueries household_members to find peer user_ids, so the
-- recursion took down accounts, account_transactions, income, expenses, goals, and
-- budgets too (surfaced in production as three simultaneous HTTP 500s from
-- PostgREST, which looked exactly like "my data disappeared" client-side even
-- though every row was intact).
--
-- Fixed by moving the self-referencing lookups into SECURITY DEFINER functions.
-- A SECURITY DEFINER function runs with the privileges of the function owner, not
-- the calling role, so its internal query against household_members bypasses RLS
-- entirely instead of re-entering it — breaking the recursion. All affected
-- policies below were redefined to call these functions instead of inlining the
-- subquery.
create or replace function my_household_id()
returns uuid language sql security definer stable set search_path = public as $$
  select household_id from household_members where user_id = auth.uid() limit 1;
$$;
grant execute on function my_household_id() to authenticated;

create or replace function my_household_user_ids()
returns setof uuid language sql security definer stable set search_path = public as $$
  select hm2.user_id from household_members hm1
  join household_members hm2 on hm2.household_id = hm1.household_id
  where hm1.user_id = auth.uid();
$$;
grant execute on function my_household_user_ids() to authenticated;

drop policy if exists "Members can view their household roster" on household_members;
create policy "Members can view their household roster" on household_members for select
  using (household_id = my_household_id());

drop policy if exists "Members can view their household" on households;
create policy "Members can view their household" on households for select
  using (id = my_household_id());

drop policy if exists "Members can view their household's invite codes" on household_invite_codes;
create policy "Members can view their household's invite codes" on household_invite_codes for select
  using (household_id = my_household_id());
drop policy if exists "Members can create invite codes for their household" on household_invite_codes;
create policy "Members can create invite codes for their household" on household_invite_codes for insert
  with check (household_id = my_household_id());
drop policy if exists "Members can revoke their household's invite codes" on household_invite_codes;
create policy "Members can revoke their household's invite codes" on household_invite_codes for delete
  using (household_id = my_household_id());

-- Atomically validates + redeems an invite code, adding the calling user to that household.
create or replace function redeem_household_invite(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_household_id uuid;
begin
  select household_id into v_household_id
  from household_invite_codes
  where code = p_code and expires_at > now();

  if v_household_id is null then
    raise exception 'Invalid or expired invite code';
  end if;

  insert into household_members (household_id, user_id)
  values (v_household_id, auth.uid())
  on conflict (user_id) do update set household_id = excluded.household_id, joined_at = now();

  return v_household_id;
end;
$$;
grant execute on function redeem_household_invite(text) to authenticated;

-- Extends the shared-scope tables' original "own rows only" policy (see each table's
-- CREATE POLICY above) with an OR clause for household peers. Household members can view/
-- edit/delete each other's rows once joined (like a shared checkbook) — INSERTs still default
-- to the caller's own auth.uid() client-side, same trust model the original policies already
-- relied on (none of them had an explicit WITH CHECK either). account_transactions is the one
-- exception: it keeps an explicit `with check (auth.uid() = user_id)` so even household members
-- can only ever insert transactions under their own identity (extra care around Plaid-synced
-- data/plaid_transaction_id attribution).
drop policy if exists "Users can manage own income" on income;
create policy "Users can manage own or household income" on income for all
  using (auth.uid() = user_id or user_id in (select my_household_user_ids()));

drop policy if exists "Users can manage own expenses" on expenses;
create policy "Users can manage own or household expenses" on expenses for all
  using (auth.uid() = user_id or user_id in (select my_household_user_ids()));

drop policy if exists "Users can manage own goals" on goals;
create policy "Users can manage own or household goals" on goals for all
  using (auth.uid() = user_id or user_id in (select my_household_user_ids()));

drop policy if exists "Users can manage own accounts" on accounts;
create policy "Users can manage own or household accounts" on accounts for all
  using (auth.uid() = user_id or user_id in (select my_household_user_ids()));

drop policy if exists "Users manage own transactions" on account_transactions;
create policy "Users manage own or household transactions" on account_transactions for all
  using (auth.uid() = user_id or user_id in (select my_household_user_ids()))
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own budgets" on budgets;
create policy "Users manage own or household budgets" on budgets for all
  using (auth.uid() = user_id or user_id in (select my_household_user_ids()));

-- ─────────────────────────────────────────────────────────────────────────────
-- DEBTS, AI COACH HISTORY, RETIREMENT PLANNER (added 2026-11-29)
-- debts: credit cards, student loans and other real debts (the older `loans` table
-- stays as the person-to-person IOU tracker). debt_payments: payment log per debt.
-- coach_conversations/coach_messages: saved AI Coach chats. retirement_plans: one
-- saved set of Retirement Planner inputs per user.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists debts (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null default auth.uid(),
  kind text not null check (kind in ('credit_card','student_loan','auto_loan','mortgage','personal_loan','medical','other')),
  name text not null,
  lender text,
  balance numeric(12,2) not null default 0,
  original_balance numeric(12,2),
  apr numeric(6,3) not null default 0,
  minimum_payment numeric(12,2) not null default 0,
  due_day int check (due_day between 1 and 31),
  credit_limit numeric(12,2),
  promo_apr numeric(6,3),
  promo_end_date date,
  annual_fee numeric(10,2),
  account_id uuid references accounts(id) on delete set null,
  loan_type text,
  repayment_plan text,
  loan_status text,
  forgiveness_program text,
  qualifying_payments int not null default 0,
  start_date date,
  term_months int,
  notes text,
  paid_off boolean not null default false,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table debts enable row level security;
create policy "Users manage own debts" on debts for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create index if not exists debts_user_idx on debts(user_id);

create table if not exists debt_payments (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null default auth.uid(),
  debt_id uuid references debts(id) on delete cascade not null,
  amount numeric(12,2) not null check (amount > 0),
  paid_on date not null default current_date,
  counts_toward_forgiveness boolean not null default false,
  note text,
  created_at timestamptz default now()
);
alter table debt_payments enable row level security;
create policy "Users manage own debt payments" on debt_payments for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create index if not exists debt_payments_debt_idx on debt_payments(debt_id, paid_on desc);

create table if not exists coach_conversations (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null default auth.uid(),
  title text not null default 'New chat',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table coach_conversations enable row level security;
create policy "Users manage own coach conversations" on coach_conversations for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create index if not exists coach_conversations_user_idx on coach_conversations(user_id, updated_at desc);

create table if not exists coach_messages (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null default auth.uid(),
  conversation_id uuid references coach_conversations(id) on delete cascade not null,
  role text not null check (role in ('user','assistant')),
  content text not null,
  created_at timestamptz default now()
);
alter table coach_messages enable row level security;
create policy "Users manage own coach messages" on coach_messages for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create index if not exists coach_messages_conv_idx on coach_messages(conversation_id, created_at);

create table if not exists retirement_plans (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  inputs jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now()
);
alter table retirement_plans enable row level security;
create policy "Users manage own retirement plan" on retirement_plans for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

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

-- =============================================
-- USER_IMPORT_STATUS (Phase 5: remember each user's last successful import)
--
-- One row per user. Import.jsx upserts it after every successful CSV/XLS
-- import; Home and Accounts read it to show free users a "your last import
-- was N days ago" reminder.
--
-- Not sensitive (just dates and a count), so users manage their own row
-- directly — RLS keeps everyone limited to their own.
-- =============================================
create table if not exists user_import_status (
  user_id uuid primary key references auth.users(id) on delete cascade,
  first_import_at timestamptz not null default now(),
  last_import_at timestamptz not null default now(),
  last_import_rows integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table user_import_status enable row level security;

drop policy if exists "Users manage own import status" on user_import_status;
create policy "Users manage own import status" on user_import_status
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Backfill from transactions people have already imported, so existing users
-- get an accurate "last import" date right away.
insert into user_import_status (user_id, first_import_at, last_import_at, last_import_rows)
select user_id, min(created_at), max(created_at), 0
from account_transactions
where source_type = 'csv_import'
group by user_id
on conflict (user_id) do nothing;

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

-- =============================================
-- Plaid Investments & Liabilities import
--
-- When a user presses "Connect brokerage" (Investments page) or "Connect
-- loans" (Loans page), holdings are imported into `investments` and loan
-- details into `debts`. These columns tie each imported row back to its Plaid
-- connection so later imports update it instead of adding a duplicate.
-- Rows the user adds by hand leave them empty. When the bank is disconnected
-- the row stays and simply becomes a manual entry (on delete set null).
-- =============================================
alter table investments add column if not exists plaid_item_id uuid references plaid_items(id) on delete set null;
alter table investments add column if not exists plaid_holding_id text;  -- '<plaid account_id>:<security_id>'
do $$ begin
  alter table investments add constraint investments_user_plaid_holding_unique unique (user_id, plaid_holding_id);
exception when duplicate_object or duplicate_table then null; end $$;

alter table debts add column if not exists plaid_item_id uuid references plaid_items(id) on delete set null;
alter table debts add column if not exists plaid_account_id text;
do $$ begin
  alter table debts add constraint debts_user_plaid_account_unique unique (user_id, plaid_account_id);
exception when duplicate_object or duplicate_table then null; end $$;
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
