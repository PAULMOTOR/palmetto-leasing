-- Shopper "Email me this quote" requests. These are quote leads, not credit applications.

create table if not exists quote_emails (
  id text primary key,
  created_at timestamptz not null default now(),
  language text not null default 'en',
  first_name text not null,
  last_name text not null,
  email text not null,
  phone text not null default '',
  consent_contact boolean not null default false,
  vehicle_id text not null default '',
  vehicle_slug text not null default '',
  vehicle_label text not null default '',
  dealer_name text not null default '',
  dealer_slug text not null default '',
  stock_number text not null default '',
  vin text not null default '',
  price_cents bigint not null default 0,
  term_months integer not null,
  km_per_year integer not null,
  down_payment_cents bigint not null default 0,
  down_payment_rate numeric(6, 4) not null default 0,
  province text not null default '',
  monthly_cents bigint not null default 0,
  monthly_tax_cents bigint not null default 0,
  residual_cents bigint not null default 0,
  page_url text not null default '',
  attribution_json text not null default '{}',
  payload_json text not null default '{}',
  shopper_emailed_at timestamptz,
  lead_emailed_at timestamptz,
  email_error text not null default ''
);

create index if not exists quote_emails_created_idx
  on quote_emails (created_at desc);

create index if not exists quote_emails_email_idx
  on quote_emails (email);
