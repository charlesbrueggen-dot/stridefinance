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
