import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import type { VehicleCard as VehicleCardType } from "@/lib/leasing/types";
import {
  LEASE_TERM_OPTIONS,
  minDownRateForPrice,
  defaultDownRateForPrice,
  MAX_DOWN_RATE,
  BASE_KM_PER_YEAR,
  KM_STEP,
  rvDeductionPerClick,
  type LeaseQuote,
  type QuoteSettings,
  DEFAULT_QUOTE_SETTINGS,
} from "@/lib/leasing/calc";
import { calculatePublicLease } from "@/lib/leasing/public-quote";
import { publicTaxOnMonthly } from "@/lib/leasing/public-tax";
import {
  isLeaseProvince,
  normalizeShopperProvince,
  readShopperProvince,
  writeShopperProvince,
} from "@/lib/leasing/shopper-province";
import { ProvincePill, ProvinceSelect } from "@/components/inventory/province-select";
import { EmailQuoteDone, EmailQuoteForm } from "@/components/inventory/email-quote-form";
import { getVehicleGallery, submitLeaseQuote } from "@/lib/leasing/queries";
import {
  buildVehicleGalleryPool,
  selectGalleryPhotos,
  upgradeImageUrl,
  isLikelyJunk,
} from "@/lib/leasing/gallery";
import { cn } from "@/lib/utils";
import { vehicleDisplayTitle } from "@/lib/leasing/vehicle-label";
import { QUOTE_DISCLOSURE } from "@/lib/leasing/legal";
import { UsdCadNote, usdCadPriceSuffix } from "@/components/inventory/usd-cad-note";
import { specRowsOrListingFallback, visibleSpecRows } from "@/lib/leasing/vehicle-specs";
import { BuyDetailsPanel } from "@/components/inventory/buy-details-panel";
import { useI18n } from "@/lib/i18n/context";
import { attributionForLead } from "@/lib/analytics/attribution";
import {
  trackApplyStart,
  trackApplySubmit,
  trackGallerySwipe,
  trackGalleryThumb,
  trackProvinceSelected,
  trackQuoteAdjust,
  trackQuoteClose,
  trackQuoteOpen,
  type QuoteAdjustSnapshot,
} from "@/lib/analytics/events";
import { enhancedConversionsAllowed } from "@/lib/analytics/conversions";
import { useConsent } from "@/lib/consent/context";

const TERM_OPTIONS = LEASE_TERM_OPTIONS;

function isEphemeral(url: string) {
  return /imgen\.x\.ai|xai-tmp-imgen|xai-imgen/i.test(url || "");
}

function buildThumbCandidates(vehicle: VehicleCardType): string[] {
  const t = vehicle.thumbnail_url || "";
  if (t && !isEphemeral(t)) return [t];
  return [];
}

/**
 * Media is a square stage. Image is locked to geometric center so the car's
 * longitudinal axis (hood badge) lines up with the page/logo centerline
 * when the card is the middle column.
 */
function TileThumb({
  vehicle,
  title,
  priority = false,
}: {
  vehicle: VehicleCardType;
  title: string;
  priority?: boolean;
}) {
  const candidates = useMemo(() => buildThumbCandidates(vehicle), [vehicle]);
  const [idx, setIdx] = useState(0);
  const src = candidates[Math.min(idx, Math.max(0, candidates.length - 1))] || "";

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-white">
      {src ? (
      <img
        key={src}
        src={src}
        alt=""
        role="presentation"
        width={800}
        height={800}
        sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "low"}
        decoding="async"
        onError={() => {
          setIdx((i) => (i + 1 < candidates.length ? i + 1 : i));
        }}
        className="h-full w-full max-h-full max-w-full bg-white object-cover object-center transition-transform duration-[var(--motion-slow)] ease-[var(--ease-smooth-out)] group-hover:scale-[1.015]"
        style={{
          backgroundColor: "#FFFFFF",
          objectPosition: "50% 50%",
        }}
        title={title}
      />
      ) : null}
    </div>
  );

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-white">
      <img
        key={src}
        src={src}
        alt=""
        role="presentation"
        width={800}
        height={800}
        sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "low"}
        decoding="async"
        onError={() => {
          setIdx((i) => (i + 1 < candidates.length ? i + 1 : i));
        }}
        className="h-full w-full max-h-full max-w-full bg-white object-cover object-center transition-transform duration-[var(--motion-slow)] ease-[var(--ease-smooth-out)] group-hover:scale-[1.015]"
        style={{
          backgroundColor: "#FFFFFF",
          objectPosition: "50% 50%",
        }}
        title={title}
      />
    </div>
  );
}

