import { getSql } from "@/lib/db";

let ensured: Promise<void> | null = null;

/** Idempotent schema patches for portal features (works even if migration lag). */
export function ensurePortalSchema(): Promise<void> {
  ensured ??= (async () => {
    const sql = await getSql();
    const stmts = [
      `create table if not exists quote_settings (
        id integer primary key default 1 check (id = 1),
        base_interest_rate numeric(8, 6) not null default 0.059000,
        term_months integer not null default 36,
        residual_rate numeric(6, 4) not null default 0.5000,
        down_payment_rate numeric(6, 4) not null default 0.2000,
        updated_at timestamptz not null default now()
      )`,
      `insert into quote_settings (id) values (1) on conflict (id) do nothing`,
      `alter table dealerships add column if not exists referral_fee_bps integer not null default 150`,
      `alter table dealerships add column if not exists quote_rate_offset_bps integer not null default 0`,
      `alter table dealerships add column if not exists show_commission boolean not null default false`,
      `alter table dealerships add column if not exists commission_pct numeric(6,3) not null default 1`,
      `alter table dealerships add column if not exists portal_pin text`,
      `alter table dealerships add column if not exists show_handling boolean not null default true`,
      `alter table dealerships add column if not exists contact_email text not null default ''`,
      `alter table dealerships add column if not exists crm_onboard_url text not null default ''`,
      `alter table dealerships add column if not exists autotrader_dealer_id text not null default ''`,
      `alter table dealerships add column if not exists crawl_enabled boolean not null default false`,
      `alter table dealerships add column if not exists gallery_allowed boolean not null default true`,
      `alter table dealerships add column if not exists source_status text not null default ''`,
      `alter table dealerships add column if not exists import_rank integer`,
      `alter table crm_leads add column if not exists missing_docs text not null default '[]'`,
      `alter table crm_leads add column if not exists contract_status text not null default 'none'`,
      `alter table crm_leads add column if not exists buyout_cents bigint`,
      `alter table vehicles add column if not exists thumbnail_source text not null default ''`,
      `alter table vehicles add column if not exists listing_checked_at timestamptz`,
      `alter table vehicles add column if not exists tile_rev integer not null default 1`,
      `alter table vehicles add column if not exists price_usd_cents bigint`,
      `alter table vehicles add column if not exists fx_rate numeric(12, 6)`,
      `alter table vehicles add column if not exists fx_date date`,
      `alter table vehicles add column if not exists has_studio_thumb boolean generated always as (coalesce(thumbnail_source, '') = 'photographed' and coalesce(thumbnail_url, '') like 'data:image/%') stored`,
      `create table if not exists image_derivatives (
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
      )`,
      `create index if not exists image_derivatives_vehicle_idx on image_derivatives (vehicle_id, kind)`,
      `create table if not exists dealer_users (
        id text primary key,
        dealership_id text not null,
        name text not null,
        email text not null,
        phone text not null default '',
        pin text not null default '',
        active boolean not null default true,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )`,
      `create unique index if not exists dealer_users_email_idx on dealer_users (email)`,
      `create table if not exists image_fix_requests (
        id bigserial primary key,
        dealership_id text not null,
        vehicle_id text not null,
        note text not null default '',
        emailed_to text not null default '',
        email_ok boolean not null default false,
        email_error text not null default '',
        created_at timestamptz not null default now()
      )`,
      `insert into app_meta (key, value, updated_at)
        values ('image_support_email', 'Jeremyp@paulmotorcompany.com', now())
        on conflict (key) do nothing`,
    ];
    for (const text of stmts) {
      try {
        await sql.query(text);
      } catch (err) {
        // Column already exists / older pglite without IF NOT EXISTS
        const msg = err instanceof Error ? err.message : String(err);
        if (!/already exists|duplicate/i.test(msg)) {
          // try without IF NOT EXISTS
          try {
            await sql.query(text.replace(/ if not exists/gi, ""));
          } catch {
            /* ignore */
          }
        }
      }
    }
    try {
      const onboard = await sql<{ key: string }>`
        select key from app_meta where key = 'dealer_onboard_backfill' limit 1
      `;
      if (!onboard[0]) {
        await sql`update dealerships set crawl_enabled = true where active = true`;
        await sql`update dealerships set gallery_allowed = true`;
        await sql`
          insert into app_meta (key, value, updated_at)
          values ('dealer_onboard_backfill', '1', now())
          on conflict (key) do nothing
        `;
      }
    } catch {
      /* columns not ready yet */
    }
    try {
      const flagged = await sql<{ key: string }>`
        select key from app_meta where key = 'show_handling_alberta' limit 1
      `;
      if (!flagged[0]) {
        await sql`
          update dealerships
          set show_handling = false
          where lower(name) like '%ferrari%alberta%'
             or lower(id) like '%ferrari%alberta%'
        `;
        await sql`
          insert into app_meta (key, value, updated_at)
          values ('show_handling_alberta', '0', now())
          on conflict (key) do nothing
        `;
      }
    } catch {
      /* column not ready yet */
    }
  })().catch((err) => {
    ensured = null;
    throw err;
  });
  return ensured;
}
