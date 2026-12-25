-- Buy-view inquiries from ?view=buy. These are purchase / info requests,
-- not credit applications, and they stay in Palmetto (no dealer notify, no CRM).

create table if not exists buy_inquiries (
  id text primary key,
  created_at timestamptz not null default now(),
  vehicle_id text not null default '',
  vehicle_slug text not null default '',
  vehicle_label text not null default '',
  dealer_name text not null default '',
  dealer_city text not null default '',
  price_cents integer not null default 0,
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null,
  message text not null default '',
  intent text not null,
  language text not null default 'en',
  attribution_json text not null default '{}',
  payload_json text not null default '{}',
  emailed_at timestamptz,
  email_error text not null default ''
);

create index if not exists buy_inquiries_created_idx
  on buy_inquiries (created_at desc);
