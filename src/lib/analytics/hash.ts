/** Google enhanced conversions: trim, lowercase email; E.164 phone; SHA-256 hex. */

export function normalizeEmail(raw: string | null | undefined): string {
  return String(raw || "")
    .trim()
    .toLowerCase();
}

export function normalizePhone(raw: string | null | undefined): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (String(raw || "").trim().startsWith("+")) return `+${digits}`;
  return digits.length >= 10 ? `+${digits}` : "";
}

export async function sha256Hex(value: string): Promise<string> {
  if (!value) return "";
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function hashedUserData(input: {
  email?: string | null;
  phone?: string | null;
}): Promise<{ sha256_email_address?: string; sha256_phone_number?: string }> {
  const email = normalizeEmail(input.email);
  const phone = normalizePhone(input.phone);
  const out: { sha256_email_address?: string; sha256_phone_number?: string } = {};
  if (email) out.sha256_email_address = await sha256Hex(email);
  if (phone) out.sha256_phone_number = await sha256Hex(phone);
  return out;
}
