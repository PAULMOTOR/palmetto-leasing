/**
 * Shared helpers for the one internal email sent after a real lead submit.
 * Session-summary / digest / call-click mail is no longer sent.
 */
import { isTestAdSession } from "./session";

export type LeadAttributionTouch = {
  gclid?: string | null;
  gbraid?: string | null;
  wbraid?: string | null;
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_term?: string | null;
  utm_content?: string | null;
  landing_path?: string | null;
};

export type LeadAttribution = {
  firstTouch?: LeadAttributionTouch | Record<string, string> | null;
  lastTouch?: LeadAttributionTouch | Record<string, string> | null;
  expiresAt?: string;
} | null;

export type LeadAdSession = {
  id: string;
  anonymous?: boolean;
  is_test?: boolean;
  gclid?: string;
  gbraid?: string;
  wbraid?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  keyword?: string;
  matchtype?: string;
  campaignid?: string;
  adgroupid?: string;
  variant?: string;
  language?: string;
  device?: string;
  landing_url?: string;
};

function clip(value: unknown, max = 200): string {
  return String(value ?? "")
    .trim()
    .slice(0, max);
}

function touchField(touch: LeadAttributionTouch | Record<string, string> | null | undefined, key: string): string {
  if (!touch || typeof touch !== "object") return "";
  return clip((touch as Record<string, unknown>)[key]);
}

export function leadTouches(attribution: LeadAttribution | undefined): Array<LeadAttributionTouch | Record<string, string>> {
  const out: Array<LeadAttributionTouch | Record<string, string>> = [];
  if (attribution?.firstTouch) out.push(attribution.firstTouch);
  if (attribution?.lastTouch && attribution.lastTouch !== attribution.firstTouch) out.push(attribution.lastTouch);
  return out;
}

export function leadClickIds(attribution: LeadAttribution | undefined): {
  gclid: string;
  gbraid: string;
  wbraid: string;
} {
  const last = attribution?.lastTouch;
  const first = attribution?.firstTouch;
  return {
    gclid: touchField(last, "gclid") || touchField(first, "gclid"),
    gbraid: touchField(last, "gbraid") || touchField(first, "gbraid"),
    wbraid: touchField(last, "wbraid") || touchField(first, "wbraid"),
  };
}

export function leadIsTest(input: {
  attribution?: LeadAttribution;
  pageUrl?: string | null;
  session?: LeadAdSession | null;
}): boolean {
  if (input.session?.is_test) return true;
  if (
    isTestAdSession({
      sessionId: input.session?.id,
      gclid: input.session?.gclid,
      utm_campaign: input.session?.utm_campaign,
      landing_url: input.session?.landing_url,
    })
  ) {
    return true;
  }
  if (isTestAdSession({ landing_url: input.pageUrl })) return true;
  for (const touch of leadTouches(input.attribution)) {
    if (
      isTestAdSession({
        gclid: touchField(touch, "gclid"),
        utm_campaign: touchField(touch, "utm_campaign"),
        landing_url: touchField(touch, "landing_path"),
      })
    ) {
      return true;
    }
  }
  return false;
}

export function tagTestSubject(subject: string, isTest: boolean): string {
  const value = String(subject || "").trim();
  if (!isTest) return value;
  if (/\[TEST\]/i.test(value)) return value;
  return `[TEST] ${value}`;
}

function utmLine(touch: LeadAttributionTouch | Record<string, string> | null | undefined): string {
  return (
    ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"]
      .map((key) => touchField(touch, key))
      .filter(Boolean)
      .join(" / ") || "—"
  );
}

export function leadCampaignLines(
  attribution: LeadAttribution | undefined,
  session?: LeadAdSession | null,
): string[] {
  const first = attribution?.firstTouch;
  const last = attribution?.lastTouch;
  const ids = leadClickIds(attribution);
  const fromAd = Boolean(
    ids.gclid ||
      ids.gbraid ||
      ids.wbraid ||
      session?.gclid ||
      session?.gbraid ||
      session?.wbraid ||
      session?.utm_campaign ||
      touchField(first, "utm_campaign") ||
      touchField(last, "utm_campaign"),
  );
  if (!fromAd && !session) return [];

  const lines = [
    "Ad campaign",
    `Campaign: ${session?.utm_campaign || touchField(last, "utm_campaign") || touchField(first, "utm_campaign") || "—"}`,
    `Ad group / content: ${session?.utm_content || touchField(last, "utm_content") || touchField(first, "utm_content") || "—"}`,
    `Keyword: ${session?.keyword || session?.utm_term || touchField(last, "utm_term") || touchField(first, "utm_term") || "—"}`,
    `Match type: ${session?.matchtype || "—"}`,
    `Campaign ID: ${session?.campaignid || "—"} · Ad group ID: ${session?.adgroupid || "—"}`,
    `Click IDs: gclid ${session?.gclid || ids.gclid || "—"} · gbraid ${session?.gbraid || ids.gbraid || "—"} · wbraid ${session?.wbraid || ids.wbraid || "—"}`,
    `A/B variant: ${session?.variant || "—"}`,
    `First UTM: ${utmLine(first)}`,
    `Last UTM: ${utmLine(last)}`,
    `Landing: ${session?.landing_url || touchField(last, "landing_path") || touchField(first, "landing_path") || "—"}`,
  ];
  if (session?.id) lines.push(`Ad session: ${session.id}`);
  return lines;
}

export function appendLeadCampaignContext(
  rendered: { subject: string; text: string; html: string },
  input: {
    attribution?: LeadAttribution;
    pageUrl?: string | null;
    session?: LeadAdSession | null;
  },
): { subject: string; text: string; html: string } {
  const isTest = leadIsTest(input);
  const extra = leadCampaignLines(input.attribution, input.session);
  const alreadyHasCampaign = /(?:^|\n)(?:Ad campaign|Campaign:|First UTM:|Last UTM:)/.test(rendered.text);
  const sessionExtras = alreadyHasCampaign
    ? extra.filter((line) => /^(Keyword:|Match type:|Campaign ID:|A\/B variant:|Ad session:)/.test(line) && !rendered.text.includes(line))
    : extra;
  const text = sessionExtras.length ? `${rendered.text}\n\n${sessionExtras.join("\n")}` : rendered.text;
  const subject = tagTestSubject(rendered.subject, isTest);
  let html = rendered.html;
  if (subject !== rendered.subject) {
    html = html.replaceAll(escapeHtml(rendered.subject), escapeHtml(subject)).replaceAll(rendered.subject, subject);
  }
  if (text !== rendered.text) {
    const extraHtml = sessionExtras
      .map((line) => `<div style="font-size:13px;line-height:1.45">${escapeHtml(line)}</div>`)
      .join("");
    const extraText = sessionExtras.join("\n");
    if (html.includes("</table>")) {
      html = html.replace("</table>", `</table><div style="margin-top:16px">${extraHtml}</div>`);
    } else if (html.includes("</pre>")) {
      html = html.replace("</pre>", `\n\n${escapeHtml(extraText)}</pre>`);
    } else {
      html = `${html}<div style="margin-top:16px">${extraHtml}</div>`;
    }
  }
  return { subject, text, html };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
