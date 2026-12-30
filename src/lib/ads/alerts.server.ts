import { getSql } from "@/lib/db";

async function tagTestAdSessions() {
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
}

/** Tracking still stores sessions. Instant apply / quote / call emails are no longer sent from events. */
export async function maybeSendInstantAlert(
  _sessionId: string,
  _trigger: "apply_submit" | "quote_request_submit" | "call_click",
) {
  return;
}

/** Cron keeps is_test tagging. It no longer sends session summaries or daily digests. */
export async function runAdAlertCron(): Promise<{
  mode: string;
  summaries: number;
  digest: number;
  forcedDigest: boolean;
}> {
  await tagTestAdSessions();
  return { mode: "leads-only", summaries: 0, digest: 0, forcedDigest: false };
}
