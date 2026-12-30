-- Columns previously added with ALTER TABLE on request paths.
-- Shopper inventory reads assume these exist after deploy-time migrate.

alter table dealerships add column if not exists show_commission boolean not null default false;
alter table dealerships add column if not exists commission_pct numeric(6,3) not null default 1;
alter table dealerships add column if not exists show_handling boolean not null default true;
alter table dealerships add column if not exists contact_email text not null default '';
alter table dealerships add column if not exists crm_onboard_url text not null default '';

alter table vehicles add column if not exists listing_checked_at timestamptz;
alter table vehicles add column if not exists thumbnail_source text not null default '';
alter table vehicles add column if not exists tile_rev integer not null default 1;
alter table vehicles add column if not exists price_usd_cents bigint;
alter table vehicles add column if not exists fx_rate numeric(12, 6);
alter table vehicles add column if not exists fx_date date;

alter table vehicles add column if not exists has_studio_thumb boolean
  generated always as (
    coalesce(thumbnail_source, '') = 'photographed'
    and coalesce(thumbnail_url, '') like 'data:image/%'
  ) stored;

create table if not exists dealer_users (
  id text primary key,
  dealership_id text not null,
  name text not null,
  email text not null,
  phone text not null default '',
  pin text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists dealer_users_email_idx on dealer_users (email);

create table if not exists image_fix_requests (
  id bigserial primary key,
  dealership_id text not null,
  vehicle_id text not null,
  note text not null default '',
  emailed_to text not null default '',
  email_ok boolean not null default false,
  email_error text not null default '',
  created_at timestamptz not null default now()
);
