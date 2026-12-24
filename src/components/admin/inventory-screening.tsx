import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { listAdminInventory, type AdminInventoryRow } from "@/lib/admin/inventory";
import { Button } from "@/components/ui/button";
import { formatCad } from "@/lib/utils";

function tierLabel(tier: AdminInventoryRow["screeningTier"]): string {
  if (tier === "excluded") return "Excluded";
  if (tier === "unknown") return "Unknown";
  return `Tier ${tier}`;
}

export function InventoryScreeningPanel({ token }: { token: string }) {
  const [rows, setRows] = useState<AdminInventoryRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await listAdminInventory({ data: { token } }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load inventory screening");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows || []).filter((r) => {
      if (!s) return true;
      return `${r.title} ${r.dealerName} ${r.make} ${r.model} ${r.screeningTier} ${r.screeningReason}`
        .toLowerCase()
        .includes(s);
    });
  }, [rows, q]);

  const counts = useMemo(() => {
    const next = { A: 0, B: 0, excluded: 0, unknown: 0, shopper: 0 };
    for (const r of rows || []) {
      next[r.screeningTier] += 1;
      if (r.shopperEligible) next.shopper += 1;
    }
    return next;
  }, [rows]);

  return (
    <div className="mb-8 overflow-hidden rounded-[var(--radius-xl)] border border-border bg-surface">
      <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-sm font-medium">Screened inventory</h2>
          <p className="mt-0.5 text-[12px] text-fg-subtle">
            Each live car’s tier and reason. The shopper grid keeps asking prices over $150,000 CAD
            in Tier A or Tier B, plus the existing studio-tile rules.
            {rows
              ? ` ${counts.shopper} pass screening · ${counts.A} A · ${counts.B} B · ${counts.excluded} excluded · ${counts.unknown} unknown.`
              : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search make, model, tier"
            className="h-9 w-full min-w-[10rem] rounded-full border border-border bg-bg px-3 text-sm outline-none focus:border-accent sm:w-56"
          />
          <Button variant="secondary" size="sm" onClick={() => void load()} disabled={loading}>
            Refresh
          </Button>
        </div>
      </div>
      {rows == null && loading ? (
        <p className="px-4 py-8 text-center text-sm text-fg-subtle">Loading screening…</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[12px]">
            <thead className="border-b border-border text-fg-subtle">
              <tr>
                <th className="px-4 py-2 font-medium">Car</th>
                <th className="px-4 py-2 font-medium">Dealer</th>
                <th className="px-4 py-2 font-medium">Price</th>
                <th className="px-4 py-2 font-medium">Tier</th>
                <th className="px-4 py-2 font-medium">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2 text-fg">{r.title}</td>
                  <td className="px-4 py-2 text-fg-muted">{r.dealerName}</td>
                  <td className="px-4 py-2 tabular-nums text-fg-muted">{formatCad(r.priceCents)}</td>
                  <td className="px-4 py-2 text-fg">{tierLabel(r.screeningTier)}</td>
                  <td className="px-4 py-2 text-fg-muted">{r.screeningReason}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filtered.length ? (
            <p className="px-4 py-8 text-center text-sm text-fg-subtle">No cars match this search.</p>
          ) : null}
        </div>
      )}
    </div>
  );
}
