import { getSql } from "@/lib/db";
import { ensurePortalSchema } from "@/lib/db/ensure-portal-schema";
import {
  ACTION_EVENTS,
  furthestStep,
  isTestAdSession,
  isTrackedAdTouch,
  sanitizeApplicant,
  sanitizeFieldName,
  type AdTrackTouch,
} from "./session";
import { geoForSession, isAnonymousAdSession, type TrackConsent } from "./privacy";
import { maybeSendInstantAlert } from "./alerts.server";

export type IncomingTrackEvent = {
  name: string;
  path?: string;
  vehicle_slug?: string;
  vehicle_label?: string;
  params?: Record<string, unknown>;
  applicant_name?: string;
  applicant_email?: string;
};

const ALLOWED = new Set([
  "page_view",
  "vehicle_view",
  "quote_open",
  "quote_request_submit",
  "quote_adjust",
  "province_selected",
  "apply_start",
  "apply_submit",
  "buy_inquiry_submit",
  "call_click",
  "whatsapp_click",
  "save_quote",
  "save_quote_open",
  "save_quote_submit",
  "quote_close",
  "gallery_thumb",
  "gallery_swipe",
  "content_view",
  "view_toggle",
  "abandon",
]);

function clip(value: unknown, max = 200): string {
  return String(value || "")
    .trim()
    .slice(0, max);
}

function safeParams(params: Record<string, unknown> | undefined): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!params) return out;
  for (const [key, value] of Object.entries(params)) {
    if (["email", "phone", "address", "income", "firstName", "lastName", "name"].includes(key)) continue;
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      out[key.slice(0, 40)] = typeof value === "string" ? value.slice(0, 180) : value;
    }
  }
  if (typeof params.field === "string") out.field = sanitizeFieldName(params.field);
  return out;
}

