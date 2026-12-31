import { getSql } from "@/lib/db";
import type { AdSessionRow } from "./email";
import {
  appendLeadCampaignContext,
  leadClickIds,
  type LeadAdSession,
  type LeadAttribution,
} from "./lead-alert";

export async function loadAdSessionForLead(
  attribution: LeadAttribution | undefined,
): Promise<LeadAdSession | null> {
  const ids = leadClickIds(attribution);
  if (!ids.gclid && !ids.gbraid && !ids.wbraid) return null;
  try {
    const sql = await getSql();
    const rows = await sql<AdSessionRow>`
      select *
      from ad_sessions
      where (${ids.gclid} <> '' and gclid = ${ids.gclid})
         or (${ids.gbraid} <> '' and gbraid = ${ids.gbraid})
         or (${ids.wbraid} <> '' and wbraid = ${ids.wbraid})
      order by last_activity_at desc
      limit 1
    `;
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

export async function withLeadAdContext(
  rendered: { subject: string; text: string; html: string },
  input: { attribution?: LeadAttribution; pageUrl?: string | null },
): Promise<{ subject: string; text: string; html: string }> {
  const session = await loadAdSessionForLead(input.attribution);
  return appendLeadCampaignContext(rendered, { ...input, session });
}
