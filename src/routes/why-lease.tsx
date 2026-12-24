import { createFileRoute } from "@tanstack/react-router";
import { WhyLeasePage } from "@/components/shopper/why-lease-page";
import { hreflangLinks } from "@/lib/i18n/head";

export const Route = createFileRoute("/why-lease")({
  component: WhyLeasePage,
  head: () => ({
    meta: [
      { title: "Why lease | Palmetto Leasing" },
      {
        name: "description",
        content:
          "Why leasing a luxury, exotic, or collector car can be a practical choice for Canadian buyers.",
      },
    ],
    links: hreflangLinks("/why-lease", "/fr/pourquoi-le-credit-bail"),
  }),
});
