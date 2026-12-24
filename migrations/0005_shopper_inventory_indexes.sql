-- Shopper homepage paging: avoid detoasting studio-tile blobs on every list,
-- and index the columns used to filter and sort a page of inventory.

alter table vehicles add column if not exists thumbnail_source text not null default '';
alter table vehicles add column if not exists tile_rev integer not null default 1;

alter table vehicles add column if not exists has_studio_thumb boolean
  generated always as (
    coalesce(thumbnail_source, '') = 'photographed'
    and coalesce(thumbnail_url, '') like 'data:image/%'
  ) stored;

create index if not exists vehicles_shopper_grid_idx
  on vehicles (status, price_cents desc)
  where status = 'active';

create index if not exists vehicles_shopper_studio_idx
  on vehicles (has_studio_thumb, price_cents desc)
  where status = 'active' and has_studio_thumb = true;

create index if not exists vehicles_year_idx on vehicles (year);
create index if not exists vehicles_model_idx on vehicles (model);
create index if not exists vehicles_dealer_status_idx on vehicles (dealership_id, status);
create index if not exists vehicles_make_year_idx on vehicles (make, year);
