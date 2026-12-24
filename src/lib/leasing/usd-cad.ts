/**
 * USD listing conversion. Detection matches the Google Ads USD rule:
 * title/description/slug says priced/price/pricing in USD, or currency = USD.
 */
import { isUsdPricedListing, type AdSafeListing } from "./ad-safe";

export const BOC_FX_USDCAD_URL =
  "https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?recent=1";
export const FX_CACHE_MS = 24 * 60 * 60 * 1000;

export type UsdCadRate = {
  rate: number;
  date: string;
  fetchedAt: string;
};

export type UsdCadListing = AdSafeListing & {
  id?: string;
  price_cents?: number | string | null;
  price_usd_cents?: number | string | null;
  fx_rate?: number | string | null;
  fx_date?: string | Date | null;
};

export type SqlQuery = {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
};

type MetaRow = { key: string; value: string };

const META_RATE = "fx_usdcad_rate";
const META_DATE = "fx_usdcad_date";
const META_FETCHED = "fx_usdcad_fetched_at";

const runtime: { quote: UsdCadRate | null } = { quote: null };

export function resetUsdCadRuntimeCache() {
  runtime.quote = null;
}

export function usdCentsToCadCents(usdCents: number, rate: number): number {
  return Math.round(Number(usdCents) * Number(rate));
}

export function parseBankOfCanadaUsdCad(payload: unknown): UsdCadRate | null {
  if (!payload || typeof payload !== "object") return null;
  const observations = (payload as { observations?: unknown }).observations;
  if (!Array.isArray(observations) || !observations.length) return null;
  const row = observations[0] as { d?: string; FXUSDCAD?: { v?: string } };
  const date = String(row?.d || "").trim();
  const rate = Number(row?.FXUSDCAD?.v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(rate) || rate <= 0) return null;
  return { rate, date, fetchedAt: new Date().toISOString() };
}

export function originalUsdCents(listing: UsdCadListing): number | null {
  if (!isUsdPricedListing(listing)) return null;
  const storedUsd = Number(listing.price_usd_cents);
  const price = Number(listing.price_cents);
  const storedRate = Number(listing.fx_rate);
  if (Number.isFinite(storedUsd) && storedUsd > 0) {
    if (Number.isFinite(storedRate) && storedRate > 0) {
      const expectedCad = usdCentsToCadCents(storedUsd, storedRate);
      if (Number.isFinite(price) && Math.abs(price - expectedCad) <= 1) return storedUsd;
    }
    if (Number.isFinite(price) && price === storedUsd) return storedUsd;
    // Crawl rewrote price_cents with a new dealer USD amount.
    if (Number.isFinite(price) && price > 0 && price !== storedUsd) {
      const looksConverted =
        Number.isFinite(storedRate) &&
        storedRate > 0 &&
        Math.abs(price - usdCentsToCadCents(storedUsd, storedRate)) <= 1;
      if (!looksConverted && price < storedUsd * 1.2) return price;
    }
    return storedUsd;
  }
  if (Number.isFinite(price) && price > 0) return price;
  return null;
}

