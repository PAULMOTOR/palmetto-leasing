import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n/context";
import { isPhoneLineOpen } from "@/lib/leasing/contact";

export function FaqPage() {
  const { t, homePath } = useI18n();
  const items = [
    { q: t("faqQ1"), a: t("faqA1") },
    { q: t("faqQ2"), a: t("faqA2") },
    { q: t("faqQ3"), a: t("faqA3") },
    { q: t("faqQ4"), a: t("faqA4") },
    { q: t("faqQ5"), a: t("faqA5") },
    { q: t("faqQ6"), a: isPhoneLineOpen() ? t("faqA6") : t("faqA6Closed") },
  ];
  return (
    <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
      <p className="text-center text-[11px] tracking-[0.18em] text-fg-subtle uppercase">Palmetto</p>
      <h1 className="mt-2 text-center text-2xl font-medium tracking-tight text-fg">{t("faq")}</h1>
      <dl className="mt-10 space-y-4">
        {items.map((item) => (
          <div
            key={item.q}
            className="rounded-[var(--radius-xl)] border border-border bg-surface px-5 py-4 shadow-[var(--shadow-card)]"
          >
            <dt className="font-medium text-fg">{item.q}</dt>
            <dd className="mt-2 text-sm leading-relaxed text-fg-muted">{item.a}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-8 flex justify-center">
        <Link
          to={homePath}
          className="inline-flex h-11 items-center justify-center rounded-full bg-fg px-5 text-sm font-medium text-primary-fg"
        >
          {t("browseInventory")}
        </Link>
      </div>
    </div>
  );
}
