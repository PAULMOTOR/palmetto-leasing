import { formatEt } from "./alerts-config";
import { furthestStep } from "./session";

export type AdEventRow = {
  created_at: string;
  name: string;
  path: string;
  vehicle_slug: string;
  vehicle_label: string;
  params_json: string;
};

export type AdSessionRow = {
  id: string;
  created_at: string;
  last_activity_at: string;
  anonymous: boolean;
  gclid: string;
  gbraid: string;
  wbraid: string;
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  utm_term: string;
  utm_content: string;
  keyword: string;
  matchtype: string;
  campaignid: string;
  adgroupid: string;
  variant: string;
  language: string;
  device: string;
  city: string;
  province: string;
  landing_url: string;
  last_field: string;
  furthest_step: string;
  last_event: string;
  last_vehicle: string;
  applicant_name: string;
  applicant_email: string;
  is_test?: boolean;
};

function parseParams(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || "{}") as Record<string, unknown>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function secondsBetween(a: string, b: string): number {
  const ms = Date.parse(b) - Date.parse(a);
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / 1000)) : 0;
}

export function clarityDeepLink(sessionId: string, clarityId = process.env.VITE_CLARITY_ID || process.env.CLARITY_ID || ""): string {
  const id = String(clarityId || "").trim();
  if (!id || !sessionId) return "";
  return `https://clarity.microsoft.com/projects/view/${encodeURIComponent(id)}/impressions?CustomTag=${encodeURIComponent(`palmetto_ad_session:${sessionId}`)}`;
}

export function emailSubject(session: AdSessionRow): string {
  const variant = session.variant ? session.variant[0]!.toUpperCase() + session.variant.slice(1) : "Ads";
  const lang = (session.language || "en").toUpperCase();
  const car = session.last_vehicle || "no car";
  const step = session.furthest_step === "apply_start" || session.furthest_step === "apply_submit"
    ? "reached Apply step"
    : session.furthest_step === "quote_request_submit"
      ? "submitted quote request"
      : session.furthest_step
        ? `reached ${session.furthest_step.replaceAll("_", " ")}`
        : "visited";
  const prefix = session.is_test ? "[Palmetto Ads] [TEST]" : "[Palmetto Ads]";
  return `${prefix} ${variant} · ${lang} · ${car} · ${step}`;
}

