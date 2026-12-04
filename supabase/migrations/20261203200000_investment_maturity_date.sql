-- =============================================
-- investments.maturity_date — when a bond pays back its face value.
--
-- The Bond form has always sent maturity_date, but there was no column for it,
-- so saving a bond failed ("column not found"). Optional; null for stocks,
-- ETFs, crypto and funds. Existing RLS policies already limit users to their
-- own rows.
-- =============================================
alter table investments add column if not exists maturity_date date;
