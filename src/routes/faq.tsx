import { createFileRoute } from "@tanstack/react-router";
import { FaqPage } from "@/components/shopper/faq-page";
import { hreflangLinks } from "@/lib/i18n/head";

export const Route = createFileRoute("/faq")({
  component: FaqPage,
  head: () => ({
    meta: [
      { title: "FAQ | Palmetto Leasing" },
      {
        name: "description",
        content: "Answers about Palmetto lease quotes, applications, tax, and kilometres.",
      },
    ],
    links: hreflangLinks("/faq", "/fr/faq"),
  }),
});
