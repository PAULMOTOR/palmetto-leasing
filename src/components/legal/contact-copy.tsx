import { Link } from "@tanstack/react-router";
import { LegalPage } from "@/components/layout/legal-page";
import { HolidayClosureNote } from "@/components/shopper/holiday-closure-note";
import { CONTACT, isPhoneLineOpen, telHref, whatsappHref } from "@/lib/leasing/contact";
import { LEGAL_ENTITY } from "@/lib/leasing/legal";
import { useI18n } from "@/lib/i18n/context";

export function ContactCopy() {
  const { t, homePath } = useI18n();
  const wa = whatsappHref();
  const phoneOpen = isPhoneLineOpen();
  return (
    <LegalPage kicker="Palmetto" title={t("contact")}>
      <p>
        {LEGAL_ENTITY}
        <br />
        {t("footerAddress")}
      </p>
      {phoneOpen ? (
        <p>
          {t("contactPhone")}{" "}
          <a href={telHref()} className="text-fg underline-offset-2 hover:underline">
            {CONTACT.phoneDisplay}
          </a>
        </p>
      ) : (
        <>
          <HolidayClosureNote />
          <p>
            <Link to={homePath} className="text-fg underline-offset-2 hover:underline">
              {t("browseInventory")}
            </Link>
          </p>
        </>
      )}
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
