import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CONTACT, isPhoneLineOpen, telHref } from "@/lib/leasing/contact";
import { LEASE_PROVINCES } from "@/lib/leasing/tax";
import { pagePath } from "@/lib/i18n/paths";
import { useI18n } from "@/lib/i18n/context";
import { newExoticHero, newExoticText } from "@/lib/i18n/new-exotic-copy";
import {
  LEASE_USES,
  NEW_EXOTIC_BRANDS,
  QUOTE_TERMS,
  QUOTE_TIMELINES,
  brandFromLocation,
  brandName,
  type NewExoticBrandSlug,
  type NewExoticSearch,
} from "@/lib/leasing/new-exotic";
import { submitNewExoticQuote } from "@/lib/leasing/new-exotic-quote";
import { attributionForLead } from "@/lib/analytics/attribution";
import { trackQuoteOpen, trackQuoteRequestSubmit } from "@/lib/analytics/events";
import { enhancedConversionsAllowed } from "@/lib/analytics/conversions";
import { useConsent } from "@/lib/consent/context";
import { NewExoticGrid } from "@/components/shopper/new-exotic-grid";
import { NEW_EXOTIC_MODELS } from "@/lib/leasing/new-exotic-inventory";
import type { NewExoticLandingPayload } from "@/lib/leasing/queries";
import { DEFAULT_QUOTE_SETTINGS } from "@/lib/leasing/calc";

const fieldClass =
  "h-11 w-full rounded-full border border-border bg-surface px-4 text-sm text-fg outline-none transition-[border-color,box-shadow] focus:border-accent focus:ring-2 focus:ring-accent/20";
const labelClass = "mb-1 block text-[11px] tracking-[0.14em] text-fg-subtle uppercase";

