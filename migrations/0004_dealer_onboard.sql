-- Consumer onboarding fields for imported AutoTrader rooftops.
-- crawl_enabled defaults false so imports stay off until Enable top N.
-- gallery_allowed defaults true: shopper galleries stay as they are today.
-- Admin can turn a gallery off only as a takedown if a dealer asks.

alter table dealerships add column if not exists autotrader_dealer_id text not null default '';
alter table dealerships add column if not exists crawl_enabled boolean not null default false;
alter table dealerships add column if not exists gallery_allowed boolean not null default true;
alter table dealerships add column if not exists source_status text not null default '';
alter table dealerships add column if not exists import_rank integer;

update dealerships
set crawl_enabled = true
where active = true
  and crawl_enabled = false;

update dealerships
set gallery_allowed = true
where gallery_allowed = false;

update dealerships
set autotrader_dealer_id = substring(inventory_url from 'autotrader\.ca/dealers/([0-9]+)')
where coalesce(autotrader_dealer_id, '') = ''
  and inventory_url ~* 'autotrader\.ca/dealers/[0-9]+';

update dealerships
set autotrader_dealer_id = substring(website_url from 'autotrader\.ca/dealers/([0-9]+)')
where coalesce(autotrader_dealer_id, '') = ''
  and website_url ~* 'autotrader\.ca/dealers/[0-9]+';

create index if not exists dealerships_autotrader_id_idx
  on dealerships (autotrader_dealer_id)
  where autotrader_dealer_id <> '';
