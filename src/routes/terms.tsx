import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/layout/legal-page";
import { LEGAL_ENTITY } from "@/lib/leasing/legal";
import { PUBLIC_APR_PCT } from "@/lib/leasing/public-quote";
import { hreflangLinks } from "@/lib/i18n/head";

export const Route = createFileRoute("/terms")({
  component: TermsPage,
  head: () => ({
    meta: [
      { title: "Terms | Palmetto Leasing" },
      {
        name: "description",
        content: "Quote and listing terms for Palmetto leasing estimates.",
      },
    ],
    links: hreflangLinks("/terms", "/fr/conditions"),
  }),
});

function TermsPage() {
  return (
    <LegalPage kicker="Palmetto" title="Terms">
      <p>
        These notes explain the estimates and listings on palmettoleasing.com. {LEGAL_ENTITY} provides
        the leases. Final terms are only those in the signed lease.
      </p>
      <ul className="list-disc space-y-2 pl-5">
        <li>Quotes on this site are estimates only.</li>
        <li>Approval is on approved credit (OAC).</li>
        <li>
          The rate shown is {PUBLIC_APR_PCT}% APR. Residuals shown with a quote are indicative.
        </li>
        <li>Taxes are extra and depend on the province you select.</li>
        <li>Excess kilometre charges apply as listed on the quote.</li>
        <li>Final terms are set out in the signed lease.</li>
        <li>
          Listings come from dealers. Availability is not guaranteed, and a car can sell or change
          before a lease is signed.
        </li>
      </ul>
    </LegalPage>
  );
}
