/**
 * Idempotent onboarding of the 76 AutoTrader rooftops.
 * Match AT id, then existing id, then name+city. Never clobber gallery_allowed
 * or a hand-tuned inventory/website URL.
 */
import { DEALERS } from "../leasing/seed.ts";

export type ImportCsvRow = {
  rank: number;
  dealer: string;
  city: string;
  province: string;
  tierA: number;
  tierAB: number;
  inventory_link: string;
  status: string;
};

export type ExistingDealer = {
  id: string;
  name: string;
  city: string;
  province: string;
  website_url: string;
  inventory_url: string;
  autotrader_dealer_id?: string;
  active?: boolean;
};

export type ImportPlanRow = {
  rank: number;
  action: "create" | "match" | "skip";
  reason: string;
  id: string;
  name: string;
  city: string;
  province: string;
  autotraderDealerId: string;
  inventoryUrl: string;
  existingId?: string;
};

export type ImportPlan = {
  creates: ImportPlanRow[];
  matches: ImportPlanRow[];
  skips: ImportPlanRow[];
  rows: ImportPlanRow[];
};

/** Stable ids already live on Palmetto — keep these slugs. */
export const KNOWN_AT_BY_ID: Record<string, string> = {
  "paul-motor": "47941991",
  "sigma-auto": "47937953",
  "ferrari-quebec": "47946485",
  "ferrari-vancouver": "47945348",
  "mclaren-montreal": "47937452",
  "mclaren-of-toronto": "47940345",
  "mclaren-vancouver": "47940484",
  "ferrari-of-ontario": "47938992",
  "ferrari-of-alberta": "47943987",
  "marianetti-motors": "47941375",
  "gta-motorcars": "47945027",
  "faraz-auto-sales": "47944939",
  "vfc-auto-group": "47944355",
  "vfc-auto": "47944355",
  "lease-sniper": "52079273",
};

export const GTA_ROOFTOP_AT_IDS = [
  "47944529",
  "47940296",
  "47942330",
  "48931819",
  "47943441",
] as const;

export const OFFLINE_EXISTING_DEALERS: ExistingDealer[] = [
  ...DEALERS.map((d) => ({
    id: d.id,
    name: d.name,
    city: d.city,
    province: d.province,
    website_url: d.website_url,
    inventory_url: d.inventory_url,
    autotrader_dealer_id: KNOWN_AT_BY_ID[d.id] || parseAutoTraderDealerId(d.inventory_url) || "",
    active: d.active,
  })),
  {
    id: "ferrari-of-alberta",
    name: "Ferrari of Alberta",
    city: "Calgary",
    province: "AB",
    website_url: "https://www.ferrariofalberta.com",
    inventory_url: "https://www.autotrader.ca/dealers/47943987",
    autotrader_dealer_id: "47943987",
    active: true,
  },
  {
    id: "marianetti-motors",
    name: "Marianetti Motors",
    city: "Vaughan",
    province: "ON",
    website_url: "https://www.autotrader.ca/dealers/47941375",
    inventory_url: "https://www.autotrader.ca/dealers/47941375",
    autotrader_dealer_id: "47941375",
    active: true,
  },
  {
    id: "gta-motorcars",
    name: "GTA Motorcars",
    city: "Toronto",
    province: "ON",
    website_url: "https://www.gtamotorcars.com",
    inventory_url: "https://www.gtamotorcars.com/inventory/",
    autotrader_dealer_id: "47945027",
    active: true,
  },
  {
    id: "faraz-auto-sales",
    name: "Faraz Auto Sales",
    city: "North York",
    province: "ON",
    website_url: "https://www.farazautosalesltd.ca",
    inventory_url: "https://www.farazautosalesltd.ca/vehicles/used/",
    autotrader_dealer_id: "47944939",
    active: true,
  },
];

export function parseAutoTraderDealerId(url: string | null | undefined): string {
  const m = String(url || "").match(/autotrader\.ca\/dealers\/(\d+)/i);
  return m?.[1] || "";
}

export function autotraderInventoryUrl(dealerId: string): string {
  return `https://www.autotrader.ca/dealers/${dealerId}`;
}

export function stripAccents(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
}

