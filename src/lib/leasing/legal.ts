import { LEGAL_LESSOR_LINE } from "@/lib/brand";
import { CONTACT } from "@/lib/leasing/contact";

export const LEGAL_ENTITY = "Paul Motor Leasing";
export const LEGAL_ADDRESS_LINE = "4009 Rue Verdun, Montreal, QC H4G 1L1";
export const LEGAL_PHONE_DISPLAY = CONTACT.phoneDisplay;
export const FOOTER_IDENTITY_LINE = `${LEGAL_ENTITY} · ${LEGAL_ADDRESS_LINE} · ${LEGAL_PHONE_DISPLAY}`;

/** Public shopper quotes use 7.99% APR. Residuals follow the term schedule. */
export const QUOTE_DISCLOSURE =
  "Estimates only, on approved credit. Rate shown 7.99% APR; taxes extra; excess km charges as listed. No fee to apply.";

export const LEGAL_LESSOR = LEGAL_LESSOR_LINE;
