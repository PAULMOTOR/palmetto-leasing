import { Link, useRouterState } from "@tanstack/react-router";
import { LEGAL_LESSOR_LINE } from "@/lib/brand";
import { CONTACT, isPhoneLineOpen, telHref, whatsappHref } from "@/lib/leasing/contact";
import { FOOTER_IDENTITY_LINE, LEGAL_ADDRESS_LINE, LEGAL_ENTITY, LEGAL_PHONE_DISPLAY } from "@/lib/leasing/legal";
import { isBuyView, parseInventorySearch } from "@/lib/leasing/inventory-search";
import { useConsent } from "@/lib/consent/context";
import { useI18n } from "@/lib/i18n/context";

export function Footer() {
  const wa = whatsappHref();
  const { region, openBanner } = useConsent();
  const { t, locale, pagePath, switchPath } = useI18n();
  const search = useRouterState({
    select: (s) => parseInventorySearch((s.location.search || {}) as Record<string, unknown>),
  });
  const buyMode = isBuyView(search);
  const otherLocale = locale === "fr" ? "en" : "fr";
  const phoneOpen = isPhoneLineOpen();
  const identity =
    locale === "fr"
      ? `${LEGAL_ENTITY} · ${t("footerAddress")}${phoneOpen ? ` · ${LEGAL_PHONE_DISPLAY}` : ""}`
      : phoneOpen
        ? FOOTER_IDENTITY_LINE
        : `${LEGAL_ENTITY} · ${LEGAL_ADDRESS_LINE}`;
  return (
    <footer className="mt-auto border-t border-border/60 py-8">
      <div className="mx-auto flex max-w-[1200px] flex-col items-center gap-3 px-4 text-center sm:px-6">
        <img
          src="/palmetto-logo.png"
          alt=""
          className="h-8 w-auto object-contain opacity-80"
          width={40}
          height={60}
        />
        <p className="text-[10px] tracking-[0.2em] text-fg-subtle uppercase">
          Palmetto
        </p>
        <p className="text-[12px] text-fg-muted">{identity}</p>
        {phoneOpen || wa ? (
          <p className="text-[12px] text-fg-muted">
            {phoneOpen ? (
              <a href={telHref()} className="transition-colors hover:text-fg">
                {CONTACT.phoneDisplay}
              </a>
            ) : null}
            {wa ? (
              <>
                {phoneOpen ? <span className="mx-2 text-fg-subtle">·</span> : null}
                <a
                  href={wa}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="transition-colors hover:text-fg"
                >
                  WhatsApp
                </a>
              </>
            ) : null}
          </p>
        ) : null}
        <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-fg-subtle">
          {buyMode ? null : (
            <>
              <Link to={pagePath("howItWorks")} className="transition-colors hover:text-fg">
                {t("howItWorks")}
              </Link>
              <span aria-hidden>·</span>
            </>
          )}
          {locale === "en" && !buyMode ? (
            <>
              <Link to="/collector-car-leasing" className="transition-colors hover:text-fg">
                Collector leasing
              </Link>
              <span aria-hidden>·</span>
            </>
          ) : null}
          {locale === "fr" ? (
            <>
              <Link to={pagePath("faq")} className="transition-colors hover:text-fg">
                {t("faq")}
              </Link>
              <span aria-hidden>·</span>
            </>
          ) : null}
          <Link to={pagePath("privacy")} className="transition-colors hover:text-fg">
            {t("privacy")}
          </Link>
          <span aria-hidden>·</span>
          <Link to={pagePath("terms")} className="transition-colors hover:text-fg">
            {t("terms")}
          </Link>
          <span aria-hidden>·</span>
          <Link to={pagePath("contact")} className="transition-colors hover:text-fg">
            {t("contact")}
          </Link>
          {region.requiresConsent ? (
            <>
              <span aria-hidden>·</span>
              <button
                type="button"
                onClick={openBanner}
                className="transition-colors hover:text-fg"
              >
                {t("cookieSettings")}
              </button>
            </>
          ) : null}
        </p>
        <p className="text-[11px] text-fg-subtle">
          <a
            href={switchPath(otherLocale)}
            hrefLang={otherLocale === "fr" ? "fr-CA" : "en"}
            lang={otherLocale === "fr" ? "fr-CA" : "en"}
            className="transition-colors hover:text-fg"
            onClick={(event) => {
              const next = switchPath(otherLocale);
              const hash = window.location.hash;
              if (!hash || next.includes("#")) return;
              event.preventDefault();
              window.location.assign(`${next}${hash}`);
            }}
          >
            {t("languageFooter")}
          </a>
        </p>
        {buyMode ? null : <p className="text-[11px] text-fg-subtle">{t("footerEstimates")}</p>}
        <p className="text-[11px] text-fg-subtle">{locale === "fr" ? t("lessorLine") : LEGAL_LESSOR_LINE}</p>
      </div>
    </footer>
  );
}
