-- Mark synthetic Ads alert checks so they stay out of the daily cap and reporting.

alter table ad_sessions add column if not exists is_test boolean not null default false;

create index if not exists ad_sessions_is_test_idx on ad_sessions (is_test);