export function VehicleCard({
  vehicle,
  index = 0,
  expanded,
  onToggleLease,
  quoteSettings,
  sheetMode = false,
  compact = false,
  buyMode = false,
}: {
  vehicle: VehicleCardType;
  index?: number;
  expanded: boolean;
  onToggleLease: () => void;
  quoteSettings?: QuoteSettings;
  sheetMode?: boolean;
  compact?: boolean;
  buyMode?: boolean;
}) {
  const { t, formatCad, formatCadExact, formatNumber } = useI18n();
  const title = vehicleDisplayTitle(vehicle);
  const delay = index < 3 ? 0 : Math.min(index, 12) * 35;
  const settings = quoteSettings ?? DEFAULT_QUOTE_SETTINGS;
  const articleRef = useRef<HTMLElement>(null);
  const [showLeaseOptions, setShowLeaseOptions] = useState(false);

  const dealerLabel = (vehicle.dealer_name || t("partnerDealer")).toUpperCase();
  const monthlyFrom = vehicle.monthly_payment_cents;
  const cityLabel = vehicle.dealer_city || "";

  const inlineExpanded = expanded && !sheetMode;
  const compactTile = compact && !inlineExpanded;
  const buyDetailsOpen = Boolean(buyMode && inlineExpanded && !showLeaseOptions);

  useEffect(() => {
    if (!expanded) setShowLeaseOptions(false);
  }, [expanded]);

  useEffect(() => {
    const el = articleRef.current;
    if (!el) return;
    if (!inlineExpanded) {
      el.style.maxHeight = "";
      return;
    }
    const fit = () => {
      const bar = document.getElementById("inventory-filters");
      const mini = document.getElementById("inventory-mini-bar");
      const header = document.querySelector("header");
      const headerHeight = header?.getBoundingClientRect().height ?? 76;
      const barRect = bar?.getBoundingClientRect();
      const barVisible = Boolean(barRect && barRect.bottom > headerHeight + 8);
      const barHeight = barVisible ? (bar?.offsetHeight ?? 0) : (mini?.offsetHeight ?? 0);
      const gap = headerHeight + barHeight + 12;
      const room = window.innerHeight - gap - 12;
      const available = room >= 220 ? room : Math.max(220, window.innerHeight - 24);
      el.style.maxHeight = `${available}px`;
      const rect = el.getBoundingClientRect();
      const fullyVisible = rect.top >= gap - 8 && rect.bottom <= window.innerHeight - 8;
      if (!fullyVisible) {
        window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - gap), behavior: "smooth" });
      }
    };
    const frame = requestAnimationFrame(fit);
    return () => cancelAnimationFrame(frame);
  }, [inlineExpanded]);

  return (
    <article
      ref={articleRef}
      data-vehicle-slug={vehicle.slug}
      data-lease-expanded={inlineExpanded ? "true" : undefined}
      className={cn(
        "stagger-item group flex flex-col overflow-hidden rounded-[var(--radius-xl)] border border-border/80 bg-surface shadow-[var(--shadow-card)] transition-[transform,box-shadow,border-color] duration-[var(--motion-fast)] ease-[var(--ease-smooth-out)]",
        inlineExpanded
          ? "z-20 col-span-full flex min-h-0 w-full min-w-0 flex-col overflow-hidden border-accent/40 shadow-[var(--shadow-card-hover)]"
          : "hover:-translate-y-0.5 hover:shadow-[var(--shadow-card-hover)]",
      )}
      style={{ animationDelay: `${delay}ms` }}
    >
      <div
        className={cn(
          "grid",
          inlineExpanded
            ? "min-h-0 min-w-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)] overflow-hidden md:grid-cols-[minmax(0,36%)_minmax(0,1fr)] md:grid-rows-1 lg:grid-cols-[minmax(0,34%)_minmax(0,1fr)]"
            : "grid-cols-1",
        )}
      >
        <div className={cn("flex h-full min-h-0 min-w-0 flex-col", inlineExpanded && "overflow-hidden")}>
          {/* Square stage — click the car to open the lease quote */}
          <button
            type="button"
            onClick={onToggleLease}
            aria-expanded={expanded}
            aria-label={
              buyMode
                ? expanded
                  ? t("closeBuyDetails", { title })
                  : t("openBuyDetails", { title })
                : expanded
                  ? t("closeLeaseQuote", { title })
                  : t("openLeaseQuote", { title })
            }
            className={cn(
              "relative w-full cursor-pointer overflow-hidden bg-white text-left",
              inlineExpanded
                ? "h-[22vh] max-h-40 shrink-0 md:h-auto md:max-h-none md:min-h-0 md:flex-1"
                : "aspect-square",
            )}
          >
            <TileThumb vehicle={vehicle} title={title} priority={index < 3} />
          </button>

          <div
            className={cn(
              "flex flex-col items-center bg-surface text-center",
              compactTile ? "px-2 pt-1.5 pb-2" : "px-3.5 pt-2 pb-4 sm:px-4 sm:pt-2.5 sm:pb-4",
              inlineExpanded && "shrink-0",
            )}
          >
            {compactTile ? null : (
              <p className="mb-1.5 max-w-[94%] text-[9px] font-medium tracking-[0.22em] text-fg-subtle uppercase sm:text-[10px] sm:tracking-[0.26em]">
                {dealerLabel}
              </p>
            )}

            <h3
              className={cn(
                "max-w-full px-1 font-normal tracking-wide text-fg-muted",
                compactTile
                  ? "line-clamp-2 min-h-[2.4em] text-[12px] leading-snug break-words"
                  : "text-[13px] leading-snug break-words sm:text-sm",
              )}
            >
              {title}
            </h3>

            {buyMode ? (
              <>
                <p
                  className={cn(
                    "font-medium tabular-nums tracking-wide text-price",
                    compactTile ? "mt-0.5 text-[13px]" : "mt-1 text-[16px] sm:text-lg",
                  )}
                >
                  {formatCad(vehicle.price_cents)}
                  {usdCadPriceSuffix(vehicle)}
                </p>
                {compactTile ? null : <UsdCadNote vehicle={vehicle} className="px-2 text-center" />}
                <p
                  className={cn(
                    "tabular-nums text-fg-muted",
                    compactTile ? "mt-0.5 text-[11px]" : "mt-1 text-[12px] sm:text-[13px]",
                  )}
                >
                  {vehicle.year}
                  <span className="mx-1.5 text-fg-subtle">·</span>
                  {formatNumber(vehicle.mileage)} km
                  {cityLabel ? (
                    <>
                      <span className="mx-1.5 text-fg-subtle">·</span>
                      {cityLabel}
                    </>
                  ) : null}
                </p>
                <div className={cn("flex w-full items-center justify-center", compactTile ? "mt-1.5" : "mt-3")}>
                  <button
                    type="button"
                    onClick={onToggleLease}
                    className={cn(
                      "inline-flex items-center justify-center rounded-full border font-medium transition-[background-color,color,transform,border-color] duration-[var(--motion-quick)] active:scale-[0.96]",
                      compactTile ? "h-8 min-w-[4.5rem] px-3 text-[12px]" : "h-9 min-w-[6.5rem] px-5 text-[13px]",
                      inlineExpanded
                        ? "border-fg bg-fg text-primary-fg"
                        : "border-accent text-accent hover:bg-accent hover:text-accent-fg",
                    )}
                  >
                    {inlineExpanded ? t("closeDetails") : t("viewDetails")}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p
                  className={cn(
                    "font-medium tabular-nums tracking-wide text-price",
                    compactTile ? "mt-0.5 text-[12px]" : "mt-1 text-[13px] sm:text-sm",
                  )}
                >
                  {formatCad(vehicle.price_cents)}
                  {usdCadPriceSuffix(vehicle)}
                  {compactTile ? null : (
                    <>
                      <span className="mx-1.5 text-fg-subtle">-</span>
                      <span className="tabular-nums">{formatNumber(vehicle.mileage)} km</span>
                    </>
                  )}
                </p>
                {compactTile ? null : <UsdCadNote vehicle={vehicle} className="px-2 text-center" />}
                <p
                  className={cn(
                    "font-medium tabular-nums tracking-wide text-fg",
                    compactTile ? "mt-0.5 text-[12px]" : "mt-1 text-[13px] sm:text-sm",
                  )}
                >
                  {t("fromPrice", { price: formatCadExact(monthlyFrom) })}
                </p>
                {compactTile ? null : (
                  <p className="text-[10px] tracking-wide text-fg-subtle">{t("plusApplicableTax")}</p>
                )}

                <div className={cn("flex w-full items-center justify-center", compactTile ? "mt-1.5" : "mt-3")}>
                  <button
                    type="button"
                    onClick={onToggleLease}
                    className={cn(
                      "inline-flex items-center justify-center rounded-full border font-medium transition-[background-color,color,transform,border-color] duration-[var(--motion-quick)] active:scale-[0.96]",
                      compactTile ? "h-8 min-w-[4.5rem] px-3 text-[12px]" : "h-9 min-w-[5.5rem] px-5 text-[13px]",
                      inlineExpanded
                        ? "border-fg bg-fg text-primary-fg"
                        : "border-accent text-accent hover:bg-accent hover:text-accent-fg",
                    )}
                  >
                    {inlineExpanded ? t("closeLease") : t("leaseCta")}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {inlineExpanded && (
          <div
            data-shopper-inline-quote=""
            className="h-full min-h-0 min-w-0 overflow-hidden border-t border-border bg-surface-2/40 md:border-t-0 md:border-l"
          >
            {buyDetailsOpen ? (
              <BuyDetailsPanel
                vehicle={vehicle}
                onClose={onToggleLease}
                onSeeLeaseOptions={() => setShowLeaseOptions(true)}
              />
            ) : (
              <VehicleQuotePanel vehicle={vehicle} baseSettings={settings} onClose={onToggleLease} />
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export function VehicleQuotePanel({
  vehicle,
  baseSettings,
  onClose,
  presentation = "inline",
}: {
  vehicle: VehicleCardType;
  baseSettings: QuoteSettings;
  onClose: () => void;
  presentation?: "inline" | "sheet";
}) {
  const minDown = minDownRateForPrice(vehicle.price_cents);
  const [termMonths, setTermMonths] = useState(
    LEASE_TERM_OPTIONS.includes(baseSettings.termMonths as (typeof LEASE_TERM_OPTIONS)[number])
      ? baseSettings.termMonths
      : 37,
  );
  const [downRate, setDownRate] = useState(() =>
    Math.max(minDownRateForPrice(vehicle.price_cents), defaultDownRateForPrice(vehicle.price_cents)),
  );
  const [kmPerYear, setKmPerYear] = useState(BASE_KM_PER_YEAR);
  const quoteOpenedAt = useRef(Date.now());
  const quoteSnapshotRef = useRef<QuoteAdjustSnapshot>({});

  // Re-clamp when vehicle / price tier changes
  useEffect(() => {
    const floor = minDownRateForPrice(vehicle.price_cents);
    setDownRate((r) => Math.min(MAX_DOWN_RATE, Math.max(floor, r)));
    setKmPerYear(BASE_KM_PER_YEAR);
  }, [vehicle.price_cents, vehicle.id]);
  const [step, setStep] = useState<"quote" | "apply" | "email" | "done" | "email-done">("quote");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [province, setProvinceState] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [employer, setEmployer] = useState("");
  const [occupation, setOccupation] = useState("");
  const [annualIncome, setAnnualIncome] = useState("");
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [leadId, setLeadId] = useState<string | number | null>(null);
  const [quoteEmailed, setQuoteEmailed] = useState(false);
  const [gallery, setGallery] = useState<string[]>(() =>
    selectGalleryPhotos(
      buildVehicleGalleryPool({
        thumbnail_url: "",
        photos: (vehicle.photos || [])
          .map((p) => upgradeImageUrl(p))
          .filter(
            (p) =>
              !isEphemeral(p) &&
              !p.startsWith("data:") &&
              !p.includes("/vehicles/") &&
              !isLikelyJunk(p),
          ),
        make: vehicle.make,
        model: vehicle.model,
      }),
      { limit: 12 },
    ),
  );
  const [galleryLoading, setGalleryLoading] = useState(true);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const provinceSelectRef = useRef<HTMLSelectElement>(null);
  const sheet = presentation === "sheet";
  const title = vehicleDisplayTitle(vehicle);
  const { consent: cookieConsent, region } = useConsent();
  const { t, locale, formatCad, formatCadExact, formatNumber } = useI18n();
  const taxLine = t("plusApplicableTax");
  const disclosure = locale === "fr" ? t("quoteDisclosure") : QUOTE_DISCLOSURE;

  useEffect(() => {
    quoteOpenedAt.current = Date.now();
    trackQuoteOpen({
      vehicle_id: vehicle.id,
      slug: vehicle.slug,
      vehicle_label: title,
      term: termMonths,
      down: Math.round(downRate * 100),
      km: kmPerYear,
      province,
      price: Math.round(vehicle.price_cents / 100),
    });
    return () => {
      const snap = quoteSnapshotRef.current;
      trackQuoteClose({
        vehicle_id: vehicle.id,
        slug: vehicle.slug,
        vehicle_label: title,
        duration_ms: Date.now() - quoteOpenedAt.current,
        ...snap,
      });
    };
    // Open/close once per vehicle. Live slider values are read from the snapshot ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle.id, vehicle.slug]);

  const quote = useMemo(
    () =>
      calculatePublicLease(vehicle.price_cents, {
        ...baseSettings,
        termMonths,
        downPaymentRate: downRate,
        kmPerYear,
      }),
    [vehicle.price_cents, baseSettings, termMonths, downRate, kmPerYear],
  );
  const taxQuote = useMemo(
    () => publicTaxOnMonthly(quote.monthlyPaymentCents, vehicle.price_cents, province),
    [quote.monthlyPaymentCents, vehicle.price_cents, province],
  );

  const quoteSnapshot = (): QuoteAdjustSnapshot => ({
    term: termMonths,
    down: Math.round(downRate * 100),
    down_dollars: Math.round(quote.downPaymentCents / 100),
    km: kmPerYear,
    monthly: Math.round(quote.monthlyPaymentCents) / 100,
    price: Math.round(vehicle.price_cents / 100),
    province: province || undefined,
    tax_included: Boolean(taxQuote),
  });
  quoteSnapshotRef.current = quoteSnapshot();

  const commitQuoteAdjust = (param: "term" | "down" | "km") => {
    trackQuoteAdjust(param, quoteSnapshot());
  };

  useEffect(() => {
    const saved = readShopperProvince();
    if (saved) setProvinceState(saved);
  }, []);

  const setProvince = (code: string) => {
    const next = normalizeShopperProvince(code);
    setProvinceState(next);
    writeShopperProvince(next);
    if (next) trackProvinceSelected(next);
  };

  const galleryAllowed = vehicle.gallery_allowed !== false;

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
          (p) =>
            !isEphemeral(p) &&
            !p.startsWith("data:") &&
            !p.includes("/vehicles/"),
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
  }, [
    vehicle.id,
    vehicle.dealer_listing_url,
    vehicle.make,
    vehicle.model,
    vehicle.photos,
    vehicle.thumbnail_url,
    galleryAllowed,
  ]);

  async function onApply(e: React.FormEvent) {
    e.preventDefault();
    const first = firstName.trim();
    const last = lastName.trim();
    if (!first || !last) {
      toast.error(t("enterLegalName"));
      return;
    }
    if (!isLeaseProvince(province)) {
      toast.error(t("selectProvince"));
      return;
    }
    if (!consent) {
      toast.error(t("creditConsentRequired"));
      return;
    }
    setSubmitting(true);
    try {
      const result = await submitLeaseQuote({
        data: {
          vehicleId: vehicle.id,
          customerName: `${first} ${last}`,
          firstName: first,
          lastName: last,
          customerEmail: email,
          customerPhone: phone,
          source: "apply_now",
          termMonths,
          downPaymentRate: downRate,
          notes: `In-card apply · ${vehicle.year} ${vehicle.make} ${vehicle.model} · ${termMonths}mo · ${(downRate * 100).toFixed(0)}% down · ${formatNumber(kmPerYear)} km/yr`,
          kmPerYear,
          attribution: attributionForLead() || undefined,
          application: {
            firstName: first,
            lastName: last,
            address,
            city,
            province: normalizeShopperProvince(province),
            postalCode,
            employer,
            occupation,
            annualIncome,
            consentCredit: consent,
          },
        },
      });
      setLeadId(result.leadId);
      setStep("done");
      void trackApplySubmit({
        email,
        phone,
        name: `${first} ${last}`,
        transactionId: result.leadId,
        allowEnhancedConversions: enhancedConversionsAllowed({
          adsConsent: cookieConsent.ads,
          requiresConsent: region.requiresConsent,
          decided: cookieConsent.decided,
        }),
      });
      toast.success(t("applicationSubmitted"), {
        description: t("referenceN", { id: result.leadId }),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      toast.error(
        message === "Legal first and last name are required"
          ? t("legalNameRequired")
          : message === "Select your province"
            ? t("selectProvince")
            : message || t("couldNotSubmit"),
      );
    } finally {
      setSubmitting(false);
    }
  }

  const aprPct = (quote.baseInterestRate * 100).toFixed(2);
  const aprLabel = locale === "fr" ? `${aprPct.replace(".", ",")} %` : `${aprPct}%`;
  const specs = vehicle.specs || {};
  const specRows = specRowsOrListingFallback(
    visibleSpecRows([
      [t("body"), vehicle.body_style],
      [t("exterior"), vehicle.exterior_color],
      [t("interior"), vehicle.interior_color],
      [t("engine"), specs.engine],
      [t("power"), specs.horsepower],
      [t("drivetrain"), specs.drivetrain],
      [t("trans"), specs.transmission],
      [t("fuel"), specs.fuel],
      [t("seats"), specs.seats],
      [t("vin"), vehicle.vin ? `…${vehicle.vin.slice(-6)}` : ""],
    ]),
    [
      ["km", vehicle.mileage || vehicle.mileage === 0 ? `${formatNumber(vehicle.mileage)} km` : ""],
      [t("year"), vehicle.year],
      [t("city"), vehicle.dealer_city],
    ],
  );

  const openProvincePicker = () => {
    const visible = [...document.querySelectorAll<HTMLSelectElement>(`select[aria-label="${t("province")}"]`)].find(
      (node) => node.getClientRects().length > 0 && !node.closest("form"),
    );
    const el = visible ?? provinceSelectRef.current;
    if (!el) return;
    el.focus();
    if (typeof el.showPicker === "function") {
      try {
        el.showPicker();
        return;
      } catch {
        /* some browsers block showPicker */
      }
    }
    el.click();
  };

  const monthlyBlock = (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-end gap-3">
          <div className="min-w-0 shrink">
            <p className="mb-1.5 text-[10px] tracking-[0.14em] text-fg-subtle uppercase">{t("estMonthly")}</p>
            <p
              key={quote.monthlyPaymentCents}
              className={cn(
                "font-display font-semibold tabular-nums tracking-tight whitespace-nowrap text-price transition-all duration-200",
                sheet ? "text-[1.65rem] leading-none" : "text-3xl short:text-2xl",
              )}
            >
              {formatCadExact(quote.monthlyPaymentCents)}
              <span className="ml-1 text-sm font-normal text-fg-muted">{t("perMo")}</span>
            </p>
          </div>
          <div className="shrink-0 pb-0.5">
            <p className="mb-1.5 text-[10px] tracking-[0.14em] whitespace-nowrap text-fg-subtle uppercase">{t("cashDue")}</p>
            <p className="text-[15px] font-medium tabular-nums tracking-tight whitespace-nowrap text-fg short:text-[13px]">
              {formatCad(quote.downPaymentCents)}
            </p>
          </div>
        </div>
        <ProvincePill value={province} onChange={setProvince} selectRef={provinceSelectRef} />
      </div>
      {minDown >= 0.3 ? (
        <p className="mt-1 text-[10px] leading-snug text-fg-subtle">{t("minDown1m")}</p>
      ) : null}
      {taxQuote ? (
        <>
          <p className="text-[11px] text-fg-subtle">{t("beforeTax", { tax: taxLine })}</p>
          <p className="mt-0.5 text-[13px] font-medium tabular-nums text-fg">
            {t("withTax", { price: formatCadExact(taxQuote.monthlyAllInCents) })}
          </p>
        </>
      ) : (
        <p className="text-[11px] text-fg-subtle">{taxLine}</p>
      )}
    </div>
  );

  const termBlock = (
    <div>
      <p className="mb-1.5 text-[10px] tracking-[0.14em] text-fg-subtle uppercase">{t("term")}</p>
      <div className="flex flex-wrap gap-1.5">
        {TERM_OPTIONS.map((months) => (
          <Chip
            key={months}
            active={termMonths === months}
            onClick={() => {
              setTermMonths(months);
              trackQuoteAdjust("term", {
                ...quoteSnapshot(),
                term: months,
              });
            }}
            label={t("termMo", { n: months })}
          />
        ))}
      </div>
    </div>
  );

  const downBlock = (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="text-[10px] tracking-[0.14em] text-fg-subtle uppercase">{t("cashDown")}</p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setDownRate(minDown);
              trackQuoteAdjust("down", {
                ...quoteSnapshot(),
                down: Math.round(minDown * 100),
                down_dollars: Math.round((vehicle.price_cents * minDown) / 100),
              });
            }}
            className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium text-fg-muted transition-colors hover:border-border-strong hover:text-fg"
          >
            {t("lowestDown")}
          </button>
          <p className="text-[13px] font-medium tabular-nums text-fg">{(downRate * 100).toFixed(0)}%</p>
        </div>
      </div>
      <input
        type="range"
        min={Math.round(minDown * 100)}
        max={Math.round(MAX_DOWN_RATE * 100)}
        step={1}
        value={Math.round(downRate * 100)}
        onChange={(e) => {
          setDownRate(Number(e.target.value) / 100);
        }}
        onPointerUp={() => commitQuoteAdjust("down")}
        onKeyUp={() => commitQuoteAdjust("down")}
        className="box-border h-1.5 w-full max-w-full cursor-pointer appearance-none rounded-full bg-border accent-[var(--color-fg,#111)] [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-fg"
        aria-label={t("downPaymentPercent")}
      />
      <div className="mt-1 flex justify-between text-[10px] text-fg-subtle short:hidden lg:hidden">
        <span>{t("minPct", { n: (minDown * 100).toFixed(0) })}</span>
        <span>{t("maxPct", { n: (MAX_DOWN_RATE * 100).toFixed(0) })}</span>
      </div>
      {minDown >= 0.2 && minDown < 0.3 ? (
        <p className="mt-1 text-[10px] text-fg-subtle short:hidden">{t("minDown300k")}</p>
      ) : null}
    </div>
  );

  const kmBlock = (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="text-[10px] tracking-[0.14em] text-fg-subtle uppercase">{t("annualKm")}</p>
        <p className="text-[13px] font-medium tabular-nums text-fg">{t("kmPerYr", { n: formatNumber(kmPerYear) })}</p>
      </div>
      <div className="flex items-center gap-2">
        {!sheet ? (
          <button
            type="button"
            aria-label={t("decreaseKm")}
            disabled={kmPerYear <= BASE_KM_PER_YEAR}
            onClick={() => {
              const next = Math.max(BASE_KM_PER_YEAR, kmPerYear - KM_STEP);
              setKmPerYear(next);
              trackQuoteAdjust("km", { ...quoteSnapshot(), km: next });
            }}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border text-sm font-medium text-fg disabled:opacity-30"
          >
            −
          </button>
        ) : null}
        <input
          type="range"
          min={BASE_KM_PER_YEAR}
          max={Math.max(40_000, kmPerYear)}
          step={KM_STEP}
          value={kmPerYear}
          onChange={(e) => {
            setKmPerYear(Number(e.target.value));
          }}
          onPointerUp={() => commitQuoteAdjust("km")}
          onKeyUp={() => commitQuoteAdjust("km")}
          className="box-border h-1.5 min-w-0 w-full max-w-full cursor-pointer appearance-none rounded-full bg-border accent-[var(--color-fg,#111)] [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-fg"
          aria-label={t("kmAllowance")}
        />
        {!sheet ? (
          <button
            type="button"
            aria-label={t("increaseKm")}
            onClick={() => {
              const next = kmPerYear + KM_STEP;
              setKmPerYear(next);
              trackQuoteAdjust("km", { ...quoteSnapshot(), km: next });
            }}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border text-sm font-medium text-fg"
          >
            +
          </button>
        ) : null}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-fg-subtle short:hidden lg:hidden">
        <span>{t("kmIncluded", { n: formatNumber(BASE_KM_PER_YEAR) })}</span>
        <span>{t("kmSteps", { n: formatNumber(KM_STEP) })}</span>
      </div>
    </div>
  );

  const summaryBlock = (
    <dl className="grid grid-cols-3 gap-2 rounded-[var(--radius-lg)] bg-surface-2/70 px-2.5 py-2 text-center">
      <div>
        <dt className="text-[10px] tracking-wide text-fg-subtle uppercase">{t("downPayment")}</dt>
        <dd className="mt-0.5 text-[12px] font-medium tabular-nums text-fg">{formatCad(quote.downPaymentCents)}</dd>
      </div>
      <div>
        <dt className="text-[10px] tracking-wide text-fg-subtle uppercase">{t("residual")}</dt>
        <dd className="mt-0.5 text-[12px] font-medium tabular-nums text-fg">{formatCad(quote.residualCents)}</dd>
      </div>
      <div>
        <dt className="text-[10px] tracking-wide text-fg-subtle uppercase">{t("totalWithTax")}</dt>
        <dd className="mt-0.5 text-[12px] font-medium tabular-nums text-fg">
          {taxQuote ? (
            t("withTax", { price: formatCadExact(taxQuote.monthlyAllInCents) })
          ) : (
            <button
              type="button"
              onClick={openProvincePicker}
              className="font-medium text-accent underline-offset-2 hover:underline"
            >
              {t("pickProvince")}
            </button>
          )}
        </dd>
      </div>
    </dl>
  );

  const stripMeta = `${formatNumber(vehicle.mileage)} km · ${vehicle.dealer_name || t("partnerDealer")}`;

  const galleryStrip = galleryAllowed ? (
    <ListingGallery
      photos={gallery}
      loading={galleryLoading}
      onOpen={(i) => {
        trackGalleryThumb({ slug: vehicle.slug, vehicle_label: title, index: i });
        setLightboxIndex(i);
      }}
      onSwipe={() => trackGallerySwipe({ slug: vehicle.slug, vehicle_label: title })}
      onPhotosChange={setGallery}
      compact
    />
  ) : null;

  const howLeaseBlock = (
    <div className="space-y-0.5" data-how-lease-works="">
      <p className="text-[10px] tracking-[0.14em] text-fg-subtle uppercase">{t("howLeaseWorks")}</p>
      <p className="text-[11px] leading-snug text-fg-muted">{t("howLeaseWorks1")}</p>
      <p className="text-[11px] leading-snug text-fg-muted">{t("howLeaseWorks2")}</p>
      <p className="text-[11px] leading-snug text-fg-muted">{t("howLeaseWorks3")}</p>
      <p className="pt-0.5 text-[10px] leading-snug text-fg-subtle">{t("quoteTrustLine")}</p>
    </div>
  );

  const detailsBlock = (
    <div className="pt-1" data-vehicle-details="">
      <button
        type="button"
        className="flex min-h-11 w-full items-center gap-1.5 rounded-[var(--radius-md)] border border-border bg-surface-2 px-3 text-left text-[12px] font-medium text-fg transition-[background-color,border-color,transform] duration-[var(--motion-quick)] hover:border-border-strong hover:bg-surface-3 active:scale-[0.99] active:bg-surface-3"
        aria-expanded={detailsOpen}
        onClick={() => setDetailsOpen((o) => !o)}
      >
        <span>{t("vehicleDetails")}</span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-fg-muted transition-transform duration-[var(--motion-quick)]",
            detailsOpen && "rotate-180",
          )}
          aria-hidden
        />
        <span className="text-fg-muted">{detailsOpen ? t("hideDetails") : t("showDetails")}</span>
      </button>
      {detailsOpen ? (
        <div className="space-y-3 pb-2">
          <div className="grid grid-cols-1 gap-y-1 text-[11px] sm:grid-cols-2 sm:gap-x-3 sm:text-[12px]">
            {specRows.map(([k, v]) => (
              <div key={k} className="flex min-w-0 justify-between gap-2 border-b border-border/40 py-1">
                <span className="shrink-0 text-fg-muted">{k}</span>
                <span className="min-w-0 truncate text-right font-medium text-fg">{v}</span>
              </div>
            ))}
            <div className="flex justify-between gap-2 border-b border-border/40 py-1">
              <span className="text-fg-muted">{t("financedAmount")}</span>
              <span className="tabular-nums font-medium text-fg">{formatCad(quote.capCostCents)}</span>
            </div>
            <div className="flex justify-between gap-2 border-b border-border/40 py-1">
              <span className="text-fg-muted">{t("financePerMo")}</span>
              <span className="tabular-nums font-medium text-fg">{formatCadExact(quote.financeChargeCents)}</span>
            </div>
            <div className="flex justify-between gap-2 border-b border-border/40 py-1">
              <span className="text-fg-muted">{t("apr")}</span>
              <span className="tabular-nums font-medium text-fg">{aprLabel}</span>
            </div>
          </div>
          <p className="text-[12px] tabular-nums text-fg-muted">
            {t("excessKm")}{" "}
            <span className="font-medium text-fg">
              {formatCadExact(Math.round(quote.excessKmPenaltyPerKm * 100))}
            </span>{" "}
            {t("perExtraKm")}
          </p>
        </div>
      ) : null}
    </div>
  );

  const applyForm = (
    <form onSubmit={onApply} className="space-y-2.5">
      <p className="text-[11px] text-fg-muted">
        {t("quoteLocked")}{" "}
        <span className="font-medium text-fg">
          {formatCadExact(quote.monthlyPaymentCents)}
          {t("perMo")}
        </span>
        <span className="text-fg-subtle"> · {taxLine}</span>
        {taxQuote ? (
          <span className="text-fg-subtle"> · {t("withTax", { price: formatCadExact(taxQuote.monthlyAllInCents) })}</span>
        ) : null}
        {" · "}
        {t("termMo", { n: termMonths })} · {(downRate * 100).toFixed(0)}% · {t("kmPerYr", { n: formatNumber(kmPerYear) })}
      </p>
      <p className="text-[11px] text-fg-muted">{t("legalNameHint")}</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <Field label={t("firstName")} value={firstName} onChange={setFirstName} required />
        <Field label={t("lastName")} value={lastName} onChange={setLastName} required />
        <Field label={t("email")} value={email} onChange={setEmail} type="email" required />
        <Field label={t("phone")} value={phone} onChange={setPhone} type="tel" />
        <Field label={t("annualIncome")} value={annualIncome} onChange={setAnnualIncome} placeholder="$" />
        <Field label={t("address")} value={address} onChange={setAddress} className="sm:col-span-2" />
        <Field label={t("city")} value={city} onChange={setCity} />
        <ProvinceSelect value={province} onChange={setProvince} placeholder={t("selectProvince")} required />
        <Field label={t("postal")} value={postalCode} onChange={setPostalCode} />
        <Field label={t("employer")} value={employer} onChange={setEmployer} />
        <Field label={t("occupation")} value={occupation} onChange={setOccupation} className="sm:col-span-2" />
      </div>
      <label className="flex items-start gap-2 text-[11px] text-fg-muted">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          className="mt-0.5 size-3.5 rounded border-border"
          required
        />
        {t("creditConsent")}
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setStep("quote")}
          className="h-10 flex-1 rounded-full border border-border text-sm text-fg-muted transition-colors hover:bg-surface"
        >
          {t("back")}
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex h-10 flex-[2] items-center justify-center gap-2 rounded-full bg-accent text-sm font-medium text-accent-fg transition-[transform,opacity] duration-[var(--motion-quick)] hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
        >
          {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
          {t("submitApplication")}
        </button>
      </div>
    </form>
  );

  const doneBlock =
    step === "done" && leadId != null ? (
      <div className="flex items-start gap-2 rounded-[var(--radius-lg)] bg-surface p-3 text-sm">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
        <div>
          <p className="font-medium">{t("applicationN", { id: leadId })}</p>
          <p className="mt-0.5 text-xs text-fg-muted">{t("followUpEmail")}</p>
        </div>
      </div>
    ) : null;

  const applyButton = (heightClass: string) => {
    const emailPrimary = sheet;
    return (
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setStep("email")}
          className={cn(
            "inline-flex min-w-0 flex-1 items-center justify-center rounded-full px-2 text-center text-[12px] font-medium leading-tight transition-[transform,opacity] duration-[var(--motion-quick)] active:scale-[0.98] sm:text-sm",
            emailPrimary
              ? "bg-fg text-primary-fg hover:opacity-90"
              : "border border-border bg-surface text-fg hover:bg-surface-2",
            heightClass,
          )}
        >
          {t("emailQuote")}
        </button>
        <button
          type="button"
          onClick={() => {
            trackApplyStart();
            setStep("apply");
          }}
          className={cn(
            "inline-flex min-w-0 flex-1 items-center justify-center rounded-full px-2 text-center text-[12px] font-medium leading-tight transition-[transform,opacity] duration-[var(--motion-quick)] active:scale-[0.98] sm:text-sm",
            emailPrimary
              ? "border border-border bg-surface text-fg hover:bg-surface-2"
              : "bg-fg text-primary-fg hover:opacity-90",
            heightClass,
          )}
        >
          {emailPrimary ? t("applyToLease") : t("applyNow")}
        </button>
      </div>
    );
  };

  const emailForm = (
    <EmailQuoteForm
      vehicleId={vehicle.id}
      vehicleSlug={vehicle.slug}
      termMonths={termMonths}
      downPaymentRate={downRate}
      kmPerYear={kmPerYear}
      province={province}
      onProvince={setProvince}
      onBack={() => setStep("quote")}
      onDone={(emailed) => {
        setQuoteEmailed(emailed);
        setStep("email-done");
      }}
    />
  );

  const applyCaption = (
    <div className="space-y-1 text-center">
      <p className="text-[10px] text-fg-subtle">
        {t("applyCaption", { tax: taxLine })}
      </p>
      <p className="text-[10px] leading-snug text-fg-subtle">{disclosure}</p>
      <UsdCadNote vehicle={vehicle} className="text-center" />
    </div>
  );

  const backButton = (
    <button
      type="button"
      onClick={onClose}
      className="inline-flex h-11 min-w-11 shrink-0 items-center gap-0.5 rounded-full border border-fg/20 bg-surface px-2.5 text-[13px] font-medium text-fg transition-colors hover:bg-surface-2"
      aria-label={t("back")}
    >
      <span aria-hidden className="text-base leading-none">
        ‹
      </span>
      {t("back")}
    </button>
  );

  return (
    <div
      id={`quote-panel-${vehicle.id}`}
      className={cn(
        "flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden",
        sheet ? "bg-surface" : "p-3 sm:p-4 lg:p-5",
      )}
    >
      {sheet ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden short:flex-row">
          <div className="flex shrink-0 flex-col gap-1.5 border-b border-border/70 px-3 py-2 short:w-[38%] short:overflow-hidden short:border-r short:border-b-0 short:px-3 short:py-2">
            <div className="flex items-center">{backButton}</div>
            <div className="flex items-center gap-3 short:flex-col short:items-stretch">
              <div
                data-quote-strip-thumb=""
                className="relative size-12 shrink-0 overflow-hidden rounded-[var(--radius-md)] bg-white short:h-[56px] short:w-full short:rounded-[var(--radius-lg)]"
              >
                {vehicle.thumbnail_url ? (
                  <img src={vehicle.thumbnail_url} alt="" className="h-full w-full object-cover object-center" />
                ) : null}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium tracking-wide text-fg">{title}</p>
                <p className="text-[13px] font-medium tabular-nums text-price">
                  {formatCad(vehicle.price_cents)}
                  {usdCadPriceSuffix(vehicle)}
                </p>
                <UsdCadNote vehicle={vehicle} />
                <p className="truncate text-[11px] text-fg-muted">{stripMeta}</p>
                <div className="mt-1 hidden short:block">{monthlyBlock}</div>
                <div className="mt-1 hidden short:block">{summaryBlock}</div>
                <div className="mt-1 hidden short:block">{galleryStrip}</div>
                <div className="mt-1 hidden short:block">{applyCaption}</div>
              </div>
            </div>
          </div>

          <div
            className={cn(
              "flex min-h-0 min-w-0 flex-1 flex-col",
              detailsOpen || step !== "quote" ? "overflow-x-hidden overflow-y-auto overscroll-contain" : "overflow-hidden",
            )}
          >
            <div className="flex min-h-0 flex-1 flex-col gap-2.5 px-3 pt-2 pb-2 short:gap-2 short:px-4 short:pt-2">
              {step === "quote" ? (
                <>
                  <div className="short:hidden">{monthlyBlock}</div>
                  {termBlock}
                  <div className="grid grid-cols-1 gap-2.5 short:grid-cols-2 short:gap-3">
                    {downBlock}
                    {kmBlock}
                  </div>
                  <div className="short:hidden">{summaryBlock}</div>
                  <div className="short:hidden">{howLeaseBlock}</div>
                  <div className="short:hidden">{galleryStrip}</div>
                  <div className="hidden pt-1 short:block">{applyButton("h-11")}</div>
                  {detailsBlock}
                </>
              ) : step === "apply" ? (
                applyForm
              ) : step === "email" ? (
                emailForm
              ) : step === "email-done" ? (
                <EmailQuoteDone emailed={quoteEmailed} />
              ) : (
                doneBlock
              )}
            </div>
          </div>
        </div>
      ) : (
        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col gap-2",
            detailsOpen || step !== "quote" ? "overflow-x-hidden overflow-y-auto overscroll-contain" : "overflow-hidden",
          )}
        >
          {step === "quote" ? (
            <>
              {monthlyBlock}
              {termBlock}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
                {downBlock}
                {kmBlock}
              </div>
              {summaryBlock}
              {howLeaseBlock}
              {galleryStrip}
              {detailsBlock}
            </>
          ) : step === "apply" ? (
            applyForm
          ) : step === "email" ? (
            emailForm
          ) : step === "email-done" ? (
            <EmailQuoteDone emailed={quoteEmailed} />
          ) : (
            doneBlock
          )}
        </div>
      )}

      {step === "quote" ? (
        <div
          className={cn(
            "shrink-0 border-t border-border/70 bg-surface px-3 pt-2 pb-[max(0.65rem,env(safe-area-inset-bottom))]",
            sheet && "short:hidden",
            !sheet && "mt-2 border-t-0 px-0 pb-0",
          )}
        >
          {applyButton(sheet ? "h-12" : "h-11")}
          <div className={cn("mt-1.5", !sheet && "lg:mt-1")}>{applyCaption}</div>
        </div>
      ) : null}

      {lightboxIndex != null && gallery[lightboxIndex] && (
        <GalleryLightbox
          photos={gallery}
          index={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onIndex={setLightboxIndex}
        />
      )}
    </div>
  );
}

function Chip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "h-8 shrink-0 rounded-full border px-2.5 text-[11px] font-medium tabular-nums transition-[background-color,color,border-color,transform] duration-[var(--motion-quick)] active:scale-[0.96] sm:px-3 sm:text-[12px]",
        active
          ? "border-fg bg-fg text-primary-fg"
          : "border-border bg-surface text-fg-muted hover:border-border-strong hover:text-fg",
      )}
    >
      {label}
    </button>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required,
  placeholder,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
  className?: string;
}) {
  return (
    <label className={cn("block text-left", className)}>
      <span className="mb-0.5 block text-[10px] tracking-wide text-fg-subtle uppercase">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        placeholder={placeholder}
        className="h-9 w-full rounded-full border border-border bg-surface px-3 text-sm text-fg outline-none transition-[border-color,box-shadow] focus:border-accent focus:ring-2 focus:ring-accent/20"
      />
    </label>
  );
}

