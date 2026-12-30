-- Prebuilt AVIF / WebP / JPEG delivery copies of studio tiles and gallery photos.
-- Originals stay in vehicles.thumbnail_url and vehicles.photo_urls.

create table if not exists image_derivatives (
  cache_key text primary key,
  kind text not null,
  vehicle_id text not null,
  variant text not null default '',
  width integer not null,
  format text not null,
  content_type text not null,
  payload_b64 text not null,
  byte_length integer not null,
  source_fingerprint text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists image_derivatives_vehicle_idx
  on image_derivatives (vehicle_id, kind);
