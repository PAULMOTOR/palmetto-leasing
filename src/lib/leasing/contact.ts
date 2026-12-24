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

export function telHref(phoneTel: string = CONTACT.phoneTel): string {
  return `tel:${phoneTel}`;
}

export function smsHref(phoneTel: string = CONTACT.phoneTel): string {
  return `sms:${phoneTel}`;
}

export function whatsappHref(whatsapp: string = CONTACT.whatsapp): string | null {
  const digits = whatsapp.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}` : null;
}