const MIN_GALLERY_WIDTH = 300;

/** Compact single-row horizontal scroller — saves vertical space for the quote. */
function ListingGallery({
  photos,
  loading,
  onOpen,
  onSwipe,
  onPhotosChange,
  compact = false,
}: {
  photos: string[];
  loading: boolean;
  onOpen: (index: number) => void;
  onSwipe?: () => void;
  onPhotosChange: (next: string[]) => void;
  compact?: boolean;
}) {
  const { t } = useI18n();
  function rejectPhoto(src: string) {
    onPhotosChange(photos.filter((p) => p !== src));
  }

  const count = photos.length;
  const scrollerRef = useRef<HTMLDivElement>(null);
  const swipeStart = useRef<number | null>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const updateOverflow = () => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 2);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  };

  useEffect(() => {
    updateOverflow();
    const el = scrollerRef.current;
    if (!el) return;
    el.addEventListener("scroll", updateOverflow, { passive: true });
    window.addEventListener("resize", updateOverflow);
    return () => {
      el.removeEventListener("scroll", updateOverflow);
      window.removeEventListener("resize", updateOverflow);
    };
  }, [photos.length]);

  const scrollByDir = (dir: -1 | 1) => {
    scrollerRef.current?.scrollBy({ left: dir * 160, behavior: "smooth" });
  };

  return (
    <div className={cn("relative min-w-0 max-w-full", compact ? "mb-0" : "mb-3")} data-quote-gallery="">
      {compact ? null : (
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="text-[10px] tracking-[0.14em] text-fg-subtle uppercase">Gallery</p>
        {loading ? (
          <span className="inline-flex items-center gap-1 text-[10px] text-fg-subtle">
            <Loader2 className="size-3 animate-spin" /> Loading
          </span>
        ) : (
          <span className="text-[10px] text-fg-subtle">
            {count} photo{count === 1 ? "" : "s"}
            {count > 0 ? " · scroll · tap to enlarge" : ""}
          </span>
        )}
      </div>
      )}

      {count === 0 && !loading ? (
        <p className="text-[12px] text-fg-subtle">{t("noDealerPhotos")}</p>
      ) : (
        <div className="relative min-w-0 max-w-full">
          {canLeft ? (
            <div className="pointer-events-none absolute inset-y-0 left-0 z-[1] w-8 bg-gradient-to-r from-surface to-transparent" />
          ) : null}
          {canRight ? (
            <div className="pointer-events-none absolute inset-y-0 right-0 z-[1] w-8 bg-gradient-to-l from-surface to-transparent" />
          ) : null}
          {canLeft ? (
            <button
              type="button"
              aria-label={t("previousPhotos")}
              onClick={() => scrollByDir(-1)}
              className="absolute top-1/2 left-0 z-[2] hidden size-8 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface text-fg shadow-sm md:inline-flex"
            >
              <ChevronLeft className="size-4" />
            </button>
          ) : null}
          {canRight ? (
            <button
              type="button"
              aria-label={t("morePhotos")}
              onClick={() => scrollByDir(1)}
              className="absolute top-1/2 right-0 z-[2] hidden size-8 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface text-fg shadow-sm md:inline-flex"
            >
              <ChevronRight className="size-4" />
            </button>
          ) : null}
        <div
          ref={scrollerRef}
          className="flex max-w-full gap-1.5 overflow-x-auto overflow-y-hidden px-0.5 pb-0 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
          style={{ WebkitOverflowScrolling: "touch" }}
          onPointerDown={(e) => {
            swipeStart.current = e.clientX;
          }}
          onPointerUp={(e) => {
            if (swipeStart.current == null) return;
            const dx = Math.abs(e.clientX - swipeStart.current);
            swipeStart.current = null;
            if (dx > 24) onSwipe?.();
          }}
        >
          {photos.slice(0, 12).map((src, i) => (
            <button
              key={`${src}-${i}`}
              type="button"
              onClick={() => onOpen(i)}
              className={cn(
                "shrink-0 overflow-hidden rounded-[var(--radius-md)] border border-border/60 bg-white transition-[transform,box-shadow,border-color] hover:z-10 hover:scale-[1.04] hover:border-accent/50 hover:shadow-md",
                compact ? "h-12 w-12 lg:h-10 lg:w-10" : "h-14 w-14 sm:h-16 sm:w-16",
              )}
            >
              <img
                src={src}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover object-center"
                onError={() => rejectPhoto(src)}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth > 0 && img.naturalWidth < MIN_GALLERY_WIDTH) {
                    rejectPhoto(src);
                  }
                  updateOverflow();
                }}
              />
            </button>
          ))}
        </div>
        </div>
      )}
    </div>
  );
}

