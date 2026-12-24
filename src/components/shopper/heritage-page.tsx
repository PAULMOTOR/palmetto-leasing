import { InventoryPage } from "@/components/inventory/inventory-page";
import { parseInventorySearch } from "@/lib/leasing/inventory-search";
import { CONTACT, telHref, whatsappHref } from "@/lib/leasing/contact";
import { HERITAGE_LINE, POWERED_BY_LINE } from "@/lib/brand";
import { useI18n } from "@/lib/i18n/context";
import { heritageText } from "@/lib/i18n/heritage-copy";

export function HeritagePage() {
  const { locale } = useI18n();
  const wa = whatsappHref();
  const gridPath = locale === "fr" ? "/fr/lp/heritage" : "/lp/heritage";
  return (
    <div>
      <section className="mx-auto max-w-3xl px-4 pt-12 pb-8 text-center sm:px-6 sm:pt-16">
        <p className="text-[11px] font-medium tracking-[0.22em] text-palmetto uppercase">
          {heritageText(locale, "kicker")}
        </p>
        <h1 className="mt-4 font-display text-3xl font-medium tracking-tight text-fg sm:text-5xl sm:leading-tight">
          {heritageText(locale, "hero")}
        </h1>
        <p className="mt-5 text-base text-fg sm:text-lg">{locale === "fr" ? heritageText(locale, "dealerLine") : HERITAGE_LINE}</p>
        <p className="mt-2 text-[12px] tracking-[0.14em] text-fg-subtle uppercase">
          {locale === "fr" ? heritageText(locale, "poweredBy") : POWERED_BY_LINE}
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a
            href="#inventory-grid"
            className="inline-flex h-12 min-w-[12rem] items-center justify-center rounded-full bg-fg px-6 text-sm font-medium text-primary-fg"
          >
            {heritageText(locale, "apply")}
          </a>
          <a
            href={telHref()}
            className="inline-flex h-12 min-w-[12rem] items-center justify-center rounded-full border border-border bg-surface px-6 text-sm font-medium text-fg"
          >
            {heritageText(locale, "call")} {CONTACT.phoneDisplay}
          </a>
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
      </section>

      <p className="mx-auto max-w-[1280px] px-4 text-[11px] tracking-[0.18em] text-fg-subtle uppercase sm:px-6">
        {heritageText(locale, "featured")}
      </p>
      <InventoryPage landing="heritage" gridPathname={gridPath} />

      <section className="mx-auto grid max-w-3xl gap-4 px-4 pt-4 pb-12 sm:px-6">
        <Story title={heritageText(locale, "storyTitle")} body={heritageText(locale, "storyBody")} />
        <Story title={heritageText(locale, "focusTitle")} body={heritageText(locale, "focusBody")} />
        <Story title={heritageText(locale, "trustTitle")} body={heritageText(locale, "trustBody")} />
        <Story title={heritageText(locale, "secureTitle")} body={heritageText(locale, "secureBody")} />
        <Story title={heritageText(locale, "expertiseTitle")} body={heritageText(locale, "expertiseBody")} />
        <p className="text-center text-[12px] text-fg-subtle">{heritageText(locale, "address")}</p>
        <p className="text-center text-[12px] leading-relaxed text-fg-subtle">{heritageText(locale, "disclosure")}</p>
      </section>
    </div>
  );
}

function Story({ title, body }: { title: string; body: string }) {
  return (
    <article className="rounded-[var(--radius-xl)] border border-border bg-surface px-5 py-5 shadow-[var(--shadow-card)]">
      <h2 className="text-lg font-medium tracking-tight text-fg">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-fg-muted">{body}</p>
    </article>
  );
}

export const heritageSearch = parseInventorySearch;
