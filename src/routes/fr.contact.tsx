import { createFileRoute } from "@tanstack/react-router";
import { ContactCopy } from "@/components/legal/contact-copy";
import { t } from "@/lib/i18n/copy";
import { hreflangLinks } from "@/lib/i18n/head";

export const Route = createFileRoute("/fr/contact")({
  component: ContactCopy,
  head: () => ({
    meta: [
      { title: t("fr", "contactTitle") },
      { name: "description", content: t("fr", "contactDescription") },
    ],
    links: hreflangLinks("/contact", "/fr/contact"),
  }),
});
