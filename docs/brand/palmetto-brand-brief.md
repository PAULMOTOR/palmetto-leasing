# Palmetto brand brief

Palmetto is the dealer-neutral lease-finance layer for luxury, exotic, and collector cars in Canada. Shoppers buy from their dealer and lease through Palmetto. Dealers keep the sale.

## Visual design

The visual design stays as it is on the current production site. Layout, palette, typography, spacing, header, footer, homepage, cards, and vehicle pages are unchanged. This brief covers copy and attribution only.

## Positioning

Palmetto sits between the selling dealer and the lease. It is a finance platform, not a dealership and not a Paul Motor sub-brand. Partner dealers should read Palmetto as infrastructure that helps them close, never as a competing rooftop.

## Audience

- **Shoppers** financing a high-value car who want a clear payment, plain terms, and a human on the file.
- **Partner dealers** who keep the customer relationship and the vehicle sale.
- **Credit and operations staff** who need the public site to match the quote engine already in the product.

## Voice and tone

Keep the existing site voice. Remove heritage storytelling. Do not invent licences, awards, ratings, or statistics that are not already in the product.

## Copy rules

- Replace the top-right “a division of Paul Motor…” text with “Powered by Paul Motor Leasing”, in the same position and styling.
- Remove 1918 / Paul Motor heritage wording from the hero, trust strip, About dialog, and metadata. Where that wording filled an existing slot, use short dealer-neutral finance wording already supported by the product: secure application, transparent payment plus applicable tax, fast approval, real support.
- Footer: keep the existing layout and add “Leases are provided by Paul Motor Leasing” in the existing footer text style. The exact legal line lives in `LEGAL_LESSOR_LINE` in `src/lib/brand.ts` so the entity name can be confirmed before merge.
- Keep `(514) 767-0126` as the contact number. There is no separate Palmetto line.
- The only consumer Paul Motor mentions are the header attribution and the footer legal lessor line.

## Unchanged product behaviour

Leave Phase 1 behaviour, dealer Control Centre routes, APIs, and the CRM handoff untouched.