function timelineLines(events: AdEventRow[]): string[] {
  return events.map((event, i) => {
    const next = events[i + 1];
    const dwell = next ? secondsBetween(event.created_at, next.created_at) : 0;
    const car = event.vehicle_label || event.vehicle_slug;
    const params = parseParams(event.params_json);
    const extra = [
      car,
      params.param ? `param ${params.param}` : "",
      params.mode ? `view ${params.mode}` : "",
      params.page ? `page ${params.page}` : "",
      params.province ? `province ${params.province}` : "",
      params.term ? `term ${params.term}` : "",
      params.down ? `down ${params.down}%` : "",
      params.down_dollars ? `down $${params.down_dollars}` : "",
      params.km ? `km ${params.km}` : "",
      params.monthly ? `monthly ${params.monthly}` : "",
      params.price ? `price ${params.price}` : "",
      params.duration_ms ? `duration ${Math.round(Number(params.duration_ms) / 1000)}s` : "",
      params.tax_included === true || params.tax_included === "true" ? "tax included" : "",
      params.tax_included === false || params.tax_included === "false" ? "tax extra" : "",
      params.field ? `field ${params.field}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    return `${formatEt(event.created_at)}  ${event.name}${event.path ? `  ${event.path}` : ""}${extra ? `  (${extra})` : ""}${dwell ? `  · ${dwell}s` : ""}`;
  });
}

function latestQuoteSnapshot(events: AdEventRow[]): Record<string, unknown> {
  const snap: Record<string, unknown> = {};
  for (const event of events) {
    if (
      event.name !== "quote_open" &&
      event.name !== "quote_adjust" &&
      event.name !== "province_selected" &&
      event.name !== "quote_close" &&
      event.name !== "save_quote_submit" &&
      event.name !== "save_quote"
    ) {
      continue;
    }
    const p = parseParams(event.params_json);
    for (const key of ["price", "monthly", "province", "tax_included", "term", "down", "down_dollars", "km"]) {
      if (p[key] !== undefined && p[key] !== "") snap[key] = p[key];
    }
    if (event.vehicle_label || event.vehicle_slug) snap.vehicle = event.vehicle_label || event.vehicle_slug;
  }
  return snap;
}

function quoteSummaryLines(events: AdEventRow[]): string[] {
  const snap = latestQuoteSnapshot(events);
  if (!Object.keys(snap).length) return ["—"];
  const tax =
    snap.tax_included === true || snap.tax_included === "true"
      ? "tax included"
      : snap.tax_included === false || snap.tax_included === "false"
        ? "tax extra"
        : "";
  return [
    [
      snap.vehicle,
      snap.price != null && snap.price !== "" ? `price ${snap.price}` : "",
      snap.monthly != null && snap.monthly !== "" ? `monthly ${snap.monthly}` : "",
      snap.province ? `province ${snap.province}` : "",
      tax,
      snap.term ? `term ${snap.term}` : "",
      snap.down ? `down ${snap.down}%` : "",
      snap.down_dollars ? `down $${snap.down_dollars}` : "",
      snap.km ? `km ${snap.km}` : "",
    ]
      .filter(Boolean)
      .join(" · ") || "—",
  ];
}

function quoteLines(events: AdEventRow[]): string[] {
  return events
    .filter((e) => e.name === "quote_open" || e.name === "quote_adjust" || e.name === "province_selected")
    .map((e) => {
      const p = parseParams(e.params_json);
      return [
        e.vehicle_label || e.vehicle_slug,
        p.term && `term ${p.term}`,
        p.down && `down ${p.down}`,
        p.km && `km ${p.km}`,
        p.province && `province ${p.province}`,
        p.monthly && `monthly ${p.monthly}`,
        p.price && `price ${p.price}`,
      ]
        .filter(Boolean)
        .join(" · ");
    });
}

export function dropOffLine(session: AdSessionRow, events: AdEventRow[]): string {
  const names = events.map((e) => e.name);
  const bits: string[] = [];
  if (names.includes("quote_open")) bits.push("opened quote");
  const termChanges = events.filter((e) => e.name === "quote_adjust" && parseParams(e.params_json).param === "term").length;
  if (termChanges) bits.push(`changed term ${termChanges === 1 ? "once" : `${termChanges} times`}`);
  if (names.includes("save_quote_open")) bits.push("opened quote email");
  if (names.includes("save_quote_submit") || names.includes("save_quote")) bits.push("saved quote");
  if (names.includes("apply_start")) bits.push("started application");
  if (names.includes("apply_submit")) bits.push("submitted application");
  if (names.includes("quote_request_submit")) bits.push("submitted quote request");
  if (session.last_field && !names.includes("apply_submit")) {
    bits.push(`abandoned at ${session.last_field}`);
  } else if (session.last_event) {
    bits.push(`last event ${session.last_event}`);
  }
  return bits.join(", ") || "no recorded action";
}

export function renderSessionEmail(session: AdSessionRow, events: AdEventRow[], kind: "instant" | "summary" | "digest"): {
  subject: string;
  text: string;
  html: string;
} {
  const subject = emailSubject(session);
  const clarity = session.anonymous ? "" : clarityDeepLink(session.id);
  const lines = [
    `${kind === "instant" ? "Instant alert" : kind === "digest" ? "Daily digest item" : "Session summary"} · ${formatEt(session.last_activity_at)} ET`,
    `Campaign: ${session.utm_campaign || "—"}`,
    `Ad group / content: ${session.utm_content || "—"}`,
    `Keyword: ${session.keyword || session.utm_term || "—"}`,
    `Search term: ${session.utm_term || "—"}`,
    `Match type: ${session.matchtype || "—"}`,
    `Campaign ID: ${session.campaignid || "—"} · Ad group ID: ${session.adgroupid || "—"}`,
    `Click IDs: gclid ${session.gclid || "—"} · gbraid ${session.gbraid || "—"} · wbraid ${session.wbraid || "—"}`,
    `A/B variant: ${session.variant || "—"}`,
    `Language: ${session.language || "—"} · Device: ${session.device || "—"}`,
    session.anonymous
      ? "Location: withheld (Quebec consent refused or not yet given)"
      : `Approx. location: ${[session.city, session.province].filter(Boolean).join(", ") || "—"}`,
    `Landing URL: ${session.landing_url || "—"}`,
    session.applicant_name || session.applicant_email
      ? `Applicant: ${session.applicant_name || "—"} · ${session.applicant_email || "—"}`
      : "Applicant: none submitted",
    `Furthest step: ${session.furthest_step || furthestStep(events.map((e) => e.name)) || "—"}`,
    `Drop-off: ${dropOffLine(session, events)}`,
    clarity ? `Clarity: ${clarity}` : "Clarity: not available",
    "",
    "Latest quote",
    ...quoteSummaryLines(events),
    "",
    "Timeline",
    ...timelineLines(events),
    "",
    "Quote settings tried",
    ...(quoteLines(events).length ? quoteLines(events) : ["—"]),
  ];
  const text = lines.join("\n");
  const html = `<!doctype html><html><body style="font-family:Inter,Arial,sans-serif;color:#1a1a1a;background:#ececec;padding:24px">
  <div style="max-width:680px;margin:0 auto;background:#fff;border:1px solid #e2e2e2;border-radius:16px;padding:24px">
    <p style="letter-spacing:.16em;text-transform:uppercase;font-size:11px;color:#9a9a9a;margin:0">Palmetto Ads</p>
    <h1 style="font-size:20px;margin:8px 0 16px">${escapeHtml(subject)}</h1>
    <pre style="white-space:pre-wrap;font-family:Inter,Arial,sans-serif;font-size:13px;line-height:1.5;margin:0">${escapeHtml(text)}</pre>
  </div>
</body></html>`;
  return { subject, text, html };
}

export function renderDigestEmail(items: Array<{ session: AdSessionRow; events: AdEventRow[] }>): {
  subject: string;
  text: string;
  html: string;
} {
  const subject = `[Palmetto Ads] Daily digest · ${items.length} session${items.length === 1 ? "" : "s"}`;
  const parts = items.map((item) => renderSessionEmail(item.session, item.events, "digest").text);
  const text = parts.join("\n\n----\n\n");
  const html = `<!doctype html><html><body style="font-family:Inter,Arial,sans-serif;padding:24px;background:#ececec">
    <div style="max-width:680px;margin:0 auto;background:#fff;border-radius:16px;padding:24px">
      <h1 style="font-size:20px">${escapeHtml(subject)}</h1>
      ${items
        .map((item) => `<h2 style="font-size:16px">${escapeHtml(emailSubject(item.session))}</h2><pre style="white-space:pre-wrap;font-size:13px">${escapeHtml(renderSessionEmail(item.session, item.events, "digest").text)}</pre>`)
        .join("")}
    </div>
  </body></html>`;
  return { subject, text, html };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
