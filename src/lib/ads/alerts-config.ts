export type AdLeadAlertMode = "off" | "instant" | "digest";

export function parseAlertRecipients(raw = process.env.AD_LEAD_ALERT_TO): string[] {
  return String(raw || "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.includes("@"));
}

export function parseAlertMode(raw = process.env.AD_LEAD_ALERTS): AdLeadAlertMode {
  const value = String(raw || "instant")
    .trim()
    .toLowerCase();
  if (value === "off" || value === "digest" || value === "instant") return value;
  return "instant";
}

export function alertsEnabled(recipients = parseAlertRecipients(), mode = parseAlertMode()): boolean {
  return mode !== "off" && recipients.length > 0;
}

export const DAILY_EMAIL_CAP = 50;
export const SESSION_IDLE_MS = 30 * 60 * 1000;

export function etParts(date = new Date()): { hour: number; day: string } {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    hour: Number(parts.hour),
    day: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

export function formatEt(iso: string | Date): string {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function shouldForceDigest(sentToday: number, cap = DAILY_EMAIL_CAP): boolean {
  return sentToday > cap;
}