export function NewExoticPage({
  search,
  landing,
}: {
  search: NewExoticSearch;
  landing?: NewExoticLandingPayload | null;
}) {
  const { locale, formatCad } = useI18n();
  const [hashBrand, setHashBrand] = useState<NewExoticBrandSlug | "">("");
  const brand = brandFromLocation({ search, hash: hashBrand }) || landing?.brand || "";
  const phoneOpen = isPhoneLineOpen();
  const classic = search.layout === "classic";
  const showInventory = !classic && Boolean(landing?.hero && landing.count > 0);

  useEffect(() => {
    const readHash = () => setHashBrand(brandFromLocation({ hash: window.location.hash }));
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, []);

  if (showInventory && landing?.hero) {
    const hero = landing.hero;
    const stockBrand = (brand || landing.brand || "") as NewExoticBrandSlug | "";
    return (
      <div>
        <section className="mx-auto max-w-[920px] px-4 pt-6 pb-4 text-center sm:px-6 sm:pt-10">
          <img
            src={hero.thumbnail_url}
            alt={`${hero.year} ${hero.make} ${hero.model}`}
            className="mx-auto aspect-[4/3] w-full max-w-[640px] rounded-[var(--radius-xl)] object-cover"
          />
          <h1 className="mt-5 font-display text-3xl font-medium tracking-tight text-fg sm:text-5xl sm:leading-[1.08]">
            {newExoticHero(locale, stockBrand)}
          </h1>
          {landing.fromMonthlyCents > 0 ? (
            <p className="mt-3 text-sm text-fg-muted sm:text-base">
              {newExoticText(locale, "fromMonthly", {
                price: formatCad(landing.fromMonthlyCents),
                n: landing.count,
              })}
            </p>
          ) : null}
          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <a
              href="#new-stock"
              className="inline-flex h-12 min-w-[12rem] items-center justify-center rounded-full bg-fg px-6 text-sm font-medium text-primary-fg"
            >
              {stockBrand
                ? newExoticText(locale, "seeInStock", { brand: brandName(stockBrand) })
                : newExoticText(locale, "seeInStock", { brand: locale === "fr" ? "voitures" : "cars" })}
            </a>
            <a
              href="#quote-form"
              className="inline-flex h-12 min-w-[12rem] items-center justify-center rounded-full border border-border bg-surface px-6 text-sm font-medium text-fg"
            >
              {newExoticText(locale, "requestQuote")}
            </a>
          </div>
          <p className="mx-auto mt-4 max-w-2xl text-[12px] leading-relaxed text-fg-subtle">
            {newExoticText(locale, "trustLine")}
          </p>
        </section>

        <NewExoticGrid vehicles={landing.cars} quoteSettings={landing.quoteSettings || DEFAULT_QUOTE_SETTINGS} />

        <QuoteForm
          brand={stockBrand}
          search={search}
          modelHint={landing.model}
          specificTitle
        />

        <nav className="mx-auto max-w-[920px] px-4 pb-12 text-center sm:px-6" aria-label={newExoticText(locale, "otherMarques")}>
          <p className="text-[11px] tracking-[0.16em] text-fg-subtle uppercase">{newExoticText(locale, "otherMarques")}</p>
          <ul className="mt-3 flex flex-wrap justify-center gap-2">
            {NEW_EXOTIC_BRANDS.filter((item) => item.slug !== stockBrand).map((item) => (
              <li key={item.slug}>
                <a
                  href={`?brand=${item.slug}${search.layout === "classic" ? "&layout=classic" : ""}`}
                  className="inline-flex h-10 items-center rounded-full border border-border bg-surface px-4 text-sm text-fg"
                >
                  {item.name}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    );
  }

  return (
    <div>
      <section className="mx-auto max-w-[920px] px-4 pt-10 pb-8 text-center sm:px-6 sm:pt-14">
        <p className="text-[11px] font-medium tracking-[0.22em] text-palmetto uppercase">
          {newExoticText(locale, "kicker")}
        </p>
        <h1 className="mt-4 font-display text-3xl font-medium tracking-tight text-fg sm:text-5xl sm:leading-[1.08]">
          {newExoticHero(locale, brand)}
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-fg-muted sm:text-lg">
          {newExoticText(locale, "lead")}
        </p>
        <ul className="mx-auto mt-6 flex max-w-2xl flex-wrap justify-center gap-2">
          {(
            [
              "pointTerms",
              "pointOpenEnd",
              "pointDealer",
              "pointUse",
              "pointReview",
            ] as const
          ).map((key) => (
            <li
              key={key}
              className="rounded-full border border-border bg-surface px-3.5 py-2 text-sm text-fg"
            >
              {newExoticText(locale, key)}
            </li>
          ))}
        </ul>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a
            href="#quote-form"
            className="inline-flex h-12 min-w-[12rem] items-center justify-center rounded-full bg-fg px-6 text-sm font-medium text-primary-fg"
          >
            {newExoticText(locale, "requestQuote")}
          </a>
          {phoneOpen ? (
            <a
              href={telHref()}
              className="inline-flex h-12 min-w-[12rem] items-center justify-center rounded-full border border-border bg-surface px-6 text-sm font-medium text-fg"
            >
              {newExoticText(locale, "call")} {CONTACT.phoneDisplay}
            </a>
          ) : null}
        </div>
        <nav className="mt-8" aria-label={newExoticText(locale, "brandsNav")}>
          <ul className="flex flex-wrap justify-center gap-2">
            {NEW_EXOTIC_BRANDS.map((item) => (
              <li key={item.slug} id={item.slug}>
                <a
                  href={`#${item.slug}`}
                  className={`inline-flex h-10 items-center rounded-full border px-4 text-sm ${
                    brand === item.slug
                      ? "border-fg bg-fg text-primary-fg"
                      : "border-border bg-surface text-fg"
                  }`}
                >
                  {item.name}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </section>

      <QuoteForm brand={brand} search={search} modelHint={landing?.model || ""} />

      <section className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <h2 className="text-center text-xl font-medium tracking-tight text-fg">
          {newExoticText(locale, "faqTitle")}
        </h2>
        <dl className="mt-8 space-y-4">
          {(
            [
              ["faqAnyDealerQ", "faqAnyDealerA"],
              ["faqOpenEndQ", "faqOpenEndA"],
              ["faqBusinessQ", "faqBusinessA"],
              ["faqEndQ", "faqEndA"],
            ] as const
          ).map(([q, a]) => (
            <div
              key={q}
              className="rounded-[var(--radius-xl)] border border-border bg-surface px-5 py-4 shadow-[var(--shadow-card)]"
            >
              <dt className="font-medium text-fg">{newExoticText(locale, q)}</dt>
              <dd className="mt-2 text-sm leading-relaxed text-fg-muted">{newExoticText(locale, a)}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-8 text-center text-[12px] leading-relaxed text-fg-subtle">
          {newExoticText(locale, "disclosure")}
        </p>
      </section>
    </div>
  );
}

function QuoteForm({
  brand,
  search,
  modelHint = "",
  specificTitle = false,
}: {
  brand: NewExoticBrandSlug | "";
  search: NewExoticSearch;
  modelHint?: string;
  specificTitle?: boolean;
}) {
  const { locale } = useI18n();
  const { consent: cookieConsent, region } = useConsent();
  const started = useRef(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    brand: brand || "",
    modelTrim: modelHint || "",
    allocationStatus: "",
    dealerName: "",
    termMonths: "36",
    kmPerYear: "12000",
    downPayment: "",
    leaseUse: "",
    province: "",
    timeline: "",
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    lookingFor: "",
    consentContact: false,
  });

  useEffect(() => {
    if (brand) setForm((prev) => ({ ...prev, brand }));
  }, [brand]);

  useEffect(() => {
    if (modelHint) setForm((prev) => ({ ...prev, modelTrim: prev.modelTrim || modelHint }));
  }, [modelHint]);

  const privacyHref = pagePath("privacy", locale);
  const brandParam = search.brand || brand || "";

  const markStart = () => {
    if (started.current) return;
    started.current = true;
    trackQuoteOpen({ brand: form.brand || brandParam || "unspecified", language: locale });
  };

  const setField = (name: keyof typeof form, value: string | boolean) => {
    markStart();
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const allocationOptions = useMemo(
    () =>
      [
        ["allocation", "allocationHave"],
        ["ordering", "allocationOrdering"],
        ["looking", "allocationLooking"],
      ] as const,
    [],
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    markStart();
    setError("");
    setSubmitting(true);
    try {
      const result = await submitNewExoticQuote({
        data: {
          brand: form.brand,
          brandParam,
          modelTrim: form.modelTrim,
          allocationStatus: form.allocationStatus,
          dealerName: form.dealerName,
          termMonths: Number(form.termMonths),
          kmPerYear: Number(form.kmPerYear),
          downPayment: form.downPayment,
          leaseUse: form.leaseUse,
          province: form.province,
          timeline: form.timeline,
          firstName: form.firstName,
          lastName: form.lastName,
          email: form.email,
          phone: form.phone,
          lookingFor: form.lookingFor,
          consentContact: form.consentContact,
          language: locale,
          attribution: attributionForLead() || undefined,
        },
      });
      setDone(true);
      void trackQuoteRequestSubmit({
        email: form.email,
        phone: form.phone,
        name: `${form.firstName} ${form.lastName}`.trim(),
        brand: form.brand,
        language: locale,
        transactionId: result.id,
        allowEnhancedConversions: enhancedConversionsAllowed({
          adsConsent: cookieConsent.ads,
          requiresConsent: region.requiresConsent,
          decided: cookieConsent.decided,
        }),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : newExoticText(locale, "submit"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section id="quote-form" className="mx-auto max-w-2xl px-4 pb-6 sm:px-6">
      <div className="rounded-[var(--radius-xl)] border border-border bg-surface px-5 py-6 shadow-[var(--shadow-card)] sm:px-8 sm:py-8">
        <h2 className="text-xl font-medium tracking-tight text-fg">
          {newExoticText(locale, specificTitle ? "formTitleSpecific" : "formTitle")}
        </h2>
        {specificTitle && brand ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {NEW_EXOTIC_MODELS[brand].map((model) => (
              <button
                key={model}
                type="button"
                onClick={() => setField("modelTrim", model)}
                className={`inline-flex h-9 items-center rounded-full border px-3 text-sm ${
                  form.modelTrim === model ? "border-fg bg-fg text-primary-fg" : "border-border bg-surface text-fg"
                }`}
              >
                {model}
              </button>
            ))}
          </div>
        ) : null}
        <p className="mt-2 text-sm leading-relaxed text-fg-muted">{newExoticText(locale, "formLead")}</p>
        <p className="mt-2 text-sm leading-relaxed text-fg-muted">{newExoticText(locale, "applyOnline")}</p>

        {done ? (
          <p className="mt-6 rounded-[var(--radius-lg)] border border-border bg-surface-2 px-4 py-4 text-sm text-fg">
            {newExoticText(locale, "success")}
          </p>
        ) : (
          <form className="mt-6 grid gap-4 sm:grid-cols-2" onSubmit={onSubmit} onFocus={markStart} noValidate>
            <label className="block sm:col-span-2">
              <span className={labelClass}>{newExoticText(locale, "brand")}</span>
              <select
                className={fieldClass}
                value={form.brand}
                onChange={(e) => setField("brand", e.target.value)}
                required
              >
                <option value="">{newExoticText(locale, "selectBrand")}</option>
                {NEW_EXOTIC_BRANDS.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name}
                  </option>
                ))}
                <option value="other">{newExoticText(locale, "brandOther")}</option>
              </select>
            </label>

            <label className="block sm:col-span-2">
              <span className={labelClass}>{newExoticText(locale, "modelTrim")}</span>
              <input
                className={fieldClass}
                value={form.modelTrim}
                onChange={(e) => setField("modelTrim", e.target.value)}
                required
              />
            </label>

            <label className="block">
              <span className={labelClass}>{newExoticText(locale, "allocation")}</span>
              <select
                className={fieldClass}
                value={form.allocationStatus}
                onChange={(e) => setField("allocationStatus", e.target.value)}
                required
              >
                <option value="">{newExoticText(locale, "allocation")}</option>
                {allocationOptions.map(([value, key]) => (
                  <option key={value} value={value}>
                    {newExoticText(locale, key)}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className={labelClass}>{newExoticText(locale, "dealer")}</span>
              <input
                className={fieldClass}
                value={form.dealerName}
                onChange={(e) => setField("dealerName", e.target.value)}
              />
            </label>

            <label className="block">
              <span className={labelClass}>{newExoticText(locale, "term")}</span>
              <select
                className={fieldClass}
                value={form.termMonths}
                onChange={(e) => setField("termMonths", e.target.value)}
                required
              >
                {QUOTE_TERMS.map((term) => (
                  <option key={term} value={term}>
                    {newExoticText(locale, "termMonths", { n: term })}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className={labelClass}>{newExoticText(locale, "kmPerYear")}</span>
              <input
                className={fieldClass}
                inputMode="numeric"
                value={form.kmPerYear}
                onChange={(e) => setField("kmPerYear", e.target.value)}
                required
              />
            </label>

            <label className="block">
              <span className={labelClass}>{newExoticText(locale, "downPayment")}</span>
              <input
                className={fieldClass}
                value={form.downPayment}
                onChange={(e) => setField("downPayment", e.target.value)}
                required
              />
            </label>

            <label className="block">
              <span className={labelClass}>{newExoticText(locale, "leaseUse")}</span>
              <select
                className={fieldClass}
                value={form.leaseUse}
                onChange={(e) => setField("leaseUse", e.target.value)}
                required
              >
                <option value="">{newExoticText(locale, "leaseUse")}</option>
                {LEASE_USES.map((use) => (
                  <option key={use} value={use}>
                    {newExoticText(locale, use)}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className={labelClass}>{newExoticText(locale, "province")}</span>
              <select
                className={fieldClass}
                value={form.province}
                onChange={(e) => setField("province", e.target.value)}
                required
              >
                <option value="">{newExoticText(locale, "selectProvince")}</option>
                {LEASE_PROVINCES.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.code === "QC" && locale === "fr" ? "Québec" : p.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className={labelClass}>{newExoticText(locale, "timeline")}</span>
              <select
                className={fieldClass}
                value={form.timeline}
                onChange={(e) => setField("timeline", e.target.value)}
                required
              >
                <option value="">{newExoticText(locale, "timeline")}</option>
                {QUOTE_TIMELINES.map((item) => (
                  <option key={item} value={item}>
                    {newExoticText(
                      locale,
                      item === "now"
                        ? "timelineNow"
                        : item === "1-3"
                          ? "timeline13"
                          : item === "3-6"
                            ? "timeline36"
                            : "timelineLater",
                    )}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className={labelClass}>{newExoticText(locale, "firstName")}</span>
              <input
                className={fieldClass}
                autoComplete="given-name"
                value={form.firstName}
                onChange={(e) => setField("firstName", e.target.value)}
                required
              />
            </label>

            <label className="block">
              <span className={labelClass}>{newExoticText(locale, "lastName")}</span>
              <input
                className={fieldClass}
                autoComplete="family-name"
                value={form.lastName}
                onChange={(e) => setField("lastName", e.target.value)}
                required
              />
            </label>

            <label className="block">
              <span className={labelClass}>{newExoticText(locale, "email")}</span>
              <input
                className={fieldClass}
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={(e) => setField("email", e.target.value)}
                required
              />
            </label>

            <label className="block">
              <span className={labelClass}>{newExoticText(locale, "phone")}</span>
              <input
                className={fieldClass}
                type="tel"
                autoComplete="tel"
                value={form.phone}
                onChange={(e) => setField("phone", e.target.value)}
                required
              />
            </label>

            <label className="block sm:col-span-2">
              <span className={labelClass}>
                {newExoticText(locale, "lookingFor")}{" "}
                <span className="normal-case tracking-normal text-fg-subtle">
                  ({newExoticText(locale, "lookingForOptional")})
                </span>
              </span>
              <textarea
                className="min-h-28 w-full rounded-[var(--radius-lg)] border border-border bg-surface px-4 py-3 text-sm text-fg outline-none transition-[border-color,box-shadow] focus:border-accent focus:ring-2 focus:ring-accent/20"
                value={form.lookingFor}
                onChange={(e) => setField("lookingFor", e.target.value)}
              />
            </label>

            <label className="flex items-start gap-3 sm:col-span-2">
              <input
                type="checkbox"
                className="mt-1 size-4 accent-fg"
                checked={form.consentContact}
                onChange={(e) => setField("consentContact", e.target.checked)}
                required
              />
              <span className="text-sm leading-relaxed text-fg-muted">
                {newExoticText(locale, "consent")}{" "}
                <Link to={privacyHref} className="text-fg underline-offset-2 hover:underline">
                  {newExoticText(locale, "privacy")}
                </Link>
              </span>
            </label>

            {error ? <p className="text-sm text-danger sm:col-span-2">{error}</p> : null}

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-12 w-full items-center justify-center rounded-full bg-fg px-6 text-sm font-medium text-primary-fg disabled:opacity-60"
              >
                {submitting ? newExoticText(locale, "sending") : newExoticText(locale, "submit")}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
