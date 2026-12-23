import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, ChevronLeft, ChevronRight, Loader2, X } from "lucide-react";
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
import { calculatePublicLease, PLUS_APPLICABLE_TAX } from "@/lib/leasing/public-quote";
import { publicTaxOnMonthly } from "@/lib/leasing/public-tax";
import {
  isLeaseProvince,
  readShopperProvince,
  writeShopperProvince,
} from "@/lib/leasing/shopper-province";
import { LEASE_PROVINCES } from "@/lib/leasing/tax";
import { getVehicleGallery, submitLeaseQuote } from "@/lib/leasing/queries";
import {
  buildVehicleGalleryPool,
  selectGalleryPhotos,
  upgradeImageUrl,
  isLikelyJunk,
} from "@/lib/leasing/gallery";
import { formatCad, formatCadExact, formatNumber, cn } from "@/lib/utils";
import { vehicleDisplayTitle } from "@/lib/leasing/vehicle-label";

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
}: {
  vehicle: VehicleCardType;
  index?: number;
  expanded: boolean;
  onToggleLease: () => void;
  quoteSettings?: QuoteSettings;
}) {
  const title = vehicleDisplayTitle(vehicle);
  const delay = index < 3 ? 0 : Math.min(index, 12) * 35;
  const settings = quoteSettings ?? DEFAULT_QUOTE_SETTINGS;
  const articleRef = useRef<HTMLElement>(null);

  const dealerLabel = (vehicle.dealer_name || "Partner dealer").toUpperCase();
  const monthlyFrom = vehicle.monthly_payment_cents;

  useEffect(() => {
    const el = articleRef.current;
    if (!el) return;
    if (!expanded) {
      el.style.maxHeight = "";
      return;
    }
    const fit = () => {
      const bar = document.getElementById("inventory-filters");
      const header = document.querySelector("header");
      const headerHeight = header?.getBoundingClientRect().height ?? 76;
      const barHeight = bar?.offsetHeight ?? 168;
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
  }, [expanded]);

  return (
    <article
      ref={articleRef}
      className={cn(
        "stagger-item group flex flex-col overflow-hidden rounded-[var(--radius-xl)] border border-border/80 bg-surface shadow-[var(--shadow-card)] transition-[transform,box-shadow,border-color] duration-[var(--motion-fast)] ease-[var(--ease-smooth-out)]",
        expanded
          ? "z-20 col-span-full flex min-h-0 w-full min-w-0 flex-col overflow-hidden border-accent/40 shadow-[var(--shadow-card-hover)]"
          : "hover:-translate-y-0.5 hover:shadow-[var(--shadow-card-hover)]",
      )}
      style={{ animationDelay: `${delay}ms` }}
    >
      <div
        className={cn(
          "grid",
          expanded
            ? "min-h-0 min-w-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)] overflow-hidden md:grid-cols-[minmax(0,36%)_minmax(0,1fr)] md:grid-rows-1 lg:grid-cols-[minmax(0,34%)_minmax(0,1fr)]"
            : "grid-cols-1",
        )}
      >
        <div className={cn("flex h-full min-h-0 min-w-0 flex-col", expanded && "overflow-hidden")}>
          {/* Square stage — open the on-site vehicle page */}
          <Link
            to="/vehicle/$slug"
            params={{ slug: vehicle.slug }}
            aria-label={`View ${title}`}
            className={cn(
              "relative block w-full cursor-pointer overflow-hidden bg-white text-left",
              expanded
                ? "h-[22vh] max-h-40 shrink-0 md:h-auto md:max-h-none md:min-h-0 md:flex-1"
                : "aspect-square",
            )}
          >
            <TileThumb vehicle={vehicle} title={title} priority={index < 3} />
          </Link>

          <div className={cn("flex flex-col items-center bg-surface px-3.5 pt-2 pb-4 text-center sm:px-4 sm:pt-2.5 sm:pb-4", expanded && "shrink-0")}>
            <p className="mb-1.5 max-w-[94%] text-[9px] font-medium tracking-[0.22em] text-fg-subtle uppercase sm:text-[10px] sm:tracking-[0.26em]">
              {dealerLabel}
            </p>

            <h3 className="max-w-full px-1 text-[13px] leading-snug font-normal tracking-wide break-words text-fg-muted sm:text-sm">
              <Link
                to="/vehicle/$slug"
                params={{ slug: vehicle.slug }}
                className="transition-colors hover:text-fg"
              >
                {title}
              </Link>
            </h3>

            <p className="mt-1 text-[13px] font-medium tabular-nums tracking-wide text-price sm:text-sm">
              {formatCad(vehicle.price_cents)}
              <span className="mx-1.5 text-fg-subtle">-</span>
              <span className="tabular-nums">{formatNumber(vehicle.mileage)} KM</span>
            </p>
            <p className="mt-1 text-[13px] font-medium tabular-nums tracking-wide text-fg sm:text-sm">
              From {formatCadExact(monthlyFrom)}/mo
            </p>
            <p className="text-[10px] tracking-wide text-fg-subtle">{PLUS_APPLICABLE_TAX}</p>

            <div className="mt-3 flex w-full items-center justify-center gap-4">
              <button
                type="button"
                onClick={onToggleLease}
                className={cn(
                  "inline-flex h-9 min-w-[5.5rem] items-center justify-center rounded-full border px-5 text-[13px] font-medium transition-[background-color,color,transform,border-color] duration-[var(--motion-quick)] active:scale-[0.96]",
                  expanded
                    ? "border-fg bg-fg text-primary-fg"
                    : "border-accent text-accent hover:bg-accent hover:text-accent-fg",
                )}
              >
                {expanded ? "Close" : "Lease"}
              </button>
              <Link
                to="/vehicle/$slug"
                params={{ slug: vehicle.slug }}
                className="inline-flex items-center gap-0.5 text-[13px] font-medium text-fg-muted transition-colors duration-[var(--motion-quick)] hover:text-fg"
              >
                Learn More
                <ChevronRight className="size-3.5 opacity-60" aria-hidden />
              </Link>
            </div>
          </div>
        </div>

        {expanded && (
          <div className="h-full min-h-0 min-w-0 overflow-hidden border-t border-border bg-surface-2/40 md:border-t-0 md:border-l">
            <VehicleQuotePanel vehicle={vehicle} baseSettings={settings} onClose={onToggleLease} />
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
}: {
  vehicle: VehicleCardType;
  baseSettings: QuoteSettings;
  onClose: () => void;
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

  // Re-clamp when vehicle / price tier changes
  useEffect(() => {
    const floor = minDownRateForPrice(vehicle.price_cents);
    setDownRate((r) => Math.min(MAX_DOWN_RATE, Math.max(floor, r)));
    setKmPerYear(BASE_KM_PER_YEAR);
  }, [vehicle.price_cents, vehicle.id]);
  const [step, setStep] = useState<"quote" | "apply" | "done">("quote");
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

  useEffect(() => {
    const saved = readShopperProvince();
    if (saved) setProvinceState(saved);
  }, []);

  const setProvince = (code: string) => {
    const next = isLeaseProvince(code) ? code.trim().toUpperCase() : "";
    setProvinceState(next);
    writeShopperProvince(next);
  };

  useEffect(() => {
    let cancelled = false;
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
  ]);

  async function onApply(e: React.FormEvent) {
    e.preventDefault();
    const first = firstName.trim();
    const last = lastName.trim();
    if (!first || !last) {
      toast.error("Enter your legal first and last name as they appear on ID");
      return;
    }
    if (!isLeaseProvince(province)) {
      toast.error("Select your province");
      return;
    }
    if (!consent) {
      toast.error("Credit consent required");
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
          application: {
            firstName: first,
            lastName: last,
            address,
            city,
            province,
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
      toast.success("Application submitted", {
        description: `Reference #${result.leadId}`,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit");
    } finally {
      setSubmitting(false);
    }
  }

  const aprPct = (quote.baseInterestRate * 100).toFixed(2);
  const specs = vehicle.specs || {};
  const specRows: [string, string][] = [
    ["Body", vehicle.body_style],
    ["Exterior", vehicle.exterior_color],
    ["Interior", vehicle.interior_color],
    ["Engine", specs.engine || "—"],
    ["Power", specs.horsepower || "—"],
    ["Drivetrain", specs.drivetrain || "—"],
    ["Trans", specs.transmission || "—"],
    ["Fuel", specs.fuel || "—"],
    ["Seats", specs.seats || "—"],
    ["VIN", vehicle.vin ? `…${vehicle.vin.slice(-6)}` : "—"],
  ].filter(([, v]) => v && v !== "—") as [string, string][];

  return (
    <div
      id={`quote-panel-${vehicle.id}`}
      className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-x-hidden overflow-y-auto overscroll-contain p-3 sm:p-5 lg:p-6"
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <p className="text-[10px] tracking-[0.16em] text-fg-subtle uppercase">Est. monthly</p>
          <p
            key={quote.monthlyPaymentCents}
            className="font-display text-3xl font-semibold tabular-nums tracking-tight text-price transition-all duration-200 lg:text-4xl"
          >
            {formatCadExact(quote.monthlyPaymentCents)}
            <span className="ml-1 text-sm font-normal text-fg-muted">/mo</span>
          </p>
          {taxQuote ? (
            <>
              <p className="text-[11px] text-fg-subtle">
                Before tax · {PLUS_APPLICABLE_TAX}
              </p>
              <p className="mt-1 text-[12px] tabular-nums text-fg-muted">
                Tax ({taxQuote.taxLabel}){" "}
                <span className="font-medium text-fg">{formatCadExact(taxQuote.monthlyTaxCents)}</span>
                /mo
              </p>
              <p className="text-[13px] font-medium tabular-nums text-fg">
                {formatCadExact(taxQuote.monthlyAllInCents)}/mo with tax
              </p>
            </>
          ) : (
            <p className="text-[11px] text-fg-subtle">{PLUS_APPLICABLE_TAX}</p>
          )}
          <div className="mt-2 max-w-xs">
            <ProvinceSelect
              value={province}
              onChange={setProvince}
              placeholder="Select your province to see tax"
            />
          </div>
          <p className="mt-0.5 text-[11px] text-fg-subtle">
            {quote.termMonths} mo · {(quote.downRate * 100).toFixed(0)}% down ·{" "}
            {(quote.residualRate * 100).toFixed(1)}% residual · {aprPct}% APR ·{" "}
            {formatNumber(quote.kmPerYear)} km/yr
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full p-1.5 text-fg-subtle transition-colors hover:bg-surface-3 hover:text-fg"
          aria-label="Close quote"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="mb-4 space-y-3">
        <div>
          <p className="mb-1.5 text-[10px] tracking-[0.14em] text-fg-subtle uppercase">Term</p>
          <div className="flex flex-wrap gap-1.5">
            {TERM_OPTIONS.map((t) => (
              <Chip
                key={t}
                active={termMonths === t}
                onClick={() => setTermMonths(t)}
                label={`${t} mo`}
              />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
        <div className="min-w-0">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <p className="text-[10px] tracking-[0.14em] text-fg-subtle uppercase">Cash down</p>
            <p className="text-[13px] font-medium tabular-nums text-fg">
              {(downRate * 100).toFixed(0)}%
            </p>
          </div>
          <input
            type="range"
            min={Math.round(minDown * 100)}
            max={Math.round(MAX_DOWN_RATE * 100)}
            step={1}
            value={Math.round(downRate * 100)}
            onChange={(e) => setDownRate(Number(e.target.value) / 100)}
            className="box-border h-1.5 w-full max-w-full cursor-pointer appearance-none rounded-full bg-border accent-[var(--color-fg,#111)] [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-fg"
            aria-label="Down payment percent"
          />
          <div className="mt-1 flex justify-between text-[10px] text-fg-subtle">
            <span>Min {(minDown * 100).toFixed(0)}%</span>
            <span>Max {(MAX_DOWN_RATE * 100).toFixed(0)}%</span>
          </div>
          {minDown >= 0.3 ? (
            <p className="mt-1 text-[10px] text-fg-subtle">
              $1M+ vehicles require at least 30% down
            </p>
          ) : minDown >= 0.2 ? (
            <p className="mt-1 text-[10px] text-fg-subtle">
              $300k+ vehicles require at least 20% down
            </p>
          ) : null}
          <p className="mt-1.5 text-[11px] leading-relaxed tabular-nums text-fg-muted">
            Down payment{" "}
            <span className="font-medium text-fg">{formatCad(quote.downPaymentCents)}</span>
            <span className="mx-1 text-fg-subtle">·</span>
            Residual{" "}
            <span className="font-medium text-fg">
              {formatCad(quote.residualCents)}
            </span>{" "}
            <span className="text-fg-subtle">
              ({(quote.residualRate * 100).toFixed(quote.kmSliderClicks > 0 ? 1 : 0)}%)
            </span>
          </p>
          {quote.residualReducedByDown ? (
            <p className="mt-1 text-[10px] leading-snug text-fg-subtle">
              High cash down reduced residual from{" "}
              {(quote.scheduledResidualRate * 100).toFixed(1)}% so financed amount stays
              non-negative
            </p>
          ) : null}
        </div>
        <div className="min-w-0">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <p className="text-[10px] tracking-[0.14em] text-fg-subtle uppercase">
              Annual kilometres
            </p>
            <p className="text-[13px] font-medium tabular-nums text-fg">
              {formatNumber(kmPerYear)} km/yr
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Decrease annual kilometres"
              disabled={kmPerYear <= BASE_KM_PER_YEAR}
              onClick={() => setKmPerYear((k) => Math.max(BASE_KM_PER_YEAR, k - KM_STEP))}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border text-sm font-medium text-fg disabled:opacity-30"
            >
              −
            </button>
            <input
              type="range"
              min={BASE_KM_PER_YEAR}
              max={Math.max(40_000, kmPerYear)}
              step={KM_STEP}
              value={kmPerYear}
              onChange={(e) => setKmPerYear(Number(e.target.value))}
              className="box-border h-1.5 min-w-0 w-full max-w-full cursor-pointer appearance-none rounded-full bg-border accent-[var(--color-fg,#111)] [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-fg"
              aria-label="Annual kilometre allowance"
            />
            <button
              type="button"
              aria-label="Increase annual kilometres"
              onClick={() => setKmPerYear((k) => k + KM_STEP)}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border text-sm font-medium text-fg"
            >
              +
            </button>
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-fg-subtle">
            <span>{formatNumber(BASE_KM_PER_YEAR)} included</span>
            <span>+{formatNumber(KM_STEP)} km steps</span>
          </div>
          {quote.kmSliderClicks > 0 ? (
            <p className="mt-1 text-[10px] leading-snug text-fg-subtle">
              Extra {formatNumber(quote.kmSliderClicks * KM_STEP)} km/yr lowers residual by{" "}
              {(quote.kmSliderClicks * rvDeductionPerClick(termMonths) * 100).toFixed(2)} pp
              (base {(quote.programResidualRate * 100).toFixed(0)}% →{" "}
              {(quote.scheduledResidualRate * 100).toFixed(1)}%)
            </p>
          ) : (
            <p className="mt-1 text-[10px] leading-snug text-fg-subtle">
              {formatNumber(BASE_KM_PER_YEAR)} km/yr included. Each extra {formatNumber(KM_STEP)}{" "}
              km/yr lowers residual.
            </p>
          )}
        </div>
        </div>
      </div>

      <dl className="mb-4 grid grid-cols-1 gap-y-2 border-b border-border/70 pb-3 text-[12px] sm:grid-cols-3 sm:gap-x-3 sm:gap-y-1.5">
        <div className="flex items-baseline justify-between gap-3 sm:flex-col sm:items-stretch sm:justify-start sm:gap-0.5">
          <dt className="shrink-0 text-fg-muted">Price</dt>
          <dd className="min-w-0 text-right tabular-nums text-fg sm:text-left">
            {formatCad(quote.priceCents)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 sm:flex-col sm:items-stretch sm:justify-start sm:gap-0.5">
          <dt className="shrink-0 text-fg-muted">Financed amount</dt>
          <dd className="min-w-0 text-right tabular-nums text-fg sm:text-left">
            {formatCad(quote.capCostCents)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 sm:flex-col sm:items-stretch sm:justify-start sm:gap-0.5">
          <dt className="shrink-0 text-fg-muted">Finance / mo</dt>
          <dd className="min-w-0 text-right tabular-nums text-fg sm:text-left">
            {formatCadExact(quote.financeChargeCents)}
          </dd>
        </div>
      </dl>
      <p className="mb-4 text-[12px] tabular-nums text-fg-muted">
        Excess Kilometre Penalty:{" "}
        <span className="font-medium text-fg">
          {new Intl.NumberFormat("en-CA", {
            style: "currency",
            currency: "CAD",
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }).format(quote.excessKmPenaltyPerKm)}
        </span>{" "}
        per extra km
      </p>

      {step === "quote" && (
        <>
          <div className="mb-3">
            <p className="mb-2 text-[10px] tracking-[0.14em] text-fg-subtle uppercase">Vehicle</p>
            <div className="grid grid-cols-1 gap-y-1 text-[11px] xs:grid-cols-2 sm:grid-cols-3 sm:gap-x-3 sm:gap-y-1.5 sm:text-[12px]">
              {specRows.map(([k, v]) => (
                <div key={k} className="flex min-w-0 justify-between gap-2 border-b border-border/40 py-1">
                  <span className="shrink-0 text-fg-muted">{k}</span>
                  <span className="min-w-0 truncate text-right font-medium text-fg">{v}</span>
                </div>
              ))}
              <div className="flex justify-between gap-2 border-b border-border/40 py-1">
                <span className="text-fg-muted">Mileage</span>
                <span className="tabular-nums font-medium text-fg">
                  {formatNumber(vehicle.mileage)} km
                </span>
              </div>
              <div className="flex justify-between gap-2 border-b border-border/40 py-1">
                <span className="text-fg-muted">Dealer</span>
                <span className="truncate text-right font-medium text-fg">{vehicle.dealer_name}</span>
              </div>
            </div>
          </div>

          <ListingGallery
            photos={gallery}
            loading={galleryLoading}
            onOpen={(i) => setLightboxIndex(i)}
            onPhotosChange={setGallery}
          />
        </>
      )}

      {step === "done" && leadId != null ? (
        <div className="mt-auto flex items-start gap-2 rounded-[var(--radius-lg)] bg-surface p-3 text-sm">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
          <div>
            <p className="font-medium">Application #{leadId}</p>
            <p className="mt-0.5 text-xs text-fg-muted">We will follow up by email shortly.</p>
          </div>
        </div>
      ) : step === "quote" ? (
        <div className="mt-auto space-y-2 pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-11 shrink-0 items-center justify-center rounded-full border border-border px-5 text-sm font-medium text-fg-muted transition-[background-color,color,transform] duration-[var(--motion-quick)] hover:bg-surface hover:text-fg active:scale-[0.98]"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => setStep("apply")}
              className="inline-flex h-11 min-w-0 flex-1 items-center justify-center rounded-full bg-fg text-sm font-medium text-primary-fg transition-[transform,opacity] duration-[var(--motion-quick)] hover:opacity-90 active:scale-[0.98]"
            >
              Apply now
            </button>
          </div>
          <p className="text-center text-[10px] text-fg-subtle">
            Apply online · 5-minute approval · {PLUS_APPLICABLE_TAX}
          </p>
        </div>
      ) : (
        <form onSubmit={onApply} className="mt-auto space-y-2.5">
          <p className="text-[11px] text-fg-muted">
            Quote locked at{" "}
            <span className="font-medium text-fg">
              {formatCadExact(quote.monthlyPaymentCents)}/mo
            </span>
            <span className="text-fg-subtle"> · {PLUS_APPLICABLE_TAX}</span>
            {taxQuote ? (
              <span className="text-fg-subtle">
                {" "}
                · {formatCadExact(taxQuote.monthlyAllInCents)}/mo with tax
              </span>
            ) : null}
            {" · "}
            {termMonths} mo · {(downRate * 100).toFixed(0)}% down · {formatNumber(kmPerYear)} km/yr
          </p>
          <p className="text-[11px] text-fg-muted">
            Legal name as it appears on your ID.
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="First name" value={firstName} onChange={setFirstName} required />
            <Field label="Last name" value={lastName} onChange={setLastName} required />
            <Field label="Email" value={email} onChange={setEmail} type="email" required />
            <Field label="Phone" value={phone} onChange={setPhone} type="tel" />
            <Field
              label="Annual income"
              value={annualIncome}
              onChange={setAnnualIncome}
              placeholder="$"
            />
            <Field label="Address" value={address} onChange={setAddress} className="sm:col-span-2" />
            <Field label="City" value={city} onChange={setCity} />
            <ProvinceSelect
              value={province}
              onChange={setProvince}
              placeholder="Select your province"
              required
            />
            <Field label="Postal" value={postalCode} onChange={setPostalCode} />
            <Field label="Employer" value={employer} onChange={setEmployer} />
            <Field
              label="Occupation"
              value={occupation}
              onChange={setOccupation}
              className="sm:col-span-2"
            />
          </div>
          <label className="flex items-start gap-2 text-[11px] text-fg-muted">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 size-3.5 rounded border-border"
              required
            />
            I consent to a credit check for this lease application.
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep("quote")}
              className="h-10 flex-1 rounded-full border border-border text-sm text-fg-muted transition-colors hover:bg-surface"
            >
              Back
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-10 flex-[2] items-center justify-center gap-2 rounded-full bg-accent text-sm font-medium text-accent-fg transition-[transform,opacity] duration-[var(--motion-quick)] hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
            >
              {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
              Submit application
            </button>
          </div>
        </form>
      )}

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

function ProvinceSelect({
  value,
  onChange,
  placeholder,
  required,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  required?: boolean;
}) {
  return (
    <label className="block text-left">
      <span className="mb-0.5 block text-[10px] tracking-wide text-fg-subtle uppercase">Province</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        className="h-9 w-full rounded-full border border-border bg-surface px-3 text-sm text-fg outline-none transition-[border-color,box-shadow] focus:border-accent focus:ring-2 focus:ring-accent/20"
        aria-label="Province"
      >
        <option value="">{placeholder}</option>
        {LEASE_PROVINCES.map((p) => (
          <option key={p.code} value={p.code}>
            {p.label}
          </option>
        ))}
      </select>
    </label>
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
  onPhotosChange,
}: {
  photos: string[];
  loading: boolean;
  onOpen: (index: number) => void;
  onPhotosChange: (next: string[]) => void;
}) {
  function rejectPhoto(src: string) {
    onPhotosChange(photos.filter((p) => p !== src));
  }

  const count = photos.length;

  return (
    <div className="mb-3">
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

      {count === 0 && !loading ? (
        <p className="text-[12px] text-fg-subtle">No dealer photos available</p>
      ) : (
        <div
          className="-mx-0.5 flex gap-1.5 overflow-x-auto px-0.5 pb-1 [scrollbar-width:thin]"
          style={{ WebkitOverflowScrolling: "touch" }}
        >
          {photos.slice(0, 12).map((src, i) => (
            <button
              key={`${src}-${i}`}
              type="button"
              onClick={() => onOpen(i)}
              className="h-14 w-14 shrink-0 overflow-hidden rounded-[var(--radius-md)] border border-border/60 bg-white transition-[transform,box-shadow,border-color] hover:z-10 hover:scale-[1.04] hover:border-accent/50 hover:shadow-md sm:h-16 sm:w-16"
            >
              <img
                src={src}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover object-center"
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth > 0 && img.naturalWidth < MIN_GALLERY_WIDTH) {
                    rejectPhoto(src);
                  }
                }}
                onError={() => rejectPhoto(src)}
              />
            </button>
          ))}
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
        aria-label="Close"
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
            aria-label="Previous image"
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
            aria-label="Next image"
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
