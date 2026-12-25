import { InventoryPage } from "@/components/inventory/inventory-page";
import { parseInventorySearch } from "@/lib/leasing/inventory-search";
import { CONTACT, telHref } from "@/lib/leasing/contact";
import { useI18n } from "@/lib/i18n/context";
import {
  HERITAGE_CHARTER_SRC,
  HERITAGE_FAMILY_SRC,
  heritageText,
} from "@/lib/i18n/heritage-copy";

export function HeritagePage({ hasFamilyPhoto = false }: { hasFamilyPhoto?: boolean }) {
  const { locale } = useI18n();
  const gridPath = locale === "fr" ? "/fr/lp/heritage" : "/lp/heritage";

  return (
    <div>
      <section className="mx-auto grid max-w-[1120px] items-center gap-6 px-4 pt-6 pb-6 sm:px-6 md:grid-cols-2 md:gap-10 md:pt-10 md:pb-8">
        {hasFamilyPhoto ? (
          <figure className="mx-auto w-full max-w-[28rem] md:max-w-none">
            <img
              src={HERITAGE_FAMILY_SRC}
              alt={heritageText(locale, "familyAlt")}
              className="aspect-square w-full rounded-[var(--radius-lg)] object-cover shadow-[var(--shadow-card)]"
              width={1024}
              height={1024}
              decoding="async"
            />
            <figcaption className="mt-3 text-center text-sm text-fg-muted md:text-left">
              {heritageText(locale, "familyCaption")}
            </figcaption>
          </figure>
        ) : null}
        <div className="min-w-0">
          <p className="text-[11px] font-medium tracking-[0.22em] text-palmetto uppercase">
            {heritageText(locale, "kicker")}
          </p>
          <h1 className="mt-2 font-display text-4xl font-medium tracking-tight text-fg sm:text-5xl sm:leading-[1.05]">
            {heritageText(locale, "hero")}
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-fg-muted sm:text-base">
            {heritageText(locale, "heroLead")}
          </p>
          <HeritageCtas />
          <p className="mt-3 text-[11px] tracking-[0.14em] text-fg-subtle uppercase">
            {heritageText(locale, "poweredBy")}
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-[920px] px-4 pb-8 sm:px-6">
        <figure>
          <div className="heritage-frame">
            <div className="heritage-mat">
              <img
                src={HERITAGE_CHARTER_SRC}
                alt={heritageText(locale, "charterAlt")}
                className="aspect-[2.15/1] max-h-64 w-full object-cover object-[center_34%] sm:max-h-72"
                width={1600}
                height={744}
                decoding="async"
              />
            </div>
          </div>
          <figcaption className="heritage-plaque mt-3 px-5 py-4 text-center sm:px-7">
            <p className="heritage-plaque-label text-[11px]">
              {heritageText(locale, "charterPlaque")}
            </p>
            <blockquote className="mt-2 font-display text-base leading-snug sm:text-lg">
              {heritageText(locale, "charterQuoteDisplay")}
            </blockquote>
            {heritageText(locale, "charterTranslationNote") ? (
              <p className="heritage-plaque-note mt-2 text-[10px] tracking-[0.08em]">
                {heritageText(locale, "charterTranslationNote")}
              </p>
            ) : null}
          </figcaption>
        </figure>
      </section>

      <p className="mx-auto max-w-[1280px] px-4 text-[11px] tracking-[0.18em] text-fg-subtle uppercase sm:px-6">
        {heritageText(locale, "featured")}
      </p>
      <InventoryPage landing="heritage" gridPathname={gridPath} />

      <section className="mx-auto max-w-[1120px] px-4 pt-2 pb-8 sm:px-6">
        <ul className="grid gap-2 sm:grid-cols-3">
          {(["chipFamily", "chipGolden", "chipSecure"] as const).map((key) => (
            <li
              key={key}
              className="rounded-full border border-border bg-surface px-4 py-2.5 text-center text-sm text-fg"
            >
              {heritageText(locale, key)}
            </li>
          ))}
        </ul>
        <details className="mt-4 rounded-[var(--radius-lg)] border border-border bg-surface px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium text-fg">
            {heritageText(locale, "storyToggle")}
          </summary>
          <div className="mt-3 space-y-3 text-sm leading-relaxed text-fg-muted">
            <p>{heritageText(locale, "storyBody")}</p>
            <p>
              {heritageText(locale, "charterKicker")}. {heritageText(locale, "charterQuoteDisplay")}
            </p>
            <p>{heritageText(locale, "generationsBody")}</p>
            <p>{heritageText(locale, "valuesBody")}</p>
            <p>{heritageText(locale, "secureBody")}</p>
          </div>
        </details>
        <p className="mt-5 text-center text-[12px] leading-relaxed text-fg-subtle">
          {heritageText(locale, "address")}
        </p>
        <p className="mt-2 text-center text-[12px] leading-relaxed text-fg-subtle">
          {heritageText(locale, "disclosure")}
        </p>
      </section>
    </div>
  );
}

function HeritageCtas() {
  const { locale } = useI18n();
  return (
    <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center">
      <a
        href="#inventory-grid"
        className="inline-flex h-11 min-w-[11rem] items-center justify-center rounded-full bg-fg px-5 text-sm font-medium text-primary-fg"
      >
        {heritageText(locale, "apply")}
      </a>
      <a
        href={telHref()}
        className="inline-flex h-11 min-w-[11rem] items-center justify-center rounded-full border border-border bg-surface px-5 text-sm font-medium text-fg"
      >
        {heritageText(locale, "call")} {CONTACT.phoneDisplay}
      </a>
    </div>
  );
}

export const heritageSearch = parseInventorySearch;
