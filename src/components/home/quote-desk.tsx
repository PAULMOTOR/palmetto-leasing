import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { offeredBy } from "@/lib/brand";
import {
  BASE_KM_PER_YEAR,
  LEASE_TERM_OPTIONS,
  MAX_DOWN_RATE,
  defaultDownRateForPrice,
  minDownRateForPrice,
  type QuoteSettings,
} from "@/lib/leasing/calc";
import { calculatePublicLease, PLUS_APPLICABLE_TAX, PUBLIC_APR_PCT } from "@/lib/leasing/public-quote";
import { publicTaxOnMonthly } from "@/lib/leasing/public-tax";
import {
  isLeaseProvince,
  normalizeShopperProvince,
  readShopperProvince,
  writeShopperProvince,
} from "@/lib/leasing/shopper-province";
import { ProvinceSelect } from "@/components/inventory/province-select";
import type { VehicleCard } from "@/lib/leasing/types";
import { vehicleDisplayTitle } from "@/lib/leasing/vehicle-label";
import { formatCad, formatCadExact, formatNumber, cn } from "@/lib/utils";

export function QuoteDesk({
  vehicles,
  quoteSettings,
  loading,
  tone = "light",
  selectedId,
  onSelectId,
}: {
  vehicles: VehicleCard[];
  quoteSettings: QuoteSettings;
  loading: boolean;
  tone?: "light" | "ink";
  selectedId?: string;
  onSelectId?: (id: string) => void;
}) {
  const [internalId, setInternalId] = useState<string>("");
  const vehicleId = selectedId ?? internalId;
  const setVehicleId = onSelectId ?? setInternalId;

  useEffect(() => {
    if (!vehicleId && vehicles[0]) setVehicleId(vehicles[0].id);
  }, [vehicleId, vehicles, setVehicleId]);

  const vehicle = vehicles.find((v) => v.id === vehicleId) || vehicles[0];
  const ink = tone === "ink";

  if (loading) {
    return (
      <div
        id="quote"
        className={cn(
          "flex min-h-[22rem] items-center justify-center rounded-[var(--radius-xl)] border",
          ink ? "border-white/10 bg-white/5 text-ivory/70" : "border-border bg-surface text-fg-muted",
        )}
      >
        <Loader2 className="size-6 animate-spin" />
      </div>
    );
  }

  if (!vehicle) {
    return (
      <div
        id="quote"
        className={cn(
          "rounded-[var(--radius-xl)] border px-6 py-12 text-center",
          ink ? "border-white/10 bg-white/5 text-ivory/80" : "border-border bg-surface text-fg-muted",
        )}
      >
        <p className="text-sm">No photographed listings are available to quote yet. Call and we will price a car with you.</p>
      </div>
    );
  }

  return (
    <QuoteDeskReady
      vehicle={vehicle}
      vehicles={vehicles}
      quoteSettings={quoteSettings}
      tone={tone}
      onSelectId={setVehicleId}
    />
  );
}

