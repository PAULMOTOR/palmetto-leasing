import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n/context";

export function WhyLeasePage() {
  const { t, homePath, locale } = useI18n();
  const points = [
    { lead: t("whyLeaseLead1"), rest: t("whyLeaseRest1") },
    { lead: t("whyLeaseLead2"), rest: t("whyLeaseRest2") },
    { lead: t("whyLeaseLead3"), rest: t("whyLeaseRest3") },
  ];
  return (
    <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
      <p className="text-center text-[11px] tracking-[0.18em] text-fg-subtle uppercase">Palmetto</p>
      <h1 className="mt-2 text-center text-2xl font-medium tracking-tight text-fg sm:text-3xl">
        {t("whyLeaseTitle")}
      </h1>
      <ul className="mt-10 space-y-5">
        {points.map((p) => (
          <li
            key={p.lead}
            className="rounded-[var(--radius-xl)] border border-border bg-surface px-5 py-4 shadow-[var(--shadow-card)]"
          >
            <p className="text-sm leading-relaxed text-fg-muted">
              <span className="font-medium text-fg">{p.lead}</span> {p.rest}
            </p>
          </li>
        ))}
      </ul>
      {locale === "en" ? (
        <p className="mt-8 text-center text-sm leading-relaxed text-fg-muted">
          For collector cars, see{" "}
          <Link to="/collector-car-leasing" className="font-medium text-fg underline-offset-2 hover:underline">
            leasing and keeping capital free
          </Link>
          .
        </p>
      ) : null}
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
