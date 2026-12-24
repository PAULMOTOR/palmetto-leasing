import { useEffect } from "react";
import { captureLandingAttribution } from "@/lib/analytics/attribution";
import { loadAnalyticsTags, updateAnalyticsConsent } from "@/lib/analytics/load-tags";
import { trackCallClick, trackWhatsappClick } from "@/lib/analytics/events";
import { useConsent } from "@/lib/consent/context";

export function AnalyticsBoot() {
  const { consent } = useConsent();

  useEffect(() => {
    captureLandingAttribution();
  }, []);

  useEffect(() => {
    loadAnalyticsTags(consent);
    updateAnalyticsConsent(consent);
  }, [consent]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest("a");
      if (!link) return;
      const href = link.getAttribute("href") || "";
      if (href.startsWith("tel:")) trackCallClick();
      if (/wa\.me|whatsapp\.com/i.test(href)) trackWhatsappClick();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return null;
}