function GalleryLightbox({
  photos,
  index,
  onClose,
  onIndex,
}: {
  photos: string[];
  index: number;
  onClose: () => void;
  onIndex: (i: number) => void;
}) {
  const { t } = useI18n();
  const count = photos.length;
  const src = photos[index] || "";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && count > 1) onIndex((index - 1 + count) % count);
      if (e.key === "ArrowRight" && count > 1) onIndex((index + 1) % count);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, count, onClose, onIndex]);

  if (!src) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <button
        type="button"
        className="absolute top-4 right-4 z-10 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
        onClick={onClose}
        aria-label={t("close")}
      >
        <X className="size-5" />
      </button>

      {count > 1 && (
        <>
          <button
            type="button"
            className="absolute top-1/2 left-3 z-10 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm transition-colors hover:bg-white/25 sm:left-6"
            onClick={(e) => {
              e.stopPropagation();
              onIndex((index - 1 + count) % count);
            }}
            aria-label={t("previousImage")}
          >
            <ChevronLeft className="size-6" />
          </button>
          <button
            type="button"
            className="absolute top-1/2 right-3 z-10 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm transition-colors hover:bg-white/25 sm:right-6"
            onClick={(e) => {
              e.stopPropagation();
              onIndex((index + 1) % count);
            }}
            aria-label={t("nextImage")}
          >
            <ChevronRight className="size-6" />
          </button>
        </>
      )}

      <img
        src={src}
        alt=""
        className="max-h-[85vh] max-w-full rounded-lg object-contain"
        onClick={(e) => e.stopPropagation()}
      />
      <span className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-3 py-1 text-xs text-white tabular-nums">
        {index + 1} / {count}
      </span>
    </div>
  );
}

void (0 as unknown as LeaseQuote);
