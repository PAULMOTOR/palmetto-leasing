import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useConsent } from "@/lib/consent/context";
import { useI18n } from "@/lib/i18n/context";

export function ConsentBanner() {
  const { region, bannerOpen, customiseOpen, acceptAll, refuseAll, saveCustom, setCustomiseOpen } =
    useConsent();
  const { t, pagePath } = useI18n();
  const [analytics, setAnalytics] = useState(false);
  const [ads, setAds] = useState(false);

  if (!region.requiresConsent || !bannerOpen) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-[180] border-t border-border bg-surface/95 p-4 shadow-[var(--shadow-card-hover)] backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cookie-consent-title"
    >
      <div className="mx-auto flex max-w-[720px] flex-col gap-3">
        <div>
          <p id="cookie-consent-title" className="text-sm font-medium text-fg">
            {t("cookieTitle")}
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-fg-muted">
            {t("cookieBody")}{" "}
            <Link to={pagePath("privacy")} className="text-fg underline-offset-2 hover:underline">
              {t("privacy")}
            </Link>{" "}
            {t("cookieBodyAfter")}
          </p>
        </div>

        {customiseOpen ? (
          <div className="space-y-2 rounded-[var(--radius-md)] border border-border bg-surface-2 p-3">
            <label className="flex items-start gap-2 text-[12px] text-fg">
              <input
                type="checkbox"
                checked={analytics}
                onChange={(e) => setAnalytics(e.target.checked)}
                className="mt-0.5"
              />
              {t("analyticsCookies")}
            </label>
            <label className="flex items-start gap-2 text-[12px] text-fg">
              <input
                type="checkbox"
                checked={ads}
                onChange={(e) => setAds(e.target.checked)}
                className="mt-0.5"
              />
              {t("adsCookies")}
            </label>
            <button
              type="button"
              onClick={() => saveCustom({ analytics, ads })}
              className="inline-flex h-10 items-center justify-center rounded-full bg-fg px-4 text-sm font-medium text-primary-fg"
            >
              {t("saveChoices")}
            </button>
          </div>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={acceptAll}
            className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-fg text-sm font-medium text-primary-fg"
          >
            {t("accept")}
          </button>
          <button
            type="button"
            onClick={refuseAll}
            className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-border bg-surface text-sm font-medium text-fg"
          >
            {t("refuse")}
          </button>
          <button
            type="button"
            onClick={() => setCustomiseOpen(!customiseOpen)}
            className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-border bg-surface text-sm font-medium text-fg"
          >
            {t("customise")}
          </button>
        </div>
      </div>
    </div>
  );
}
