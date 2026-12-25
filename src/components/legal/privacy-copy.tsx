import { LegalPage } from "@/components/layout/legal-page";
import { LEGAL_ENTITY, LEGAL_PHONE_DISPLAY } from "@/lib/leasing/legal";
import { isPhoneLineOpen, telHref } from "@/lib/leasing/contact";
import { useI18n } from "@/lib/i18n/context";

export function PrivacyCopy() {
  const { t, locale } = useI18n();
  const address = t("footerAddress");
  const phoneOpen = isPhoneLineOpen();
  return (
    <LegalPage kicker="Palmetto" title={t("privacy")}>
      <p>{t("privacyIntro", { entity: LEGAL_ENTITY })}</p>
      <section>
        <h2 className="text-sm font-medium text-fg">{t("whoWeAre")}</h2>
        <p className="mt-2">
          {LEGAL_ENTITY}, {address}
          {phoneOpen ? (
            <>
              . {locale === "fr" ? "Téléphone :" : "Phone"}{" "}
              <a href={telHref()} className="text-fg underline-offset-2 hover:underline">
                {LEGAL_PHONE_DISPLAY}
              </a>
            </>
          ) : null}
          .
        </p>
      </section>
      <section>
        <h2 className="text-sm font-medium text-fg">{t("whatWeCollect")}</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>{t("collectQuotes")}</li>
          <li>{t("collectApply")}</li>
          <li>{t("collectCookies")}</li>
          <li>{t("collectAdsSession")}</li>
        </ul>
      </section>
      <section>
        <h2 className="text-sm font-medium text-fg">{t("whyWeCollect")}</h2>
        <p className="mt-2">{t("whyWeCollectBody")}</p>
      </section>
      <section>
        <h2 className="text-sm font-medium text-fg">{t("whoWeShare")}</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>{t("shareCrm")}</li>
          <li>{t("shareBureau")}</li>
          <li>{t("shareDealer")}</li>
          <li>{t("shareAds")}</li>
        </ul>
      </section>
      <section>
        <h2 className="text-sm font-medium text-fg">{t("howLong")}</h2>
        <p className="mt-2">{t("howLongBody")}</p>
      </section>
      <section>
        <h2 className="text-sm font-medium text-fg">{t("law25")}</h2>
        <p className="mt-2">{t("law25Body")}</p>
        <p className="mt-2">
          {phoneOpen
            ? t("privacyOfficer", { entity: LEGAL_ENTITY, address, phone: LEGAL_PHONE_DISPLAY })
            : t("privacyOfficerClosed", { entity: LEGAL_ENTITY, address })}
        </p>
      </section>
      <section>
        <h2 className="text-sm font-medium text-fg">{t("contact")}</h2>
        <p className="mt-2">
          {phoneOpen
            ? t("privacyContact", { entity: LEGAL_ENTITY, address, phone: LEGAL_PHONE_DISPLAY })
            : t("privacyContactClosed", { entity: LEGAL_ENTITY, address })}
        </p>
      </section>
    </LegalPage>
  );
}
