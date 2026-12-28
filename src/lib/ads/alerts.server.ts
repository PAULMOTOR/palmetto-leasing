import { getSql } from "@/lib/db";
import { sendMail } from "@/lib/mail/send";
import {
  alertsEnabled,
  etParts,
  parseAlertMode,
  parseAlertRecipients,
  SESSION_IDLE_MS,
  shouldForceDigest,
} from "./alerts-config";
import { renderDigestEmail, renderSessionEmail, type AdEventRow, type AdSessionRow } from "./email";

async function loadSession(sessionId: string): Promise<{ session: AdSessionRow; events: AdEventRow[] } | null> {
  const sql = await getSql();
  const sessions = await sql<AdSessionRow>`select * from ad_sessions where id = ${sessionId} limit 1`;
  if (!sessions[0]) return null;
  const events = await sql<AdEventRow>`
    select created_at, name, path, vehicle_slug, vehicle_label, params_json
    from ad_events where session_id = ${sessionId}
    order by created_at asc, id asc
  `;
  return { session: sessions[0], events };
}

async function emailsSentToday(): Promise<number> {
  const sql = await getSql();
  const { day } = etParts();
  const rows = await sql<{ n: number }>`
    select count(*)::int as n from ad_alert_log l
    left join ad_sessions s on s.id = l.session_id
    where (l.sent_at at time zone 'America/Toronto')::date = ${day}::date
      and coalesce(s.is_test, false) = false
  `;
  return Number(rows[0]?.n ?? 0);
}

async function deliver(kind: string, sessionId: string | null, subject: string, text: string, html: string) {
  const recipients = parseAlertRecipients();
  if (!recipients.length) return { sent: 0 };
  let sent = 0;
  for (const to of recipients) {
    const result = await sendMail({ to, subject, text, html });
    if (result.ok) sent += 1;
  }
  if (sent) {
    const sql = await getSql();
    await sql`
      insert into ad_alert_log (kind, session_id, recipient_count)
      values (${kind}, ${sessionId}, ${sent})
    `;
  }
  return { sent };
}

export async function maybeSendInstantAlert(
  sessionId: string,
  trigger: "apply_submit" | "quote_request_submit" | "call_click",
) {
  if (!alertsEnabled()) return;
  const mode = parseAlertMode();
  const sentToday = await emailsSentToday();
  if (mode === "digest" || shouldForceDigest(sentToday)) return;
  const loaded = await loadSession(sessionId);
  if (!loaded) return;
  const sql = await getSql();
  const sessionFlags = loaded.session as AdSessionRow & {
    instant_apply_sent_at?: string;
    instant_quote_sent_at?: string;
  };
  if (trigger === "apply_submit" && sessionFlags.instant_apply_sent_at) {
    return;
  }
  if (trigger === "quote_request_submit" && sessionFlags.instant_quote_sent_at) {
    return;
  }
  const rendered = renderSessionEmail(loaded.session, loaded.events, "instant");
  const result = await deliver("instant", sessionId, rendered.subject, rendered.text, rendered.html);
  if (!result.sent) return;
  if (trigger === "apply_submit") {
    await sql`update ad_sessions set instant_apply_sent_at = now() where id = ${sessionId}`;
  } else if (trigger === "quote_request_submit") {
    await sql`update ad_sessions set instant_quote_sent_at = now() where id = ${sessionId}`;
  } else {
    await sql`update ad_sessions set instant_call_sent_at = now() where id = ${sessionId} and instant_call_sent_at is null`;
  }
}

export async function runAdAlertCron(): Promise<{
  mode: string;
  summaries: number;
  digest: number;
  forcedDigest: boolean;
}> {
  const mode = parseAlertMode();
  const recipients = parseAlertRecipients();
  if (mode === "off" || !recipients.length) {
    return { mode, summaries: 0, digest: 0, forcedDigest: false };
  }
  const sql = await getSql();
  await sql`
    update ad_sessions
    set is_test = true
    where coalesce(is_test, false) = false
      and (
        gclid = 'TEST-PALMETTO'
        or lower(utm_campaign) = 'test'
        or id ilike '%TEST%'
        or landing_url ilike '%palmetto_test=1%'
        or landing_url ilike '%palmetto_test=true%'
        or landing_url ilike '%palmetto_test=yes%'
      )
  `;
  const sentToday = await emailsSentToday();
  const forcedDigest = shouldForceDigest(sentToday);
  const digestMode = mode === "digest" || forcedDigest;
  const { hour } = etParts();

  if (digestMode) {
    if (hour !== 8) return { mode, summaries: 0, digest: 0, forcedDigest };
    const sessions = await sql<AdSessionRow>`
      select * from ad_sessions
      where action_count > 0 and digest_sent_at is null and coalesce(is_test, false) = false
      order by last_activity_at desc
      limit 100
    `;
    if (!sessions.length) return { mode, summaries: 0, digest: 0, forcedDigest };
    const items = [];
    for (const session of sessions) {
      const events = await sql<AdEventRow>`
        select created_at, name, path, vehicle_slug, vehicle_label, params_json
        from ad_events where session_id = ${session.id}
        order by created_at asc, id asc
      `;
      items.push({ session, events });
    }
    const rendered = renderDigestEmail(items);
    const result = await deliver("digest", null, rendered.subject, rendered.text, rendered.html);
    if (result.sent) {
      for (const session of sessions) {
        await sql`update ad_sessions set digest_sent_at = now() where id = ${session.id}`;
      }
    }
    return { mode, summaries: 0, digest: result.sent ? 1 : 0, forcedDigest };
  }

  const idleBefore = new Date(Date.now() - SESSION_IDLE_MS).toISOString();
  const sessions = await sql<AdSessionRow>`
    select * from ad_sessions
    where action_count > 0
      and summary_sent_at is null
      and coalesce(is_test, false) = false
      and last_activity_at <= ${idleBefore}
    order by last_activity_at asc
    limit 40
  `;
  let summaries = 0;
  for (const session of sessions) {
    const events = await sql<AdEventRow>`
      select created_at, name, path, vehicle_slug, vehicle_label, params_json
      from ad_events where session_id = ${session.id}
      order by created_at asc, id asc
    `;
    const rendered = renderSessionEmail(session, events, "summary");
    const result = await deliver("summary", session.id, rendered.subject, rendered.text, rendered.html);
    if (result.sent) {
      await sql`update ad_sessions set summary_sent_at = now() where id = ${session.id}`;
      summaries += 1;
    }
  }
  return { mode, summaries, digest: 0, forcedDigest };
}