export function isoDate(value: string | Date | null | undefined): string {
  if (!value) return "";
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

export function listingIsConvertedUsd(listing: UsdCadListing): boolean {
  const usd = Number(listing.price_usd_cents);
  const rate = Number(listing.fx_rate);
  return isUsdPricedListing(listing) && usd > 0 && rate > 0;
}

function formatUsdAmount(cents: number, locale: "en" | "fr"): string {
  const dollars = Math.round(cents / 100);
  if (locale === "fr") {
    return `${new Intl.NumberFormat("fr-CA", { maximumFractionDigits: 0 }).format(dollars)} $ US`;
  }
  return `US$${new Intl.NumberFormat("en-CA", { maximumFractionDigits: 0 }).format(dollars)}`;
}

function formatRate(rate: number, locale: "en" | "fr"): string {
  const text = rate.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
  return locale === "fr" ? text.replace(".", ",") : text;
}

function formatFxDate(date: string, locale: "en" | "fr"): string {
  const parsed = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  if (locale === "fr") {
    return parsed.toLocaleDateString("fr-CA", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }
  return parsed.toLocaleDateString("en-CA", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function usdCadFootnote(
  listing: Pick<UsdCadListing, "price_usd_cents" | "fx_rate" | "fx_date">,
  locale: "en" | "fr" = "en",
): string {
  const usd = Number(listing.price_usd_cents);
  const rate = Number(listing.fx_rate);
  const date = isoDate(listing.fx_date);
  if (!(usd > 0) || !(rate > 0) || !date) return "";
  const amount = formatUsdAmount(usd, locale);
  const rateText = formatRate(rate, locale);
  const dateText = formatFxDate(date, locale);
  if (locale === "fr") {
    return `*Converti de ${amount} au taux de la Banque du Canada de ${rateText} (${dateText}). Le prix final peut varier selon le taux de change.`;
  }
  return `*Converted from ${amount} at the Bank of Canada rate of ${rateText} (${dateText}). Final price may vary with the exchange rate.`;
}

async function readStoredRate(sql: SqlQuery): Promise<UsdCadRate | null> {
  try {
    const rows = await sql.query<MetaRow>(
      `select key, value from app_meta where key in ($1, $2, $3)`,
      [META_RATE, META_DATE, META_FETCHED],
    );
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const rate = Number(map.get(META_RATE));
    const date = String(map.get(META_DATE) || "").trim();
    const fetchedAt = String(map.get(META_FETCHED) || "").trim();
    if (!Number.isFinite(rate) || rate <= 0 || !date) return null;
    return { rate, date, fetchedAt: fetchedAt || new Date(0).toISOString() };
  } catch {
    return null;
  }
}

async function writeStoredRate(sql: SqlQuery, quote: UsdCadRate): Promise<void> {
  const pairs: Array<[string, string]> = [
    [META_RATE, String(quote.rate)],
    [META_DATE, quote.date],
    [META_FETCHED, quote.fetchedAt],
  ];
  for (const [key, value] of pairs) {
    await sql.query(
      `insert into app_meta (key, value, updated_at)
       values ($1, $2, now())
       on conflict (key) do update set value = excluded.value, updated_at = now()`,
      [key, value],
    );
  }
}

function cacheFresh(quote: UsdCadRate | null, now = Date.now()): boolean {
  if (!quote) return false;
  const fetched = Date.parse(quote.fetchedAt);
  return Number.isFinite(fetched) && now - fetched < FX_CACHE_MS;
}

export async function fetchBankOfCanadaUsdCad(
  fetchImpl: typeof fetch = fetch,
): Promise<UsdCadRate | null> {
  try {
    const res = await fetchImpl(BOC_FX_USDCAD_URL, {
      headers: { accept: "application/json" },
    });
    if (!res.ok) return null;
    return parseBankOfCanadaUsdCad(await res.json());
  } catch {
    return null;
  }
}

export async function getUsdCadRate(
  sql: SqlQuery,
  opts?: { fetchImpl?: typeof fetch; now?: number },
): Promise<UsdCadRate | null> {
  const now = opts?.now ?? Date.now();
  if (cacheFresh(runtime.quote, now)) return runtime.quote;

  const stored = await readStoredRate(sql);
  if (cacheFresh(stored, now)) {
    runtime.quote = stored;
    return stored;
  }

  const fetched = await fetchBankOfCanadaUsdCad(opts?.fetchImpl ?? fetch);
  if (fetched) {
    runtime.quote = fetched;
    try {
      await writeStoredRate(sql, fetched);
    } catch {
      /* runtime cache still holds the rate */
    }
    return fetched;
  }

  if (stored) {
    runtime.quote = stored;
    return stored;
  }
  return runtime.quote;
}

export async function ensureUsdCadSchema(sql: SqlQuery): Promise<void> {
  const stmts = [
    `alter table vehicles add column if not exists price_usd_cents bigint`,
    `alter table vehicles add column if not exists fx_rate numeric(12, 6)`,
    `alter table vehicles add column if not exists fx_date date`,
  ];
  for (const text of stmts) {
    try {
      await sql.query(text);
    } catch {
      /* already present or older backend */
    }
  }
}

export async function applyUsdCadPrices(
  sql: SqlQuery,
  opts?: { fetchImpl?: typeof fetch; now?: number },
): Promise<{ converted: number; rate: UsdCadRate | null }> {
  await ensureUsdCadSchema(sql);
  let rows: UsdCadListing[] = [];
  try {
    rows = await sql.query<UsdCadListing>(
      `select id, slug, year, make, model, trim, description, dealer_listing_url, currency,
              price_cents, price_usd_cents, fx_rate, fx_date
       from vehicles
       where status = 'active'`,
    );
  } catch {
    return { converted: 0, rate: null };
  }

  const usdRows = rows.filter((row) => isUsdPricedListing(row));
  if (!usdRows.length) return { converted: 0, rate: runtime.quote };

  const quote = await getUsdCadRate(sql, opts);
  if (!quote) return { converted: 0, rate: null };

  let converted = 0;
  for (const row of usdRows) {
    const usd = originalUsdCents(row);
    if (!usd || !row.id) continue;
    const cad = usdCentsToCadCents(usd, quote.rate);
    const already =
      Number(row.price_cents) === cad &&
      Number(row.price_usd_cents) === usd &&
      Number(row.fx_rate) === quote.rate &&
      isoDate(row.fx_date) === quote.date;
    if (already) continue;
    await sql.query(
      `update vehicles
       set price_usd_cents = $1,
           price_cents = $2,
           fx_rate = $3,
           fx_date = $4,
           currency = 'CAD',
           updated_at = now()
       where id = $5`,
      [usd, cad, quote.rate, quote.date, row.id],
    );
    converted += 1;
  }
  return { converted, rate: quote };
}
