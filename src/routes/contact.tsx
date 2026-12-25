import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalPage } from "@/components/layout/legal-page";
import { HolidayClosureNote } from "@/components/shopper/holiday-closure-note";
import { CONTACT, isPhoneLineOpen, telHref, whatsappHref } from "@/lib/leasing/contact";
import { LEGAL_ADDRESS_LINE, LEGAL_ENTITY } from "@/lib/leasing/legal";
import { hreflangLinks } from "@/lib/i18n/head";

export const Route = createFileRoute("/contact")({
  component: ContactPage,
  head: () => ({
    meta: [
      { title: "Contact | Palmetto Leasing" },
      {
        name: "description",
        content: "Contact Paul Motor Leasing in Montreal.",
      },
    ],
    links: hreflangLinks("/contact", "/fr/contact"),
  }),
});

function ContactPage() {
  const wa = whatsappHref();
  const phoneOpen = isPhoneLineOpen();
  return (
    <LegalPage kicker="Palmetto" title="Contact">
      <p>
        {LEGAL_ENTITY}
        <br />
        {LEGAL_ADDRESS_LINE}
      </p>
      {phoneOpen ? (
        <p>
          Phone:{" "}
          <a href={telHref()} className="text-fg underline-offset-2 hover:underline">
            {CONTACT.phoneDisplay}
          </a>
        </p>
      ) : (
        <>
          <HolidayClosureNote />
          <p>
            <Link to="/" className="text-fg underline-offset-2 hover:underline">
              Browse inventory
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
    </LegalPage>
  );
}
