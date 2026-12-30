/**
 * Internal email for a submitted lease application / lease-quote request.
 * Shopper-facing mail is unchanged; this is staff-only.
 */
import { formatCadExactLocale, formatCadLocale } from "@/lib/i18n/format";
import type { LeadAttribution } from "@/lib/ads/lead-alert";

export type ApplyAlertRecord = {
  referenceId: string;
  source: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  vehicleLabel: string;
  dealerName: string;
  stock: string;
  vin: string;
  province: string;
  priceCents: number;
  termMonths: number;
  kmPerYear: number;
  downPaymentCents: number;
  monthlyCents: number;
  notes: string;
  crmOk: boolean;
  crmQueued: boolean;
  attribution?: LeadAttribution;
};

export function applyAlertSubject(record: ApplyAlertRecord): string {
  const kind = record.source === "lease_quote" ? "Palmetto Quote" : "Palmetto Apply";
  const name = record.customerName.trim() || record.customerEmail;
  return `[${kind}] ${record.vehicleLabel} — ${name}`;
}

export function renderApplyAlertEmail(record: ApplyAlertRecord): {
  subject: string;
  text: string;
  html: string;
} {
  const subject = applyAlertSubject(record);
  const application = record.source !== "lease_quote";
  const rows: [string, string][] = [
    ["Reference", record.referenceId],
    ["Source", record.source || "apply_now"],
    ["Name", record.customerName || "—"],
    ["Email", record.customerEmail],
    ["Phone", record.customerPhone || "—"],
    ["Vehicle", record.vehicleLabel],
    ["Stock", record.stock || "—"],
    ["VIN", record.vin || "—"],
    ["Dealer", record.dealerName || "—"],
    ["Price", formatCadLocale(record.priceCents, "en")],
    ["Term", `${record.termMonths} mo`],
    ["Km/yr", String(record.kmPerYear)],
    ["Down payment", formatCadLocale(record.downPaymentCents, "en")],
    ["Province", record.province || "—"],
    ["Monthly", formatCadExactLocale(record.monthlyCents, "en")],
    ["Notes", record.notes || "—"],
    ["CRM", record.crmOk ? (record.crmQueued ? "handed off" : "accepted locally") : "handoff failed"],
  ];
  const intro = application
    ? "A lease application was submitted and sent to the CRM."
    : "A lease quote request was submitted and sent to the CRM.";
  const text = [application ? "Palmetto lease application" : "Palmetto lease quote request", intro, "", ...rows.map(([label, value]) => `${label}: ${value}`)].join(
    "\n",
  );
  const htmlRows = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#6b6b6b;font-size:13px">${escapeHtml(label)}</td><td style="padding:6px 0;font-weight:600;font-size:13px">${escapeHtml(value)}</td></tr>`,
    )
    .join("");
  const html = `<!doctype html><html><body style="font-family:Inter,Arial,sans-serif;color:#1a1a1a;background:#ececec;padding:24px">
  <div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e2e2e2;border-radius:16px;padding:24px">
    <p style="letter-spacing:.16em;text-transform:uppercase;font-size:11px;color:#9a9a9a;margin:0">Palmetto</p>
    <h1 style="font-size:20px;margin:8px 0 16px">${escapeHtml(subject)}</h1>
    <p style="margin:0 0 12px;font-size:14px;color:#444">${escapeHtml(intro)}</p>
    <table style="width:100%;border-collapse:collapse">${htmlRows}</table>
  </div>
</body></html>`;
  return { subject, text, html };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
