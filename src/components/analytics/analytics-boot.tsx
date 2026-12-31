import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { captureLandingAttribution } from "@/lib/analytics/attribution";
import { loadAnalyticsTags, updateAnalyticsConsent } from "@/lib/analytics/load-tags";
import { trackCallClick, trackContentView, trackWhatsappClick } from "@/lib/analytics/events";
import { enqueueAdEvent, rememberAbandonField, startAdTrackingLifecycle } from "@/lib/analytics/beacon";
import { sanitizeFieldName } from "@/lib/ads/session";
import { rememberLandingVariant } from "@/lib/analytics/variant";
import { slugFromVehiclePath } from "@/lib/leasing/vehicle-path";
import { isPhoneLineOpen } from "@/lib/leasing/contact";
import { useConsent } from "@/lib/consent/context";

export function AnalyticsBoot() {
  const { consent } = useConsent();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    captureLandingAttribution();
    rememberLandingVariant(window.location.pathname);
    return startAdTrackingLifecycle();
  }, []);

  useEffect(() => {
    const vehicle = slugFromVehiclePath(pathname) || "";
    enqueueAdEvent({
      name: vehicle ? "vehicle_view" : "page_view",
      path: pathname,
      vehicle_slug: vehicle || undefined,
    });
    if (
      pathname === "/why-lease" ||
      pathname === "/fr/pourquoi-le-credit-bail" ||
      pathname === "/collector-car-leasing" ||
      pathname === "/faq" ||
      pathname === "/fr/faq"
    ) {
      trackContentView(pathname);
    }
  }, [pathname]);

  useEffect(() => {
    const onFocus = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (!target.closest("form")) return;
      const label =
        target.getAttribute("aria-label") ||
        target.closest("label")?.querySelector("span")?.textContent ||
        "";
      const name = sanitizeFieldName(label);
      if (name) rememberAbandonField(name);
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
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
      if (href.startsWith("tel:") && isPhoneLineOpen()) trackCallClick();
      if (/wa\.me|whatsapp\.com/i.test(href)) trackWhatsappClick();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return null;
}
