import { LegalPage } from "@/components/layout/legal-page";
import { CONTACT, telHref, whatsappHref } from "@/lib/leasing/contact";
import { LEGAL_ENTITY } from "@/lib/leasing/legal";
import { useI18n } from "@/lib/i18n/context";

export function ContactCopy() {
  const { t } = useI18n();
  const wa = whatsappHref();
  return (
    <LegalPage kicker="Palmetto" title={t("contact")}>
      <p>
        {LEGAL_ENTITY}
        <br />
        {t("footerAddress")}
      </p>
      <p>
        {t("contactPhone")}{" "}
        <a href={telHref()} className="text-fg underline-offset-2 hover:underline">
          {CONTACT.phoneDisplay}
        </a>
      </p>
      {wa ? (
        <p>
          WhatsApp:{" "}
          <a href={wa} target="_blank" rel="noopener noreferrer" className="text-fg underline-offset-2 hover:underline">
            Message us
          </a>
        </p>
      ) : null}
      <p>{t("quoteDisclosure")}</p>
    </LegalPage>
  );
}
