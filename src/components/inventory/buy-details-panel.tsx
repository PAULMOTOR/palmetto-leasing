import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { VehicleCard as VehicleCardType } from "@/lib/leasing/types";
import { vehicleDisplayTitle } from "@/lib/leasing/vehicle-label";
import { getVehicleGallery } from "@/lib/leasing/queries";
import { submitBuyInquiry } from "@/lib/leasing/buy-inquiry-submit";
import { upgradeImageUrl, isLikelyJunk } from "@/lib/leasing/gallery";
import { UsdCadNote, usdCadPriceSuffix } from "@/components/inventory/usd-cad-note";
import { useI18n } from "@/lib/i18n/context";
import { attributionForLead } from "@/lib/analytics/attribution";
import { trackBuyInquirySubmit, trackGallerySwipe } from "@/lib/analytics/events";
import { enhancedConversionsAllowed } from "@/lib/analytics/conversions";
import { useConsent } from "@/lib/consent/context";
import { specRowsOrListingFallback, visibleSpecRows } from "@/lib/leasing/vehicle-specs";
import { cn } from "@/lib/utils";
import { GalleryPicture } from "@/components/inventory/delivery-picture";

function isEphemeral(url: string): boolean {
  return url.startsWith("blob:") || url.startsWith("data:");
}

