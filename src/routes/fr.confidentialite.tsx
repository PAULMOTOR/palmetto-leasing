import { createFileRoute } from "@tanstack/react-router";
import { PrivacyCopy } from "@/components/legal/privacy-copy";
import { t } from "@/lib/i18n/copy";
import { hreflangLinks } from "@/lib/i18n/head";

export const Route = createFileRoute("/fr/confidentialite")({
  component: PrivacyCopy,
  head: () => ({
    meta: [
      { title: t("fr", "privacyTitle") },
      { name: "description", content: t("fr", "privacyDescription") },
    ],
    links: hreflangLinks("/privacy", "/fr/confidentialite"),
  }),
});