export function slugifyDealerName(value: string): string {
  return stripAccents(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

export function normalizePlace(value: string): string {
  return stripAccents(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(inc|ltd|limited|corp|co|the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseCsv(text: string): ImportCsvRow[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const header = splitCsvLine(lines[0]!).map((h) => h.trim());
  const idx = (name: string) => header.indexOf(name);
  const rows: ImportCsvRow[] = [];
  for (const line of lines.slice(1)) {
    const cols = splitCsvLine(line);
    const get = (name: string) => (cols[idx(name)] || "").trim();
    const dealer = get("dealer");
    if (!dealer) continue;
    rows.push({
      rank: Number(get("rank")) || rows.length + 1,
      dealer,
      city: get("city"),
      province: get("province").toUpperCase(),
      tierA: Number(get("tierA")) || 0,
      tierAB: Number(get("tierAB")) || 0,
      inventory_link: get("inventory_link"),
      status: get("status") || "not contacted",
    });
  }
  return rows;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function dealerAtId(d: ExistingDealer): string {
  return (
    (d.autotrader_dealer_id || "").trim() ||
    parseAutoTraderDealerId(d.inventory_url) ||
    parseAutoTraderDealerId(d.website_url) ||
    KNOWN_AT_BY_ID[d.id] ||
    ""
  );
}

function namesMatch(a: string, b: string): boolean {
  const na = normalizePlace(a);
  const nb = normalizePlace(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 8 && nb.length >= 8 && (na.includes(nb) || nb.includes(na))) return true;
  return false;
}

function citiesMatch(a: string, b: string): boolean {
  const ca = normalizePlace(a);
  const cb = normalizePlace(b);
  if (!ca || !cb) return false;
  if (ca === cb) return true;
  if (ca.includes(cb) || cb.includes(ca)) return true;
  return false;
}

function isHandTunedUrl(url: string, atId: string): boolean {
  const u = (url || "").trim();
  if (!u) return false;
  const found = parseAutoTraderDealerId(u);
  if (found && found === atId) return false;
  if (found) return true;
  return true;
}

export function planDealerImport(
  csvRows: ImportCsvRow[],
  existing: ExistingDealer[],
): ImportPlan {
  const byAt = new Map<string, ExistingDealer>();
  const byId = new Map<string, ExistingDealer>();
  for (const d of existing) {
    byId.set(d.id, d);
    const at = dealerAtId(d);
    if (at && !byAt.has(at)) byAt.set(at, d);
  }

  const claimed = new Set<string>();
  const usedIds = new Set(existing.map((d) => d.id));
  const rows: ImportPlanRow[] = [];

  for (const row of csvRows) {
    const atId = parseAutoTraderDealerId(row.inventory_link);
    const inventoryUrl = atId ? autotraderInventoryUrl(atId) : "";
    if (!atId) {
      rows.push({
        rank: row.rank,
        action: "skip",
        reason: "No AutoTrader dealer id in inventory_link",
        id: "",
        name: row.dealer,
        city: row.city,
        province: row.province,
        autotraderDealerId: "",
        inventoryUrl: row.inventory_link,
      });
      continue;
    }

    let match: ExistingDealer | undefined;
    let reason = "";
    const atHit = byAt.get(atId);
    if (atHit && !claimed.has(atHit.id)) {
      match = atHit;
      reason = `Matched AutoTrader id ${atId}`;
    }
    if (!match) {
      const aliasId = Object.entries(KNOWN_AT_BY_ID).find(([, id]) => id === atId)?.[0];
      if (aliasId && byId.has(aliasId) && !claimed.has(aliasId)) {
        match = byId.get(aliasId);
        reason = `Matched existing id ${aliasId}`;
      }
    }
    if (!match) {
      const generated = slugifyDealerName(row.dealer);
      if (generated && byId.has(generated) && !claimed.has(generated)) {
        match = byId.get(generated);
        reason = `Matched existing id ${generated}`;
      }
    }
    if (!match) {
      const nameCity = existing.find(
        (d) =>
          !claimed.has(d.id) &&
          d.id !== "grand-touring-autos" &&
          namesMatch(d.name, row.dealer) &&
          citiesMatch(d.city, row.city),
      );
      if (nameCity) {
        match = nameCity;
        reason = `Matched name + city (${nameCity.id})`;
      }
    }

    if (match) {
      claimed.add(match.id);
      rows.push({
        rank: row.rank,
        action: "match",
        reason,
        id: match.id,
        name: row.dealer,
        city: row.city,
        province: row.province,
        autotraderDealerId: atId,
        inventoryUrl,
        existingId: match.id,
      });
      continue;
    }

    let id = slugifyDealerName(row.dealer) || `dealer-${atId}`;
    if (usedIds.has(id)) {
      const citySlug = slugifyDealerName(row.city) || atId;
      id = `${id}-${citySlug}`.replace(/-+/g, "-").slice(0, 64);
    }
    if (usedIds.has(id)) id = `${id}-${atId}`.slice(0, 64);
    usedIds.add(id);
    rows.push({
      rank: row.rank,
      action: "create",
      reason: "New rooftop",
      id,
      name: row.dealer,
      city: row.city,
      province: row.province,
      autotraderDealerId: atId,
      inventoryUrl,
    });
  }

  return {
    creates: rows.filter((r) => r.action === "create"),
    matches: rows.filter((r) => r.action === "match"),
    skips: rows.filter((r) => r.action === "skip"),
    rows,
  };
}

export function formatImportPlan(plan: ImportPlan): string {
  const lines = [
    `creates ${plan.creates.length} · matches ${plan.matches.length} · skips ${plan.skips.length}`,
    "",
    "CREATES",
    ...plan.creates.map(
      (r) => `  ${String(r.rank).padStart(2, " ")}  ${r.id}  ${r.name}  AT ${r.autotraderDealerId}`,
    ),
    "",
    "MATCHES",
    ...plan.matches.map(
      (r) =>
        `  ${String(r.rank).padStart(2, " ")}  ${r.id}  ${r.name}  ${r.reason}`,
    ),
    "",
    "SKIPS",
    ...(plan.skips.length
      ? plan.skips.map((r) => `  ${String(r.rank).padStart(2, " ")}  ${r.name}  ${r.reason}`)
      : ["  (none)"]),
  ];
  return lines.join("\n");
}

export function shouldKeepUrl(current: string, atId: string): boolean {
  return isHandTunedUrl(current, atId);
}