export function BuyDetailsPanel({
  vehicle,
  onClose,
  onSeeLeaseOptions,
  presentation = "inline",
}: {
  vehicle: VehicleCardType;
  onClose: () => void;
  onSeeLeaseOptions: () => void;
  presentation?: "inline" | "sheet";
}) {
  const { t, locale, formatCad, formatNumber } = useI18n();
  const { consent: cookieConsent, region } = useConsent();
  const title = vehicleDisplayTitle(vehicle);
  const sheet = presentation === "sheet";
  const galleryAllowed = vehicle.gallery_allowed !== false;
  const [gallery, setGallery] = useState<string[]>(() =>
    (vehicle.photos || []).map((p) => upgradeImageUrl(p)).filter(Boolean),
  );
  const [galleryLoading, setGalleryLoading] = useState(galleryAllowed);
  const gallerySwipeStart = useRef<number | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [intent, setIntent] = useState<"buy_outright" | "interested_in_leasing">("buy_outright");
  const [submitting, setSubmitting] = useState(false);
  const [doneId, setDoneId] = useState("");

  useEffect(() => {
    let cancelled = false;
    if (!galleryAllowed) {
      setGallery([]);
      setGalleryLoading(false);
      return;
    }
    setGalleryLoading(true);
    getVehicleGallery({
      data: {
        vehicleId: vehicle.id,
        listingUrl: vehicle.dealer_listing_url,
        make: vehicle.make,
        model: vehicle.model,
        existingPhotos: (vehicle.photos || []).filter(
          (p) => !isEphemeral(p) && !p.startsWith("data:") && !p.includes("/vehicles/"),
        ),
        thumbnail: undefined,
      },
    })
      .then((res) => {
        if (cancelled) return;
        if (res.photos?.length) {
          setGallery(
            res.photos
              .map((p) => upgradeImageUrl(p))
              .filter(
                (p) =>
                  !isEphemeral(p) &&
                  !p.startsWith("data:") &&
                  !p.includes("/vehicles/") &&
                  !isLikelyJunk(p),
              ),
          );
        }
      })
      .catch(() => {
        /* keep local gallery */
      })
      .finally(() => {
        if (!cancelled) setGalleryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [vehicle.id, vehicle.dealer_listing_url, vehicle.make, vehicle.model, vehicle.photos, galleryAllowed]);

  const specs = vehicle.specs || {};
  const specRows = specRowsOrListingFallback(
    visibleSpecRows([
      [t("year"), vehicle.year],
      [t("body"), vehicle.body_style],
      [t("exterior"), vehicle.exterior_color],
      [t("interior"), vehicle.interior_color],
      [t("engine"), specs.engine],
      [t("power"), specs.horsepower],
      [t("drivetrain"), specs.drivetrain],
      [t("trans"), specs.transmission],
      [t("fuel"), specs.fuel],
      [t("seats"), specs.seats],
    ]),
    [
      ["km", vehicle.mileage || vehicle.mileage === 0 ? `${formatNumber(vehicle.mileage)} km` : ""],
      [t("year"), vehicle.year],
      [t("city"), vehicle.dealer_city],
    ],
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const result = await submitBuyInquiry({
        data: {
          vehicleId: vehicle.id,
          vehicleSlug: vehicle.slug,
          vehicleLabel: title,
          dealerName: vehicle.dealer_name,
          dealerCity: vehicle.dealer_city,
          priceCents: vehicle.price_cents,
          name,
          email,
          phone,
          message,
          intent,
          language: locale,
          attribution: attributionForLead() || undefined,
        },
      });
      setDoneId(result.id);
      void trackBuyInquirySubmit({
        email,
        phone,
        name,
        slug: vehicle.slug,
        vehicleLabel: title,
        intent,
        transactionId: result.id,
        allowEnhancedConversions: enhancedConversionsAllowed({
          adsConsent: cookieConsent.ads,
          requiresConsent: region.requiresConsent,
          decided: cookieConsent.decided,
        }),
      });
      toast.success(t("buyInquirySent"), {
        description: t("referenceN", { id: result.id }),
      });
    } catch (err) {
      const text = err instanceof Error ? err.message : "";
      toast.error(text || t("couldNotSubmit"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      data-buy-details=""
      className={cn(
        "flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden",
        sheet ? "bg-surface" : "p-3 sm:p-4 lg:p-5",
      )}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 px-3 py-2 sm:px-0 sm:pb-3">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-11 min-w-11 items-center gap-0.5 rounded-full border border-fg/20 bg-surface px-2.5 text-[13px] font-medium text-fg"
        >
          <span aria-hidden className="text-base leading-none">
            ‹
          </span>
          {t("back")}
        </button>
        <p className="truncate text-[13px] font-medium text-fg">{title}</p>
      </div>

      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-3 py-3 sm:px-0">
        <p className="text-[22px] font-medium tabular-nums tracking-wide text-price sm:text-2xl">
          {formatCad(vehicle.price_cents)}
          {usdCadPriceSuffix(vehicle)}
        </p>
        <UsdCadNote vehicle={vehicle} />
        <p className="mt-1 text-[13px] text-fg-muted">
          {vehicle.year} · {formatNumber(vehicle.mileage)} km
          {vehicle.dealer_city ? ` · ${vehicle.dealer_city}` : ""}
        </p>

        {galleryAllowed ? (
          <div
            className="mt-3 flex gap-2 overflow-x-auto pb-1"
            data-buy-gallery=""
            onPointerDown={(e) => {
              gallerySwipeStart.current = e.clientX;
            }}
            onPointerUp={(e) => {
              if (gallerySwipeStart.current == null) return;
              const dx = Math.abs(e.clientX - gallerySwipeStart.current);
              gallerySwipeStart.current = null;
              if (dx > 24) trackGallerySwipe({ slug: vehicle.slug, vehicle_label: title });
            }}
          >
            {galleryLoading && !gallery.length ? (
              <div className="flex h-20 items-center text-fg-muted">
                <Loader2 className="size-4 animate-spin" />
              </div>
            ) : (
              gallery.slice(0, 12).map((src) => (
                <GalleryPicture
                  key={src}
                  vehicleId={vehicle.id}
                  originalSrc={src}
                  role="thumb"
                  className="h-20 w-28 shrink-0 rounded-[var(--radius-md)] object-cover"
                />
              ))
            )}
          </div>
        ) : null}

        <dl className="mt-3 grid grid-cols-1 gap-y-1 text-[12px] sm:grid-cols-2 sm:gap-x-4">
          {specRows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-2 border-b border-border/40 py-1">
              <dt className="text-fg-muted">{label}</dt>
              <dd className="truncate font-medium text-fg">{value}</dd>
            </div>
          ))}
        </dl>

        {doneId ? (
          <div className="mt-4 rounded-[var(--radius-lg)] border border-border bg-surface-2 px-4 py-5 text-center">
            <p className="text-sm font-medium text-fg">{t("buyInquirySent")}</p>
            <p className="mt-1 text-[13px] text-fg-muted">{t("buyInquiryThanks")}</p>
            <p className="mt-2 text-[12px] text-fg-subtle">{t("referenceN", { id: doneId })}</p>
          </div>
        ) : (
          <form className="mt-4 space-y-2.5" onSubmit={onSubmit} data-buy-inquiry-form="">
            <h2 className="text-[15px] font-medium text-fg">{t("requestInfoBuy")}</h2>
            <label className="block text-left">
              <span className="mb-0.5 block text-[10px] tracking-wide text-fg-subtle uppercase">{t("buyName")}</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="h-10 w-full rounded-full border border-border bg-surface px-3 text-sm text-fg outline-none focus:border-accent"
              />
            </label>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="block text-left">
                <span className="mb-0.5 block text-[10px] tracking-wide text-fg-subtle uppercase">{t("email")}</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="h-10 w-full rounded-full border border-border bg-surface px-3 text-sm text-fg outline-none focus:border-accent"
                />
              </label>
              <label className="block text-left">
                <span className="mb-0.5 block text-[10px] tracking-wide text-fg-subtle uppercase">{t("phone")}</span>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                  className="h-10 w-full rounded-full border border-border bg-surface px-3 text-sm text-fg outline-none focus:border-accent"
                />
              </label>
            </div>
            <fieldset>
              <legend className="mb-1 text-[10px] tracking-wide text-fg-subtle uppercase">{t("buyIntent")}</legend>
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex items-center gap-1.5 text-[13px] text-fg">
                  <input
                    type="radio"
                    name={`intent-${vehicle.id}`}
                    checked={intent === "buy_outright"}
                    onChange={() => setIntent("buy_outright")}
                  />
                  {t("buyOutright")}
                </label>
                <label className="inline-flex items-center gap-1.5 text-[13px] text-fg">
                  <input
                    type="radio"
                    name={`intent-${vehicle.id}`}
                    checked={intent === "interested_in_leasing"}
                    onChange={() => setIntent("interested_in_leasing")}
                  />
                  {t("interestedInLeasing")}
                </label>
              </div>
            </fieldset>
            <label className="block text-left">
              <span className="mb-0.5 block text-[10px] tracking-wide text-fg-subtle uppercase">{t("buyMessage")}</span>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={3}
                className="w-full rounded-[var(--radius-lg)] border border-border bg-surface px-3 py-2 text-sm text-fg outline-none focus:border-accent"
              />
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-11 w-full items-center justify-center rounded-full bg-fg px-5 text-[13px] font-medium text-primary-fg disabled:opacity-60"
            >
              {submitting ? <Loader2 className="size-4 animate-spin" /> : t("submitBuyInquiry")}
            </button>
          </form>
        )}

        <button
          type="button"
          onClick={onSeeLeaseOptions}
          className="mt-3 mb-2 text-[12px] font-medium text-fg-muted underline-offset-2 hover:underline"
        >
          {t("seeLeaseOptions")}
        </button>
      </div>
    </div>
  );
}