function QuoteDeskReady({
  vehicle,
  vehicles,
  quoteSettings,
  tone,
  onSelectId,
}: {
  vehicle: VehicleCard;
  vehicles: VehicleCard[];
  quoteSettings: QuoteSettings;
  tone: "light" | "ink";
  onSelectId: (id: string) => void;
}) {
  const ink = tone === "ink";
  const minDown = minDownRateForPrice(vehicle.price_cents);
  const [termMonths, setTermMonths] = useState(
    LEASE_TERM_OPTIONS.includes(quoteSettings.termMonths as (typeof LEASE_TERM_OPTIONS)[number])
      ? quoteSettings.termMonths
      : 37,
  );
  const [downRate, setDownRate] = useState(() =>
    Math.max(minDownRateForPrice(vehicle.price_cents), defaultDownRateForPrice(vehicle.price_cents)),
  );
  const [province, setProvinceState] = useState("");

  useEffect(() => {
    const floor = minDownRateForPrice(vehicle.price_cents);
    setDownRate(Math.max(floor, defaultDownRateForPrice(vehicle.price_cents)));
  }, [vehicle.id, vehicle.price_cents]);

  useEffect(() => {
    const saved = readShopperProvince();
    if (saved) setProvinceState(saved);
  }, []);

  const setProvince = (code: string) => {
    const next = normalizeShopperProvince(code);
    setProvinceState(next);
    writeShopperProvince(next);
  };

  const quote = useMemo(
    () =>
      calculatePublicLease(vehicle.price_cents, {
        ...quoteSettings,
        termMonths,
        downPaymentRate: downRate,
        kmPerYear: BASE_KM_PER_YEAR,
      }),
    [vehicle.price_cents, quoteSettings, termMonths, downRate],
  );
  const taxQuote = useMemo(
    () => publicTaxOnMonthly(quote.monthlyPaymentCents, vehicle.price_cents, province),
    [quote.monthlyPaymentCents, vehicle.price_cents, province],
  );

  const title = vehicleDisplayTitle(vehicle);

  return (
    <div
      id="quote"
      className={cn(
        "rounded-[var(--radius-xl)] border p-5 shadow-[var(--shadow-card)] sm:p-6",
        ink ? "border-white/10 bg-white/5 text-ivory" : "border-border bg-surface text-fg",
      )}
    >
      <p
        className={cn(
          "text-[11px] font-medium tracking-[0.18em] uppercase",
          ink ? "text-ivory/60" : "text-accent",
        )}
      >
        Live lease payment
      </p>
      <p className="mt-2 font-display text-4xl tracking-tight tabular-nums sm:text-5xl">
        {formatCadExact(quote.monthlyPaymentCents)}
        <span className={cn("ml-1 text-base font-sans font-normal", ink ? "text-ivory/70" : "text-fg-muted")}>
          /mo
        </span>
      </p>
      <p className={cn("mt-1 text-[12px]", ink ? "text-ivory/60" : "text-fg-subtle")}>
        {PLUS_APPLICABLE_TAX} · {PUBLIC_APR_PCT}% APR
      </p>
      {taxQuote ? (
        <p className={cn("mt-1 text-[13px] tabular-nums", ink ? "text-ivory/80" : "text-fg-muted")}>
          {formatCadExact(taxQuote.monthlyAllInCents)}/mo with tax ({taxQuote.taxLabel})
        </p>
      ) : null}

      <label className="mt-5 block">
        <span className={cn("mb-1 block text-[11px] tracking-wide uppercase", ink ? "text-ivory/60" : "text-fg-subtle")}>
          Vehicle
        </span>
        <select
          value={vehicle.id}
          onChange={(e) => onSelectId(e.target.value)}
          className={cn(
            "h-11 w-full rounded-full border px-3 text-sm outline-none",
            ink
              ? "border-white/15 bg-ink text-ivory"
              : "border-border bg-surface text-fg",
          )}
        >
          {vehicles.slice(0, 40).map((v) => (
            <option key={v.id} value={v.id}>
              {vehicleDisplayTitle(v)} · {offeredBy(v.dealer_name)}
            </option>
          ))}
        </select>
      </label>
      <p className={cn("mt-2 text-[12px]", ink ? "text-ivory/70" : "text-fg-muted")}>
        {title} · {offeredBy(vehicle.dealer_name)} · {formatCad(vehicle.price_cents)}
      </p>

      <div className="mt-4">
        <p className={cn("mb-1.5 text-[11px] tracking-wide uppercase", ink ? "text-ivory/60" : "text-fg-subtle")}>
          Term
        </p>
        <div className="flex flex-wrap gap-1.5">
          {LEASE_TERM_OPTIONS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTermMonths(t)}
              className={cn(
                "h-9 rounded-full border px-3 text-[12px] font-medium tabular-nums",
                termMonths === t
                  ? ink
                    ? "border-ivory bg-ivory text-ink"
                    : "border-fg bg-fg text-primary-fg"
                  : ink
                    ? "border-white/15 text-ivory/80"
                    : "border-border text-fg-muted",
              )}
            >
              {t} mo
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4">
        <div className="mb-1.5 flex items-center justify-between">
          <p className={cn("text-[11px] tracking-wide uppercase", ink ? "text-ivory/60" : "text-fg-subtle")}>
            Cash down
          </p>
          <p className="text-[13px] font-medium tabular-nums">{(downRate * 100).toFixed(0)}%</p>
        </div>
        <input
          type="range"
          min={Math.round(minDown * 100)}
          max={Math.round(MAX_DOWN_RATE * 100)}
          step={1}
          value={Math.round(downRate * 100)}
          onChange={(e) => setDownRate(Number(e.target.value) / 100)}
          className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-border accent-[var(--color-accent)]"
          aria-label="Down payment percent"
        />
        <p className={cn("mt-1.5 text-[12px] tabular-nums", ink ? "text-ivory/70" : "text-fg-muted")}>
          Down {formatCad(quote.downPaymentCents)} · Residual {formatCad(quote.residualCents)} ·{" "}
          {formatNumber(BASE_KM_PER_YEAR)} km/yr
        </p>
      </div>

      <div className="mt-4 max-w-xs">
        <ProvinceSelect
          value={province}
          onChange={setProvince}
          placeholder="Select your province to see tax"
        />
        {!isLeaseProvince(province) ? (
          <p className={cn("mt-1 text-[11px]", ink ? "text-ivory/55" : "text-fg-subtle")}>
            Province stays empty until you choose it.
          </p>
        ) : null}
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        <Link
          to="/vehicle/$slug"
          params={{ slug: vehicle.slug }}
          className={cn(
            "inline-flex h-11 items-center justify-center rounded-full px-5 text-sm font-medium",
            ink ? "bg-ivory text-ink" : "bg-primary text-primary-fg",
          )}
        >
          Open this quote
        </Link>
        <Link
          to="/inventory"
          className={cn(
            "inline-flex h-11 items-center justify-center rounded-full border px-5 text-sm font-medium",
            ink ? "border-white/20 text-ivory" : "border-border text-fg",
          )}
        >
          Browse marketplace
        </Link>
      </div>
    </div>
  );
}
