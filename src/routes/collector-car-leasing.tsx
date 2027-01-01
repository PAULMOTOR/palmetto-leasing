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
          "A visual case study of leasing a collector car while the remaining capital stays invested.",
      },
    ],
    links: [
      { rel: "canonical", href: PAGE_URL },
      { rel: "alternate", hrefLang: "en", href: PAGE_URL },
      { rel: "alternate", hrefLang: "x-default", href: PAGE_URL },
    ],
  }),
});
