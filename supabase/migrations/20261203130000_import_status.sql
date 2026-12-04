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
