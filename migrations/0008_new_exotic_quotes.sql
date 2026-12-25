-- Quote requests from /lease-new and /fr/credit-bail-neuf.
-- These are leads, not credit applications. They stay in Palmetto until the CRM
-- has a non-application ingest path.

create table if not exists new_exotic_quotes (
  id text primary key,
  created_at timestamptz not null default now(),
  language text not null default 'en',
  brand text not null,
  brand_param text not null default '',
  model_trim text not null default '',
  allocation_status text not null,
  dealer_name text not null default '',
  term_months integer not null,
  km_per_year integer not null,
  down_payment text not null,
  lease_use text not null,
  province text not null,
  timeline text not null,
  first_name text not null,
  last_name text not null,
  email text not null,
  phone text not null,
  looking_for text not null default '',
  consent_contact boolean not null default false,
  attribution_json text not null default '{}',
  payload_json text not null default '{}',
  emailed_at timestamptz,
  email_error text not null default ''
);

create index if not exists new_exotic_quotes_created_idx
  on new_exotic_quotes (created_at desc);

alter table ad_sessions add column if not exists instant_quote_sent_at timestamptz;
