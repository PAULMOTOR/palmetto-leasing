# Deploy Palmetto (palmettoleasing.com) on Vercel

Public **marketing** site for Paul Motor Leasing / Palmetto:

- Partner inventory + live lease calculator  
- Apply CTA → optional server handoff to a **separate CRM** Vercel project  
- **No Neon / Postgres** on this project  

CRM stays in its own repo and database. Do not import this app into the CRM project.

---

## 1. Import on Vercel

1. Push this repo to GitHub (private is fine).
2. [Vercel Dashboard](https://vercel.com/new) → **Add New… → Project** → **Import** the repo.
3. Framework preset: leave **auto** (TanStack Start / Vite + Nitro `vercel` preset).
4. **Build Command:** `npm run build`  
5. **Install Command:** `npm install`  
6. **Output:** handled by Nitro Vercel preset (do not set a static `dist` override).
7. Click **Deploy**.

After the first green deploy, attach the domain (section 3).

---

## 2. Environment variables

In **Vercel → Project → Settings → Environment Variables**, add for
Production (and Preview if you want):

| Name | Required | Example | Notes |
|------|----------|---------|--------|
| `PUBLIC_SITE_URL` | Yes | `https://palmettoleasing.com` | Canonical site URL |
| `VITE_PUBLIC_SITE_URL` | Recommended | `https://palmettoleasing.com` | Client-facing URL |
| `VITE_PUBLIC_HOSTNAME` | Recommended | `palmettoleasing.com` | OG / host helpers |
| `QUOTE_BASE_INTEREST_RATE` | Optional | `0.059` | Default APR (5.9%) |
| `QUOTE_TERM_MONTHS` | Optional | `36` | Default term |
| `QUOTE_RESIDUAL_RATE` | Optional | `0.5` | 50% residual |
| `QUOTE_DOWN_PAYMENT_RATE` | Optional | `0.2` | 20% down |
| `ADMIN_PIN` | Recommended | *(strong secret)* | Admin portal |
| `DEALER_PIN` | Optional | *(strong secret)* | Dealer portal demo PIN |
| `CRM_HANDOFF_URL` | When CRM ready | `https://your-crm.vercel.app/api/handoff/lease` | Server-only |
| `CRM_HANDOFF_SECRET` | When CRM ready | *(long random)* | **Never** `VITE_` prefix |
| `CRM_SOFT_LEAD_API` | Optional | `on` | Soft-lead POST to the existing `/api/handoff/lease`. Default OFF; `client@` email fallback stays on |
| `CRM_STATUS_URL` | Optional | `https://your-crm.vercel.app/api/status` | Client status lookup |
| `VITE_AUTH_ENABLED` | Optional | `false` | Marketing site default |
| `SEND_ATTRIBUTION_TO_CRM` | Optional | `true` | Default ON. Set `false` to omit the attribution object from CRM handoff |
| `VITE_GA4_ID` | Optional | `G-…` | GA4. Unset = tags stay off |
| `VITE_GADS_ID` | Optional | `AW-…` | Google Ads tag |
| `VITE_GADS_LABEL_APPLY_SUBMIT` | Optional | conversion label | Primary Ads conversion |
| `VITE_GADS_LABEL_QUOTE_OPEN` | Optional | conversion label | Secondary |
| `VITE_GADS_LABEL_NEW_EXOTIC_QUOTE` | Optional | `9gjdCJX5k9QdENKWivMC` | Primary new-exotic quote conversion (`AW-778210130/9gjdCJX5k9QdENKWivMC`). When set, submit does not fall back to the quote_open label. Value 600 CAD. |
| `VITE_GADS_LABEL_BUY_INQUIRY` | Optional | `N_-6CKaKz9QdENKWivMC` | Primary buy-inquiry conversion (`AW-778210130/N_-6CKaKz9QdENKWivMC`, Palmetto - Buy inquiry). Value 300 CAD. Does not fire apply or lease conversions. |
| `NEW_EXOTIC_FR_LIVE` | Optional | unset / `false` | Read at runtime. French `/fr/credit-bail-neuf` redirects to `/lease-new` until this is `true`, `on`, `1`, or `yes` |
| `VITE_GADS_LABEL_CALL` | Optional | conversion label | Secondary |
| `VITE_GADS_LABEL_WHATSAPP` | Optional | conversion label | Secondary |
| `VITE_GADS_APPLY_VALUE` | Optional | `600` | Primary apply conversion value in CAD. Default 600 |
| `VITE_CLARITY_ID` | Optional | Clarity project id | Microsoft Clarity, still env-gated |
| `AD_LEAD_ALERT_TO` | Optional | `jeremy@…,guillaume@…` | Comma-separated staff inbox. Unset = store sessions, send no staff email. Mail is sent only after a real lead submit |
| `AD_LEAD_ALERTS` | Optional | `off` | Unused for mail. Session summaries, digests, and call-click alerts are not sent |
| `QUOTE_LEAD_CRM_TO` | Optional | `client@paulmotorcompany.com` | Plain-text CRM intake for soft leads when the API flag is off or the POST fails |

### Do **not** set on this project

- `DATABASE_URL` / Neon connection strings  
- CRM database credentials  
- Any secret that belongs only to the CRM app  

Redeploy after changing env vars.

---

## 3. Domain: palmettoleasing.com (GoDaddy → Vercel)

You own the domain at GoDaddy. Vercel does not need GoDaddy API access from code.

1. Vercel → Project → **Settings → Domains** → add `palmettoleasing.com` and `www.palmettoleasing.com`.
2. Vercel shows the exact DNS records. Typical patterns:

**Apex (`palmettoleasing.com`)** — GoDaddy **A** record, host `@`:

- Use the **exact IP Vercel shows** on the domain card (often `76.76.21.21`).
- Never use a private/example IP such as `10.0.1.2`. That is not Vercel and the apex will not load.

**www**

- **CNAME** `www` → the host Vercel shows (currently a `*.vercel-dns-016.com` target).

3. In GoDaddy → **DNS** for `palmettoleasing.com`:
   - Remove conflicting A/CNAME records for `@` and `www`
   - Paste the records Vercel lists
   - Save (propagation often 5–30 minutes, sometimes longer)

4. Back in Vercel, wait until the domain shows **Valid**.

Optional: set the non-www → www (or reverse) redirect in Vercel Domains.

---

## 4. CRM handoff (later)

When the CRM project exposes an endpoint:

```http
POST {CRM_HANDOFF_URL}
Authorization: Bearer {CRM_HANDOFF_SECRET}
Content-Type: application/json
```

Body includes vehicle, quote math, customer fields, `referenceId`, and the **selling dealer slug**:

```json
{
  "referenceId": "pml-…",
  "dealer": {
    "slug": "ferrari-of-alberta",
    "name": "Ferrari of Alberta",
    "email": "sales@ferrari-of-alberta.example",
    "city": "Calgary",
    "province": "AB"
  }
}
```

`dealer.slug` is required when Palmetto knows it (`dealerships.id`). Name-only is the fallback.

Palmetto also `GET {CRM_HANDOFF_URL}?status` with the same Bearer token and expects `{ dealers: [{ slug, name, kind }] }` so the posted slug matches a CRM dealer. Status and dashboards stay in the CRM.

Inventory Apply / Lease URLs keep `?dealer={slug}` (example `/?dealer=ferrari-of-alberta`).

---

## 5. Local check before push

```bash
npm install
npm run typecheck
npm run build
```

Preview locally (optional):

```bash
npm run preview
```

---

## 6. What this site is / is not

| Is | Is not |
|----|--------|
| Public lease marketing + calculator | CRM system of record |
| Vercel serverless / Nitro deploy | Neon-backed inventory DB |
| Seeded partner catalog | Crawler writing to Postgres |
| Optional CRM HTTP handoff | Shared DB with CRM |
