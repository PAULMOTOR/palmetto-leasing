import { LegalPage } from "@/components/layout/legal-page";
import { LEGAL_ENTITY, LEGAL_PHONE_DISPLAY } from "@/lib/leasing/legal";
import { isPhoneLineOpen } from "@/lib/leasing/contact";
import { PUBLIC_APR_PCT } from "@/lib/leasing/public-quote";
import { useI18n } from "@/lib/i18n/context";

export function TermsCopy() {
  const { t, locale } = useI18n();
  const apr = locale === "fr" ? "7,99" : String(PUBLIC_APR_PCT);
  return (
    <LegalPage kicker="Palmetto" title={t("terms")}>
      <p>{t("termsIntro", { entity: LEGAL_ENTITY })}</p>
      <ul className="list-disc space-y-2 pl-5">
        <li>{t("termsEstimates")}</li>
        <li>{t("termsOac")}</li>
        <li>{t("termsRate", { apr })}</li>
        <li>{t("termsTax")}</li>
        <li>{t("termsKm")}</li>
        <li>{t("termsSigned")}</li>
        <li>{t("termsListings")}</li>
        <li>{t("termsFee")}</li>
      </ul>
      <p>
        {LEGAL_ENTITY}, {t("footerAddress")}
        {isPhoneLineOpen() ? `, ${LEGAL_PHONE_DISPLAY}` : ""}
      </p>
      <p>{t("quoteDisclosure")}</p>
    </LegalPage>
  );
}