export async function ingestAdTrack(input: {
  request: Request;
  sessionId: string;
  touch: AdTrackTouch;
  language: string;
  consent: TrackConsent;
  events: IncomingTrackEvent[];
}): Promise<{ ok: boolean; stored: number }> {
  if (!isTrackedAdTouch(input.touch)) return { ok: true, stored: 0 };
  const sessionId = clip(input.sessionId, 80);
  if (!sessionId) return { ok: false, stored: 0 };

  await ensurePortalSchema();
  const sql = await getSql();
  await ensureAdTrackingSchema(sql);

  const anonymous = isAnonymousAdSession({ headers: input.request.headers, consent: input.consent });
  const geo = geoForSession({ headers: input.request.headers, anonymous });
  const language = input.language === "fr" ? "fr" : "en";
  const isTest = isTestAdSession({
    sessionId,
    gclid: input.touch.gclid,
    utm_campaign: input.touch.utm_campaign,
    landing_url: input.touch.landing_url,
  });

  await sql`
    insert into ad_sessions (
      id, anonymous, consent_analytics, consent_ads, is_test,
      gclid, gbraid, wbraid, utm_source, utm_medium, utm_campaign, utm_term, utm_content,
      keyword, matchtype, campaignid, adgroupid, variant, language, device,
      city, province, country, landing_url, last_activity_at
    ) values (
      ${sessionId}, ${anonymous}, ${input.consent.analytics}, ${input.consent.ads}, ${isTest},
      ${clip(input.touch.gclid)}, ${clip(input.touch.gbraid)}, ${clip(input.touch.wbraid)},
      ${clip(input.touch.utm_source, 120)}, ${clip(input.touch.utm_medium, 120)},
      ${clip(input.touch.utm_campaign, 180)}, ${clip(input.touch.utm_term, 180)},
      ${clip(input.touch.utm_content, 180)}, ${clip(input.touch.keyword, 180)},
      ${clip(input.touch.matchtype, 40)}, ${clip(input.touch.campaignid, 40)},
      ${clip(input.touch.adgroupid, 40)}, ${clip(input.touch.variant, 40)},
      ${language}, ${clip(input.request.headers.get("user-agent") ? "" : "", 20)},
      ${geo.city}, ${geo.province}, ${geo.country}, ${clip(input.touch.landing_url, 500)},
      now()
    )
    on conflict (id) do update set
      last_activity_at = now(),
      anonymous = excluded.anonymous,
      consent_analytics = excluded.consent_analytics,
      consent_ads = excluded.consent_ads,
      is_test = ad_sessions.is_test or excluded.is_test,
      city = case when excluded.anonymous then '' else coalesce(nullif(excluded.city, ''), ad_sessions.city) end,
      province = case when excluded.anonymous then '' else coalesce(nullif(excluded.province, ''), ad_sessions.province) end,
      country = case when excluded.anonymous then '' else coalesce(nullif(excluded.country, ''), ad_sessions.country) end
  `;

  let stored = 0;
  let lastField = "";
  let lastEvent = "";
  let lastVehicle = "";
  let applicantName = "";
  let applicantEmail = "";
  const names: string[] = [];

  for (const event of input.events.slice(0, 40)) {
    const name = clip(event.name, 40);
    if (!ALLOWED.has(name)) continue;
    const params = safeParams(event.params);
    if (name === "abandon") lastField = sanitizeFieldName(String(params.field || ""));
    if (name === "apply_submit" || name === "quote_request_submit") {
      const applicant = sanitizeApplicant({
        name: event.applicant_name,
        email: event.applicant_email,
      });
      applicantName = applicant.name;
      applicantEmail = applicant.email;
    }
    lastEvent = name;
    if (event.vehicle_label || event.vehicle_slug) {
      lastVehicle = clip(event.vehicle_label || event.vehicle_slug, 160);
    }
    names.push(name);
    await sql`
      insert into ad_events (session_id, name, path, vehicle_slug, vehicle_label, params_json)
      values (
        ${sessionId},
        ${name},
        ${clip(event.path, 300)},
        ${clip(event.vehicle_slug, 180)},
        ${clip(event.vehicle_label, 180)},
        ${JSON.stringify(params)}
      )
    `;
    stored += 1;
  }

  const actionCount = names.filter((n) => ACTION_EVENTS.has(n)).length;
  const storedEvents = await sql<{ name: string }>`
    select name from ad_events where session_id = ${sessionId} order by created_at asc, id asc
  `;
  const step = furthestStep(storedEvents.map((row) => row.name));
  await sql`
    update ad_sessions set
      last_activity_at = now(),
      last_field = case when ${lastField} <> '' then ${lastField} else last_field end,
      last_event = case when ${lastEvent} <> '' then ${lastEvent} else last_event end,
      last_vehicle = case when ${lastVehicle} <> '' then ${lastVehicle} else last_vehicle end,
      furthest_step = ${step},
      action_count = action_count + ${actionCount},
      applicant_name = case when ${applicantName} <> '' then ${applicantName} else applicant_name end,
      applicant_email = case when ${applicantEmail} <> '' then ${applicantEmail} else applicant_email end,
      device = case when device = '' then ${clip(deviceFromUa(input.request.headers.get("user-agent")), 20)} else device end
    where id = ${sessionId}
  `;

  if (names.includes("apply_submit") || names.includes("quote_request_submit") || names.includes("call_click")) {
    await maybeSendInstantAlert(
      sessionId,
      names.includes("apply_submit")
        ? "apply_submit"
        : names.includes("quote_request_submit")
          ? "quote_request_submit"
          : "call_click",
    );
  }

  return { ok: true, stored };
}

function deviceFromUa(ua: string | null): string {
  const value = String(ua || "");
  if (/iPad|Tablet|PlayBook|Silk/i.test(value)) return "tablet";
  if (/Mobi|Android|iPhone|iPod/i.test(value)) return "mobile";
  return "desktop";
}

async function ensureAdTrackingSchema(sql: Awaited<ReturnType<typeof getSql>>) {
  await sql`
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
      instant_quote_sent_at timestamptz,
      instant_call_sent_at timestamptz,
      summary_sent_at timestamptz,
      digest_sent_at timestamptz,
      is_test boolean not null default false
    )
  `;
  await sql`alter table ad_sessions add column if not exists is_test boolean not null default false`;
  await sql`alter table ad_sessions add column if not exists instant_quote_sent_at timestamptz`;
  await sql`
    create table if not exists ad_events (
      id bigserial primary key,
      session_id text not null references ad_sessions(id) on delete cascade,
      created_at timestamptz not null default now(),
      name text not null,
      path text not null default '',
      vehicle_slug text not null default '',
      vehicle_label text not null default '',
      params_json text not null default '{}'
    )
  `;
  await sql`
    create table if not exists ad_alert_log (
      id bigserial primary key,
      sent_at timestamptz not null default now(),
      kind text not null,
      session_id text,
      recipient_count integer not null default 0
    )
  `;
}
