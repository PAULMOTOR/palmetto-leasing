import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { VehicleCard } from "@/lib/leasing/types";
import { LEASE_TERM_MONTHS, residualForTerm } from "@/lib/leasing/calc";
import { calculatePublicLease, PLUS_APPLICABLE_TAX } from "@/lib/leasing/public-quote";
import { publicTaxOnMonthly } from "@/lib/leasing/public-tax";
import {
  isLeaseProvince,
  normalizeShopperProvince,
  readShopperProvince,
  writeShopperProvince,
} from "@/lib/leasing/shopper-province";
import { submitLeaseQuote } from "@/lib/leasing/queries";
import { formatCad, formatCadExact } from "@/lib/utils";
import { ProvinceSelect } from "@/components/inventory/province-select";
import { QUOTE_DISCLOSURE } from "@/lib/leasing/legal";
import { UsdCadNote, usdCadPriceSuffix } from "@/components/inventory/usd-cad-note";
import { attributionForLead } from "@/lib/analytics/attribution";
import {
  trackApplyStart,
  trackApplySubmit,
  trackProvinceSelected,
  trackQuoteClose,
  trackQuoteOpen,
} from "@/lib/analytics/events";
import { enhancedConversionsAllowed } from "@/lib/analytics/conversions";
import { useConsent } from "@/lib/consent/context";

