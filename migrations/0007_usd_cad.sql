-- USD-priced partner listings: keep the original US dollar amount and the
-- Bank of Canada rate used to convert shopper price_cents into CAD.

alter table vehicles add column if not exists price_usd_cents bigint;
alter table vehicles add column if not exists fx_rate numeric(12, 6);
alter table vehicles add column if not exists fx_date date;
