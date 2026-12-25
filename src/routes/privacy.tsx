import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/layout/legal-page";
import { LEGAL_ADDRESS_LINE, LEGAL_ENTITY, LEGAL_PHONE_DISPLAY } from "@/lib/leasing/legal";
import { isPhoneLineOpen, telHref } from "@/lib/leasing/contact";
import { hreflangLinks } from "@/lib/i18n/head";

export const Route = createFileRoute("/privacy")({
  component: PrivacyPage,
  head: () => ({
    meta: [
      { title: "Privacy | Palmetto Leasing" },
      {
        name: "description",
        content: "How Paul Motor Leasing collects and uses information on palmettoleasing.com.",
      },
    ],
    links: hreflangLinks("/privacy", "/fr/confidentialite"),
  }),
});

function PrivacyPage() {
  const phoneOpen = isPhoneLineOpen();
  return (
    <LegalPage kicker="Palmetto" title="Privacy">
      <p>
        This page describes how {LEGAL_ENTITY} handles personal information on palmettoleasing.com.
        It is written in plain language for visitors across Canada. It is not a substitute for the
        lease you may later sign.
      </p>
      <section>
        <h2 className="text-sm font-medium text-fg">Who we are</h2>
        <p className="mt-2">
          {LEGAL_ENTITY}, {LEGAL_ADDRESS_LINE}
          {phoneOpen ? (
            <>
              . Phone{" "}
              <a href={telHref()} className="text-fg underline-offset-2 hover:underline">
                {LEGAL_PHONE_DISPLAY}
              </a>
            </>
          ) : null}
          .
        </p>
      </section>
      <section>
        <h2 className="text-sm font-medium text-fg">What we collect</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Quote inputs you choose, such as term, cash down, kilometres, and province.</li>
          <li>
            Application details you submit, such as name, email, phone, address, employment, income,
            and credit-check consent.
          </li>
          <li>
            Advertising and analytics cookies, and click IDs such as gclid, when those tools are
            turned on and, in Quebec, when you consent.
          </li>
          <li>
            For Google Ads visits, a first-party session record of pages, cars, and actions such as
            opening a quote or starting an application. In Quebec, if consent is refused, that
            record stays anonymous and does not include city or a Clarity link.
          </li>
        </ul>
      </section>
      <section>
        <h2 className="text-sm font-medium text-fg">Why we collect it</h2>
        <p className="mt-2">
          We use this information to prepare quotes, review credit when you apply, provide leasing
          service, and measure advertising when those tools are enabled.
        </p>
      </section>
      <section>
        <h2 className="text-sm font-medium text-fg">Who we share it with</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Paul Motor’s CRM, so staff can follow up on your quote or application.</li>
          <li>A credit bureau, when you apply and consent to a credit check.</li>
          <li>The listing dealer for the car you inquire about, when needed to complete the lease.</li>
          <li>Google and Microsoft, if analytics or advertising tags are configured.</li>
        </ul>
      </section>
      <section>
        <h2 className="text-sm font-medium text-fg">How long we keep it</h2>
        <p className="mt-2">
          We keep quote and application records for as long as needed to handle your request, meet
          legal duties, and resolve disputes. Browser storage for attribution lasts up to 90 days.
        </p>
      </section>
      <section>
        <h2 className="text-sm font-medium text-fg">Quebec Law 25</h2>
        <p className="mt-2">
          If you are in Quebec, optional analytics and advertising cookies stay off until you
          accept. You can change that later with Cookie settings in the footer.
        </p>
        <p className="mt-2">
          Privacy officer: {LEGAL_ENTITY}, {LEGAL_ADDRESS_LINE}
          {phoneOpen ? `, ${LEGAL_PHONE_DISPLAY}` : ""}. You may ask to access or correct personal
          information we hold about you by {phoneOpen ? "calling that number or " : ""}writing to
          that address.
        </p>
      </section>
      <section>
        <h2 className="text-sm font-medium text-fg">Contact</h2>
        <p className="mt-2">
          Questions about privacy: {LEGAL_ENTITY}, {LEGAL_ADDRESS_LINE}
          {phoneOpen ? `, ${LEGAL_PHONE_DISPLAY}` : ""}.
        </p>
      </section>
    </LegalPage>
  );
}
