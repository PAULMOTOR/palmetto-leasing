import { InventoryPage } from "@/components/inventory/inventory-page";
import { parseInventorySearch } from "@/lib/leasing/inventory-search";
import { CONTACT, isPhoneLineOpen, telHref, whatsappHref } from "@/lib/leasing/contact";
import { HERITAGE_LINE, POWERED_BY_LINE } from "@/lib/brand";
import { useI18n } from "@/lib/i18n/context";
import { HERITAGE_CHARTER_SRC, heritageText } from "@/lib/i18n/heritage-copy";

export function HeritagePage() {
  const { locale } = useI18n();
  const gridPath = locale === "fr" ? "/fr/lp/heritage" : "/lp/heritage";
  return (
    <div>
      <section className="mx-auto max-w-3xl px-4 pt-14 pb-10 text-center sm:px-6 sm:pt-20">
        <p className="text-[11px] font-medium tracking-[0.22em] text-palmetto uppercase">
          {heritageText(locale, "kicker")}
        </p>
        <h1 className="mt-4 font-display text-4xl font-medium tracking-tight text-fg sm:text-6xl sm:leading-[1.05]">
          {heritageText(locale, "hero")}
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-fg-muted sm:text-lg">
          {heritageText(locale, "heroLead")}
        </p>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-fg">
          {heritageText(locale, "positioning")}
        </p>
        <p className="mt-6 text-base text-fg sm:text-lg">
          {locale === "fr" ? heritageText(locale, "dealerLine") : HERITAGE_LINE}
        </p>
        <p className="mt-2 text-[12px] tracking-[0.14em] text-fg-subtle uppercase">
          {locale === "fr" ? heritageText(locale, "poweredBy") : POWERED_BY_LINE}
        </p>
        <HeritageCtas />
      </section>

      <section className="mx-auto max-w-3xl px-4 pb-6 sm:px-6">
        <Story title={heritageText(locale, "storyTitle")} body={heritageText(locale, "storyBody")} />
      </section>

      <section className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <figure className="overflow-hidden rounded-[var(--radius-xl)] border border-border bg-surface shadow-[var(--shadow-card)]">
          <img
            src={HERITAGE_CHARTER_SRC}
            alt={heritageText(locale, "charterAlt")}
            className="h-auto w-full object-cover"
            width={1600}
            height={1119}
          />
          <figcaption className="px-5 py-5 text-center sm:px-8">
            <p className="text-[11px] tracking-[0.18em] text-fg-subtle uppercase">
              {heritageText(locale, "charterKicker")}
            </p>
            <blockquote className="mt-3 font-display text-xl leading-snug text-fg sm:text-2xl">
              “{heritageText(locale, "charterQuote")}”
            </blockquote>
            <p className="mt-3 text-sm leading-relaxed text-fg-muted">{heritageText(locale, "charterNote")}</p>
            <p className="mt-2 text-[11px] text-fg-subtle">{heritageText(locale, "charterSource")}</p>
          </figcaption>
        </figure>
      </section>

      <section className="mx-auto grid max-w-3xl gap-4 px-4 py-6 sm:px-6">
        <Story title={heritageText(locale, "generationsTitle")} body={heritageText(locale, "generationsBody")} />
        <p className="px-1 text-center text-sm leading-relaxed text-fg-muted">
          {heritageText(locale, "palmettoNote")}
        </p>
        <Story title={heritageText(locale, "valuesTitle")} body={heritageText(locale, "valuesBody")} />
        <Story title={heritageText(locale, "secureTitle")} body={heritageText(locale, "secureBody")} />
      </section>

      <section className="mx-auto max-w-3xl px-4 pt-4 pb-8 text-center sm:px-6">
        <HeritageCtas />
        <p className="mt-6 text-[12px] leading-relaxed text-fg-subtle">
          {isPhoneLineOpen()
            ? heritageText(locale, "address")
            : heritageText(locale, "address").replace(/\s·\s\(514\) 767-0126$/, "")}
        </p>
        <p className="mt-2 text-[12px] leading-relaxed text-fg-subtle">{heritageText(locale, "disclosure")}</p>
      </section>

      <p className="mx-auto max-w-[1280px] px-4 text-[11px] tracking-[0.18em] text-fg-subtle uppercase sm:px-6">
        {heritageText(locale, "featured")}
      </p>
      <InventoryPage landing="heritage" gridPathname={gridPath} />
    </div>
  );
}

function HeritageCtas() {
  const { locale } = useI18n();
  const wa = whatsappHref();
  const phoneOpen = isPhoneLineOpen();
  return (
    <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
      <a
        href="#inventory-grid"
        className="inline-flex h-12 min-w-[12rem] items-center justify-center rounded-full bg-fg px-6 text-sm font-medium text-primary-fg"
      >
        {heritageText(locale, "apply")}
      </a>
      {phoneOpen ? (
        <a
          href={telHref()}
          className="inline-flex h-12 min-w-[12rem] items-center justify-center rounded-full border border-border bg-surface px-6 text-sm font-medium text-fg"
        >
          {heritageText(locale, "call")} {CONTACT.phoneDisplay}
        </a>
      ) : null}
      {wa ? (
        <a
          href={wa}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-12 min-w-[12rem] items-center justify-center rounded-full border border-border bg-surface px-6 text-sm font-medium text-fg"
        >
          WhatsApp
        </a>
      ) : null}
    </div>
  );
}

function Story({ title, body }: { title: string; body: string }) {
  return (
    <article className="rounded-[var(--radius-xl)] border border-border bg-surface px-5 py-6 shadow-[var(--shadow-card)] sm:px-7">
      <h2 className="text-xl font-medium tracking-tight text-fg">{title}</h2>
      <p className="mt-3 text-sm leading-relaxed text-fg-muted sm:text-[15px]">{body}</p>
    </article>
  );
}

export const heritageSearch = parseInventorySearch;
