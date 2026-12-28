import { useEffect, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { ProvinceSelect } from "@/components/inventory/province-select";
import { submitQuoteEmail } from "@/lib/leasing/quote-email.functions";
import { isLeaseProvince, normalizeShopperProvince } from "@/lib/leasing/shopper-province";
import { attributionForLead } from "@/lib/analytics/attribution";
import { trackSaveQuote, trackSaveQuoteOpen } from "@/lib/analytics/events";
import { useI18n } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

export function EmailQuoteForm({
  vehicleId,
  vehicleSlug,
  termMonths,
  downPaymentRate,
  kmPerYear,
  province,
  onProvince,
  onBack,
  onDone,
}: {
  vehicleId: string;
  vehicleSlug: string;
  termMonths: number;
  downPaymentRate: number;
  kmPerYear: number;
  province: string;
  onProvince: (code: string) => void;
  onBack: () => void;
  onDone: (emailed: boolean) => void;
}) {
  const { t, locale } = useI18n();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    trackSaveQuoteOpen({ slug: vehicleSlug, vehicle_id: vehicleId });
  }, [vehicleId, vehicleSlug]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const first = firstName.trim();
    const last = lastName.trim();
    if (!first || !last) {
      toast.error(t("emailQuoteNameRequired"));
      return;
    }
    if (!isLeaseProvince(normalizeShopperProvince(province))) {
      toast.error(t("selectProvince"));
      return;
    }
    if (!consent) {
      toast.error(t("emailQuoteConsentRequired"));
      return;
    }
    setSubmitting(true);
    try {
      const result = await submitQuoteEmail({
        data: {
          vehicleId,
          firstName: first,
          lastName: last,
          email: email.trim(),
          phone: phone.trim() || undefined,
          consentContact: consent,
          province: normalizeShopperProvince(province),
          termMonths,
          downPaymentRate,
          kmPerYear,
          language: locale,
          pageUrl: typeof window !== "undefined" ? window.location.href : "",
          attribution: attributionForLead() || undefined,
        },
      });
      trackSaveQuote({
        slug: vehicleSlug,
        vehicle_id: vehicleId,
        term: termMonths,
        down: Math.round(downPaymentRate * 100),
        km: kmPerYear,
        province: normalizeShopperProvince(province) || undefined,
      });
      toast.success(result.emailed ? t("emailQuoteSent") : t("emailQuoteSaved"), {
        description: result.emailed ? t("emailQuoteSentBody") : t("emailQuoteSavedBody"),
      });
      onDone(result.emailed);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("couldNotSubmit"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-2.5" data-email-quote-form="">
      <p className="text-[12px] font-medium text-fg">{t("emailQuote")}</p>
      <p className="text-[11px] text-fg-muted">{t("emailQuoteHint")}</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Field label={t("firstName")} value={firstName} onChange={setFirstName} required />
        <Field label={t("lastName")} value={lastName} onChange={setLastName} required />
        <Field label={t("email")} value={email} onChange={setEmail} type="email" required />
        <Field label={t("phoneOptional")} value={phone} onChange={setPhone} type="tel" />
        <ProvinceSelect
          value={province}
          onChange={onProvince}
          placeholder={t("selectProvince")}
          required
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
        {t("emailQuoteConsent")}
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onBack}
          className="h-10 flex-1 rounded-full border border-border text-sm text-fg-muted transition-colors hover:bg-surface"
        >
          {t("back")}
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex h-10 flex-[2] items-center justify-center gap-2 rounded-full bg-fg text-sm font-medium text-primary-fg transition-[transform,opacity] duration-[var(--motion-quick)] hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
        >
          {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
          {t("emailQuoteSubmit")}
        </button>
      </div>
    </form>
  );
}

export function EmailQuoteDone({ emailed }: { emailed: boolean }) {
  const { t } = useI18n();
  return (
    <div className="flex items-start gap-2 rounded-[var(--radius-lg)] bg-surface p-3 text-sm" data-email-quote-done="">
      <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
      <div>
        <p className="font-medium">{emailed ? t("emailQuoteSent") : t("emailQuoteSaved")}</p>
        <p className="mt-0.5 text-xs text-fg-muted">{emailed ? t("emailQuoteSentBody") : t("emailQuoteSavedBody")}</p>
      </div>
    </div>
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
    <label className={cn("block text-left")}>
      <span className="mb-0.5 block text-[10px] tracking-wide text-fg-subtle uppercase">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        className="h-9 w-full rounded-full border border-border bg-surface px-3 text-sm text-fg outline-none transition-[border-color,box-shadow] focus:border-accent focus:ring-2 focus:ring-accent/20"
      />
    </label>
  );
}
