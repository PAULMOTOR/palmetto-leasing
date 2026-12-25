/**
 * Public buyer contact. Swap these values before merge if the live line changes.
 * WhatsApp is optional — leave `whatsapp` empty to hide the WhatsApp action.
 */
export const CONTACT = {
  phoneDisplay: "(514) 767-0126",
  phoneTel: "+15147670126",
  /** Digits only, country code included, e.g. "15147670126". Empty hides WhatsApp. */
  whatsapp: "",
} as const;

export const SITE_ORIGIN = "https://www.palmettoleasing.com";

/** Default reopen: Monday 4 Jan 2027, midnight America/Toronto. */
export const DEFAULT_PHONE_HIDDEN_UNTIL = "2027-01-04T00:00:00-05:00";

function readEnv(name: string): string {
  const viteName = name.startsWith("VITE_") ? name : `VITE_${name}`;
  try {
    const vite = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
    const fromVite = vite?.[viteName] ?? vite?.[name];
    if (typeof fromVite === "string" && fromVite.trim()) return fromVite.trim();
  } catch {
    /* import.meta.env is unavailable in some test runners */
  }
  if (typeof process !== "undefined") {
    const fromProcess = process.env?.[name] ?? process.env?.[viteName];
    if (typeof fromProcess === "string" && fromProcess.trim()) return fromProcess.trim();
  }
  return "";
}

export function phoneHiddenUntilIso(): string {
  return readEnv("PHONE_HIDDEN_UNTIL") || DEFAULT_PHONE_HIDDEN_UNTIL;
}

/**
 * Shopper phone line. Closed until DEFAULT_PHONE_HIDDEN_UNTIL unless
 * PHONE_HIDDEN_UNTIL overrides the instant, or PHONE_LINE=on|off forces it.
 */
export function isPhoneLineOpen(now: Date = new Date()): boolean {
  const force = readEnv("PHONE_LINE").toLowerCase();
  if (force === "on") return true;
  if (force === "off") return false;
  const until = Date.parse(phoneHiddenUntilIso());
  if (!Number.isFinite(until)) return now.getTime() >= Date.parse(DEFAULT_PHONE_HIDDEN_UNTIL);
  return now.getTime() >= until;
}

export function telHref(phoneTel: string = CONTACT.phoneTel): string {
  return `tel:${phoneTel}`;
}

export function whatsappHref(whatsapp: string = CONTACT.whatsapp): string | null {
  const digits = whatsapp.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}` : null;
}
