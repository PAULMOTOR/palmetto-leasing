-- First-party Google Ads session tracking for palmettoleasing.com.
-- Personal data is limited: anonymous sessions store no name/email/city/Clarity id.
-- apply_submit may store only the submitted applicant name and email.

create table if not exists ad_sessions (
  id text primary key,
  created_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  anonymous boolean not null default false,
  consent_analytics boolean,
  consent_ads boolean,
  gclid text not null default '',
  gbraid text not null default '',
  wbraid text not null default '',
  utm_source text not null default '',
  utm_medium text not null default '',
  utm_campaign text not null default '',
  utm_term text not null default '',
  utm_content text not null default '',
  keyword text not null default '',
  matchtype text not null default '',
  campaignid text not null default '',
  adgroupid text not null default '',
  variant text not null default '',
  language text not null default '',
  device text not null default '',
  city text not null default '',
  province text not null default '',
  country text not null default '',
  landing_url text not null default '',
  last_field text not null default '',
  furthest_step text not null default '',
  last_event text not null default '',
  last_vehicle text not null default '',
  applicant_name text not null default '',
  applicant_email text not null default '',
  action_count integer not null default 0,
  instant_apply_sent_at timestamptz,
  instant_call_sent_at timestamptz,
  summary_sent_at timestamptz,
  digest_sent_at timestamptz
);

create table if not exists ad_events (
  id bigserial primary key,
  session_id text not null references ad_sessions(id) on delete cascade,
  created_at timestamptz not null default now(),
  name text not null,
  path text not null default '',
  vehicle_slug text not null default '',
  vehicle_label text not null default '',
  params_json text not null default '{}'
);

create index if not exists ad_events_session_idx on ad_events (session_id, created_at);
create index if not exists ad_sessions_idle_idx on ad_sessions (last_activity_at)
  where summary_sent_at is null;

create table if not exists ad_alert_log (
  id bigserial primary key,
  sent_at timestamptz not null default now(),
  kind text not null,
  session_id text,
  recipient_count integer not null default 0
);

create index if not exists ad_alert_log_sent_idx on ad_alert_log (sent_at);
