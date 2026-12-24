# Palmetto brand brief

Palmetto is the dealer-neutral lease-finance layer for luxury, exotic, and collector cars in Canada. Shoppers buy from their dealer and lease through Palmetto. Dealers keep the sale.

## Positioning

Palmetto sits between the selling dealer and the lease. It is a finance platform, not a dealership and not a Paul Motor sub-brand. Partner dealers should read Palmetto as infrastructure that helps them close, never as a competing rooftop.

Lead with the money: the live monthly payment and the quote tool come first. Inventory is a secondary, dealer-credited marketplace.

## Audience

- **Shoppers** financing a high-value car who want a clear payment, plain terms, and a human on the file.
- **Partner dealers** who keep the customer relationship and the vehicle sale, and need Palmetto to look like a finance partner.
- **Credit and operations staff** who need the public site to match the quote engine already in the product.

## Voice and tone

Write like a private bank: calm, precise, and specific. Prefer short sentences, real numbers from the quote engine, and plain-English disclosures. Avoid dealership hype, heritage storytelling, and invented proof (licences, awards, ratings, or statistics that are not in the product data).

Say “buy from your dealer, lease through Palmetto.” Credit the selling dealer on every vehicle. Paul Motor appears only as a muted header attribution and the footer legal lessor line.

## Messaging pillars

1. **The payment is the product.** Show the pre-tax monthly from the 7.99% CRM engine, labelled “plus applicable tax,” before the catalog.
2. **Dealer-neutral marketplace.** Every card and vehicle page names the selling dealer: “Offered by \<dealer name\>.”
3. **Transparent structure.** Term, cash down, residual, kilometres, and APR are visible. Fees and tax stay in plain language.
4. **Secure, human process.** Online application, credit consent, and a person who follows up. No heritage claims.
5. **Canada-wide lease finance.** Province is chosen by the shopper. It is never inferred.

## Dealer-neutral rules

- Do not present Palmetto as a seller of cars.
- Do not use dealership photography language (“our showroom,” “our inventory,” “visit us”).
- Always credit the listing dealer on cards and `/vehicle/$slug`.
- Do not rank, badge, or favour one rooftop in consumer copy.
- Keep dealer Control Centre, login, admin, portal, and APIs visually and functionally intact.

## Paul Motor attribution rule

Paul Motor is not a consumer brand on this site. Two understated mentions remain:

- **Header:** a small, muted “Powered by Paul Motor Leasing” line in the top-right, on every homepage direction and across consumer pages. It is attribution, not a logo lockup. The constant is `POWERED_BY_LINE` in `src/lib/brand.ts`.
- **Footer:** the precise legal lessor line, still in the single constant `LEGAL_LESSOR_LINE`, so the registered entity name can be confirmed and swapped before merge. Default copy: “Leases are provided by Paul Motor Leasing.”

The site contact number is `(514) 767-0126`. There is no separate Palmetto line.

Remove 1918 heritage messaging and every other Paul Motor marketing line from consumer pages, metadata, and copy. Dealer records may still name a rooftop when that rooftop is the selling dealer.

## Proposed design system

Palmetto Green `#294939` and Satin Brass `#C1B18D` belong to Paul Motor. Palmetto needs a distinct finance palette so partner dealers do not read the site as a Paul Motor storefront.

**Palette — Ink, Tide, and Ivory**

| Token | Hex | Role |
| --- | --- | --- |
| Ink | `#121826` | Primary type, dark fields, primary buttons |
| Tide | `#1F5C6B` | Links, payment figures, focus |
| Ivory | `#F3F0E8` | Page ground |
| Porcelain | `#FFFCF7` | Cards and quote panels |
| Slate | `#5C6570` | Secondary text |
| Line | `#DDD8CC` | Hairline borders |

Why this palette: midnight ink and warm ivory read as private-bank stationery. Tide is a cool harbour blue, far from Paul Motor green and brass, and it keeps payment figures distinct without looking like a consumer auto marketplace. Contrast stays high on both light pages and the dark Ledger hero.

**Typography.** Display: Fraunces for headlines and payment figures. Body: IBM Plex Sans for UI, forms, and tabular money. Two families only.

**Spacing.** 4/8 scale. Page gutters 16 / 24. Section rhythm 32 / 48 / 64. Quote controls stay on a 44px tap target.

**Components.** Hairline cards, concentric radii, one primary action per view, payment in tabular figures, “Offered by” as quiet dealer credit, muted header attribution, footer legal line in small type. No brass rules, no heritage strip, no dealer-green fills.
