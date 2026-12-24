import { Link } from "@tanstack/react-router";
import { LEGAL_LESSOR_LINE } from "@/lib/brand";
import { CONTACT, telHref, whatsappHref } from "@/lib/leasing/contact";
import { FOOTER_IDENTITY_LINE } from "@/lib/leasing/legal";
import { useConsent } from "@/lib/consent/context";

export function Footer() {
  const wa = whatsappHref();
  const { region, openBanner } = useConsent();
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
        <p className="text-[12px] text-fg-muted">{FOOTER_IDENTITY_LINE}</p>
        <p className="text-[12px] text-fg-muted">
          <a href={telHref()} className="transition-colors hover:text-fg">
            {CONTACT.phoneDisplay}
          </a>
          {wa ? (
            <>
              <span className="mx-2 text-fg-subtle">·</span>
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
        <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-fg-subtle">
          <Link to="/how-it-works" className="transition-colors hover:text-fg">
            How it works
          </Link>
          <span aria-hidden>·</span>
          <Link to="/privacy" className="transition-colors hover:text-fg">
            Privacy
          </Link>
          <span aria-hidden>·</span>
          <Link to="/terms" className="transition-colors hover:text-fg">
            Terms
          </Link>
          <span aria-hidden>·</span>
          <Link to="/contact" className="transition-colors hover:text-fg">
            Contact
          </Link>
          {region.requiresConsent ? (
            <>
              <span aria-hidden>·</span>
              <button
                type="button"
                onClick={openBanner}
                className="transition-colors hover:text-fg"
              >
                Cookie settings
              </button>
            </>
          ) : null}
          <span aria-hidden>·</span>
          <Link to="/login" className="transition-colors hover:text-fg">
            Dealer Login
          </Link>
        </p>
        <p className="text-[11px] text-fg-subtle">
          Quotes are estimates · Final terms subject to credit approval · plus applicable tax
        </p>
        <p className="text-[11px] text-fg-subtle">{LEGAL_LESSOR_LINE}</p>
      </div>
    </footer>
  );
}