export function LeaseQuotePanel({ vehicle }: { vehicle: VehicleCard }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [province, setProvinceState] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{ leadId: string | number } | null>(null);

  const quote = useMemo(
    () => calculatePublicLease(vehicle.price_cents, { termMonths: LEASE_TERM_MONTHS }),
    [vehicle.price_cents],
  );
  const taxQuote = useMemo(
    () => publicTaxOnMonthly(quote.monthlyPaymentCents, vehicle.price_cents, province),
    [quote.monthlyPaymentCents, vehicle.price_cents, province],
  );
  const residualPct = Math.round(quote.residualRate * 100);
  const { consent: cookieConsent, region } = useConsent();
  const quoteOpenedAt = useRef(Date.now());

  useEffect(() => {
    const saved = readShopperProvince();
    if (saved) setProvinceState(saved);
  }, []);

  useEffect(() => {
    quoteOpenedAt.current = Date.now();
    trackQuoteOpen({
      vehicle_id: vehicle.id,
      slug: vehicle.slug,
      price: Math.round(vehicle.price_cents / 100),
      monthly: Math.round(quote.monthlyPaymentCents) / 100,
      province: province || undefined,
      tax_included: Boolean(taxQuote),
    });
    trackApplyStart();
    return () => {
      trackQuoteClose({
        vehicle_id: vehicle.id,
        slug: vehicle.slug,
        duration_ms: Date.now() - quoteOpenedAt.current,
        price: Math.round(vehicle.price_cents / 100),
        monthly: Math.round(quote.monthlyPaymentCents) / 100,
        province: province || undefined,
        tax_included: Boolean(taxQuote),
      });
    };
    // Open/close once per vehicle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle.id, vehicle.slug]);

  const setProvince = (code: string) => {
    const next = normalizeShopperProvince(code);
    setProvinceState(next);
    writeShopperProvince(next);
    if (next) trackProvinceSelected(next);
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const shopperProvince = normalizeShopperProvince(province);
    if (!isLeaseProvince(shopperProvince)) {
      toast.error("Select your province");
      return;
    }
    setSubmitting(true);
    try {
      const result = await submitLeaseQuote({
        data: {
          vehicleId: vehicle.id,
          customerName: name,
          customerEmail: email,
          customerPhone: phone,
          source: "lease_quote",
          application: { province: shopperProvince },
          attribution: attributionForLead() || undefined,
        },
      });
      setDone({ leadId: result.leadId });
      void trackApplySubmit({
        email,
        phone,
        name,
        transactionId: result.leadId,
        allowEnhancedConversions: enhancedConversionsAllowed({
          adsConsent: cookieConsent.ads,
          requiresConsent: region.requiresConsent,
          decided: cookieConsent.decided,
        }),
      });
      toast.success("Quote request sent", {
        description: `Reference #${result.leadId}`,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit quote");
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <div className="flex items-start gap-3 rounded-[var(--radius-xl)] border border-border bg-surface p-5">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
        <div>
          <p className="font-medium text-fg">Application received</p>
          <p className="mt-1 text-sm text-fg-muted">
            Reference <span className="font-mono text-fg">#{done.leadId}</span>. Our team will
            follow up shortly.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-[var(--radius-xl)] border border-border bg-surface p-5 shadow-[var(--shadow-card)]">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
        <div>
          <p className="text-[10px] tracking-[0.16em] text-fg-subtle uppercase">Est. monthly</p>
          <p className="font-display text-3xl font-semibold tabular-nums tracking-tight text-price">
            {formatCadExact(quote.monthlyPaymentCents)}
            <span className="ml-1 text-sm font-normal text-fg-muted">/mo</span>
          </p>
          {taxQuote ? (
            <>
              <p className="mt-1 text-xs text-fg-subtle">Before tax · {PLUS_APPLICABLE_TAX}</p>
              <p className="mt-1 text-xs tabular-nums text-fg-muted">
                Tax ({taxQuote.taxLabel}) {formatCadExact(taxQuote.monthlyTaxCents)}/mo
              </p>
              <p className="text-sm font-medium tabular-nums text-fg">
                {formatCadExact(taxQuote.monthlyAllInCents)}/mo with tax
              </p>
            </>
          ) : (
            <p className="mt-1 text-xs text-fg-subtle">{PLUS_APPLICABLE_TAX}</p>
          )}
          <div className="mt-2 max-w-xs">
            <ProvinceSelect
              value={province}
              onChange={setProvince}
              placeholder="Select your province to see tax"
              required
            />
          </div>
          <p className="mt-1 text-xs text-fg-subtle">
            {LEASE_TERM_MONTHS} mo · 20% down · {residualPct}% residual
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:text-sm">
          <Row label="Vehicle price" value={`${formatCad(quote.priceCents)}${usdCadPriceSuffix(vehicle)}`} />
          <Row label="Down (20%)" value={formatCad(quote.downPaymentCents)} />
          <Row label={`Residual (${residualPct}%)`} value={formatCad(quote.residualCents)} />
          <Row label="Cap cost" value={formatCad(quote.capCostCents)} />
        </dl>
      </div>

      <form onSubmit={onSubmit} className="space-y-3">
        <p className="text-xs text-fg-muted">
          Apply on this quote. Residual for {LEASE_TERM_MONTHS} mo is{" "}
          {(residualForTerm(LEASE_TERM_MONTHS) * 100).toFixed(0)}%.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Full name" value={name} onChange={setName} required />
          <Field label="Email" value={email} onChange={setEmail} type="email" required />
          <Field label="Phone" value={phone} onChange={setPhone} type="tel" />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-fg text-sm font-medium text-primary-fg transition-[transform,opacity] hover:opacity-90 active:scale-[0.98] disabled:opacity-50 sm:w-auto sm:px-8"
        >
          {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
          Apply with this quote
        </button>
        <p className="text-[11px] leading-snug text-fg-subtle">{QUOTE_DISCLOSURE}</p>
        <UsdCadNote vehicle={vehicle} />
      </form>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-fg-muted">{label}</dt>
      <dd className="text-right font-medium tabular-nums text-fg">{value}</dd>
    </>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
}) {
  return (
    <label className="block text-left">
      <span className="mb-1 block text-[10px] tracking-wide text-fg-subtle uppercase">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        className="h-10 w-full rounded-full border border-border bg-surface px-3 text-sm text-fg outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
      />
    </label>
  );
}
