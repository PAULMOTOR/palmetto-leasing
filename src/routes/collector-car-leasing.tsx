import { createFileRoute } from "@tanstack/react-router";
import { CollectorCarLeasingPage } from "@/components/shopper/collector-car-leasing-page";
import { SITE_ORIGIN } from "@/lib/leasing/contact";

const PAGE_PATH = "/collector-car-leasing";
const PAGE_URL = `${SITE_ORIGIN}${PAGE_PATH}`;

export const Route = createFileRoute("/collector-car-leasing")({
  component: CollectorCarLeasingPage,
  head: () => ({
    meta: [
      { title: "Collector car leasing | Palmetto Leasing" },
      {
        name: "description",
        content:
          "How leasing a collector car can leave capital free, with cash-versus-lease examples and the market risks that come with it.",
      },
    ],
    links: [
      { rel: "canonical", href: PAGE_URL },
      { rel: "alternate", hrefLang: "en", href: PAGE_URL },
      { rel: "alternate", hrefLang: "x-default", href: PAGE_URL },
    ],
  }),
});
