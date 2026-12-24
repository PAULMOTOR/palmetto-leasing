import { Loader2, Sparkles, Upload } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { listAdminRenders, type AdminRenderRow } from "@/lib/admin/renders";
import { Button } from "@/components/ui/button";
import { formatCad, formatNumber } from "@/lib/utils";
import { studioTilePath } from "@/lib/leasing/thumb-url";
import { reviewReason, type SlotPick } from "@/lib/imagine/photo-pick";

type Slot = "front" | "rear" | "interior";
type Triple = { front?: string; rear?: string; interior?: string };

function fileToJpegDataUri(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/") || file.size > 12_000_000) {
      reject(new Error("Use a photo under 12 MB"));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const max = 1280;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const w = Math.max(64, Math.round(img.width * scale));
      const h = Math.max(64, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Could not read photo"));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL("image/jpeg", 0.84));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read photo"));
    };
    img.src = url;
  });
}

function TilePreview({ url, hasStudio }: { url: string; hasStudio: boolean }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [url]);
  if (!url || failed) {
    return (
      <div className="flex h-full items-center justify-center bg-canvas px-4 text-center text-[11px] text-fg-subtle">
        {hasStudio ? "Studio tile missing" : "No dealer photo yet"}
      </div>
    );
  }
  return (
    <img
      key={url}
      src={url}
      alt=""
      referrerPolicy="no-referrer"
      className="h-full w-full object-cover object-center"
      onError={() => setFailed(true)}
    />
  );
}

export function RendersPanel({
  token,
  imagined,
  missing,
  initialQuery = "",
}: {
  token: string;
  imagined?: number;
  missing?: number;
  initialQuery?: string;
}) {
  const [rows, setRows] = useState<AdminRenderRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState(initialQuery);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [uploads, setUploads] = useState<Record<string, Triple>>({});
  const [picking, setPicking] = useState<{ id: string; slot: Slot } | null>(null);
  const [dealerId, setDealerId] = useState("");
  const [batching, setBatching] = useState(false);
  const [identifyId, setIdentifyId] = useState<string | null>(null);
  const [identifyingPage, setIdentifyingPage] = useState(false);
  const [flagged, setFlagged] = useState<
    { id: string; title: string; dealerName: string; tileQcReason: string; tileQcAction: string }[]
  >([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const next = await listAdminRenders({ data: { token } });
      setRows(next);
      try {
        const qcRes = await fetch(`/api/admin/tile-qc?token=${encodeURIComponent(token)}`);
        const qc = (await qcRes.json()) as {
          flagged?: { id: string; title: string; dealerName: string; tileQcReason: string; tileQcAction: string }[];
        };
        setFlagged(qc.flagged || []);
      } catch {
        setFlagged([]);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load renders");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const dealers = useMemo(() => {
    const map = new Map<string, { id: string; name: string; queue: number }>();
    for (const r of rows || []) {
      const cur = map.get(r.dealershipId) || { id: r.dealershipId, name: r.dealerName, queue: 0 };
      if ((r.hasListingPhoto && !r.hasStudio) || r.stale) cur.queue += 1;
      map.set(r.dealershipId, cur);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }, [rows]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows || []).filter((r) => {
      if (dealerId && r.dealershipId !== dealerId) return false;
      if (!s) return true;
      return `${r.title} ${r.dealerName} ${r.make} ${r.model}`.toLowerCase().includes(s);
    });
  }, [rows, q, dealerId]);

  const queue = dealers.find((d) => d.id === dealerId)?.queue ?? 0;

  function applyResult(
    row: AdminRenderRow,
    data: { source?: string; updatedAt?: string; tileRev?: number; tileQc?: string; tileQcReason?: string },
  ) {
    const tileRev = Math.max(1, Number(data.tileRev || row.tileRev || 1));
    const v = data.updatedAt || String(Date.now());
    setRows((prev) =>
      (prev || []).map((r) =>
        r.id === row.id
          ? {
              ...r,
              hasStudio: true,
              inferred: data.source === "inferred",
              stale: false,
              promptRev: r.promptRev,
              updatedAt: v,
              tileRev,
              tileUrl: studioTilePath(r.id, tileRev),
              tileQc: data.tileQc || "pass",
              tileQcReason: data.tileQcReason || r.tileQcReason,
            }
          : r,
      ),
    );
  }

  async function postDealerBatch() {
    if (!dealerId) {
      toast.error("Pick a dealer first");
      return;
    }
    setBatching(true);
    try {
      const res = await fetch("/api/admin/thumbs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, dealer: dealerId, force: true, limit: 3 }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        succeeded?: number;
        rejected?: number;
        remaining?: number;
        errors?: string[];
        error?: string;
      };
      if (!res.ok || data.ok === false) {
        toast.error(data.error || `Batch failed (${res.status})`);
        return;
      }
      const ok = Number(data.succeeded || 0);
      const bad = Number(data.rejected || 0);
      toast.success(
        `${ok} new tile${ok === 1 ? "" : "s"} · ${data.remaining ?? 0} left at this dealer`,
        { description: bad ? `${bad} held back by QA` : dealers.find((d) => d.id === dealerId)?.name },
      );
      if (data.errors?.length) toast.message(data.errors[0]);
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Batch failed";
      toast.error(/load failed|aborted|fetch/i.test(msg) ? "Timed out — try this dealer again" : msg);
    } finally {
      setBatching(false);
    }
  }

  async function postRerender(row: AdminRenderRow, extra?: Triple) {
    setBusyId(row.id);
    try {
      const res = await fetch("/api/admin/rerender", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, vehicleId: row.id, ...extra }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        hasApiKey?: boolean;
        error?: string;
        source?: string;
        updatedAt?: string;
        tileRev?: number;
        tileQc?: string;
        tileQcReason?: string;
      };
      if (data.hasApiKey === false) {
        toast.error("XAI_API_KEY missing on Vercel");
        return;
      }
      if (!res.ok || !data.ok) {
        toast.error(data.error || data.tileQcReason || `Re-render failed (${res.status})`);
        await load();
        return;
      }
      applyResult(row, data);
      await load();
      toast.success(extra ? "Rendered from your uploads" : "Tile replaced", {
        description: data.tileRev ? `${row.title} · v${data.tileRev}` : row.title,
      });
      if (extra) {
        setUploads((prev) => {
          const next = { ...prev };
          delete next[row.id];
          return next;
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Re-render failed";
      toast.error(/load failed|aborted|fetch/i.test(msg) ? "Timed out — try once more" : msg);
    } finally {
      setBusyId(null);
    }
  }

  async function postPreview34(row: AdminRenderRow, action: "render" | "clear" | "promote" | "revert") {
    setBusyId(row.id);
    try {
      const res = await fetch("/api/admin/preview-34", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, vehicleId: row.id, action }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; previewReason?: string };
      if (!res.ok || data.ok === false) {
        toast.error(data.error || data.previewReason || "3/4 preview failed");
      } else if (action === "clear") {
        toast.success("Preview cleared", { description: row.title });
      } else if (action === "promote") {
        toast.success("Live tile replaced", { description: row.title });
      } else if (action === "revert") {
        toast.success("Previous tile restored", { description: row.title });
      } else if (data.ok) {
        toast.success("3/4 preview ready", { description: row.title });
      } else {
        toast.message(data.previewReason || data.error || "3/4 preview failed QC", { description: row.title });
      }
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "3/4 preview failed");
    } finally {
      setBusyId(null);
    }
  }

  async function postPick(vehicleId: string, body: Record<string, string>) {
    const res = await fetch("/api/admin/tile-picks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token, vehicleId, ...body }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      picks?: { needs?: string; front?: { url?: string }; rear?: { url?: string }; seats?: { url?: string } };
    };
    if (!res.ok || data.ok === false) throw new Error(data.error || "Could not save photo pick");
    await load();
    return data;
  }

  async function identifyRow(row: AdminRenderRow) {
    setIdentifyId(row.id);
    try {
      const data = await postPick(row.id, { action: "classify" });
      const needs = data.picks?.needs || "";
      if (needs) {
        toast.message(needs, { description: row.title });
      } else {
        toast.success("Photos identified", { description: row.title });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not identify photos");
    } finally {
      setIdentifyId(null);
    }
  }

  async function identifyPage() {
    const page = filtered;
    if (!page.length) {
      toast.error("No cars on this page");
      return;
    }
    setIdentifyingPage(true);
    let ok = 0;
    let failed = 0;
    try {
      for (const row of page) {
        setIdentifyId(row.id);
        try {
          await postPick(row.id, { action: "classify" });
          ok += 1;
        } catch {
          failed += 1;
        }
      }
      toast.success(`Identified ${ok} car${ok === 1 ? "" : "s"} on this page`, {
        description: failed ? `${failed} could not be identified` : "Tiles were not re-rendered",
      });
    } finally {
      setIdentifyId(null);
      setIdentifyingPage(false);
    }
  }

  async function onPick(rowId: string, slot: Slot, file: File | undefined) {
    if (!file) return;
    try {
      const uri = await fileToJpegDataUri(file);
      setUploads((prev) => ({ ...prev, [rowId]: { ...prev[rowId], [slot]: uri } }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not read photo");
    }
  }

  return (
    <div>
      {flagged.length ? (
        <div className="mb-4 rounded-[var(--radius-xl)] border border-border bg-surface px-4 py-3">
          <p className="text-sm font-medium">Flagged tiles</p>
          <ul className="mt-2 space-y-1 text-[12px] text-fg-muted">
            {flagged.map((f) => (
              <li key={f.id}>
                {f.title} · {f.dealerName} · {f.tileQcAction || "fail"}
                {f.tileQcReason ? ` · ${f.tileQcReason}` : ""}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-sm font-medium">Studio tiles</h2>
          <p className="mt-0.5 max-w-xl text-[12px] text-fg-subtle">
            One dealer at a time, three cars per pass. “Dealer photo” means this car is not on the
            shopper grid yet — it still needs a studio tile. “Needs redo” already has a tile on the
            old recipe. Pick a rooftop, then Next 3.
            {imagined != null ? ` ${imagined} studio · ${missing ?? 0} still dealer photos.` : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={dealerId}
            onChange={(e) => setDealerId(e.target.value)}
            className="h-9 min-w-[12rem] rounded-full border border-border bg-surface px-3 text-sm outline-none focus:border-accent"
            aria-label="Dealer"
          >
            <option value="">All dealers</option>
            {dealers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
                {d.queue ? ` · ${d.queue}` : ""}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            disabled={batching || identifyingPage || !dealerId || queue === 0}
            onClick={() => void postDealerBatch()}
          >
            {batching ? <Loader2 className="animate-spin" /> : <Sparkles />}
            {dealerId ? `Next 3 · ${queue} left` : "Next 3"}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={batching || identifyingPage || loading || !filtered.length}
            onClick={() => void identifyPage()}
          >
            {identifyingPage ? <Loader2 className="animate-spin" /> : null}
            Identify page
          </Button>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search make, model"
            className="h-9 w-full min-w-[10rem] rounded-full border border-border bg-surface px-3 text-sm outline-none focus:border-accent sm:w-48"
          />
          <Button variant="secondary" size="sm" onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="animate-spin" /> : null}
            Refresh
          </Button>
        </div>
      </div>

      {rows == null && loading ? (
        <p className="py-12 text-center text-sm text-fg-subtle">Loading tiles…</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {filtered.map((r) => {
            const u = uploads[r.id] || {};
            const frontReady = Boolean(u.front || r.picks?.front?.url);
            const rearReady = Boolean(u.rear || r.picks?.rear?.url);
            const ready = frontReady && rearReady;
            const busy = busyId === r.id;
            const identifying = identifyId === r.id || identifyingPage;
            return (
              <article
                key={r.id}
                className="overflow-hidden rounded-[var(--radius-xl)] border border-border bg-surface"
              >
                <div className={r.preview34Url ? "grid grid-cols-2 gap-px bg-border" : "relative aspect-square bg-white"}>
                  <div className="relative aspect-square bg-white">
                  <TilePreview url={r.tileUrl} hasStudio={r.hasStudio} />
                  {!r.hasStudio && r.hasListingPhoto && (
                    <span className="absolute top-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-white">
                      Dealer photo
                    </span>
                  )}
                  {!r.hasStudio && !r.hasListingPhoto && (
                    <span className="absolute top-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-white">
                      No photo
                    </span>
                  )}
                  {r.inferred && (
                    <span className="absolute top-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-white">
                      Inferred
                    </span>
                  )}
                  {r.stale && r.hasStudio && (
                    <span className="absolute top-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-white">
                      Needs redo
                    </span>
                  )}
                  </div>
                  {r.preview34Url ? (
                    <div className="relative aspect-square bg-white">
                      <TilePreview url={r.preview34Url} hasStudio />
                      <span className="absolute top-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-white">
                        3/4 preview
                      </span>
                    </div>
                  ) : null}
                </div>
                <div className="space-y-2 p-3">
                  <p className="text-[9px] tracking-[0.18em] text-fg-subtle uppercase">
                    {r.dealerName}
                  </p>
                  <h3 className="text-[13px] leading-snug text-fg">{r.title}</h3>
                  <p className="text-[12px] tabular-nums text-fg-muted">
                    {formatCad(r.priceCents)} · {formatNumber(r.mileage)} km
                  </p>
                  <Button
                    size="sm"
                    className="w-full"
                    disabled={busy || batching}
                    onClick={() => void postRerender(r)}
                  >
                    {busy ? <Loader2 className="animate-spin" /> : <Sparkles />}
                    Re-render
                  </Button>
                  {r.tileQc || r.tileQcReason ? (
                    <p className="text-[11px] leading-snug text-fg-muted">
                      QC {r.tileQc || "unchecked"}
                      {r.tileQcReason ? ` · ${r.tileQcReason}` : ""}
                    </p>
                  ) : null}
                  {r.tileQcAttempt ? (
                    <p className="text-[11px] leading-snug text-fg-muted">Last render failed · {r.tileQcAttempt}</p>
                  ) : null}
                  {r.tileNeeds ? <p className="text-[11px] text-fg">{r.tileNeeds}</p> : null}
                  <Button
                    size="sm"
                    variant="secondary"
                    className="w-full"
                    disabled={busy || identifying || batching}
                    onClick={() => void postPreview34(r, "render")}
                  >
                    {busy ? <Loader2 className="animate-spin" /> : null}
                    Try 3/4 view
                  </Button>
                  {r.preview34Url ? (
                    <>
                      <p className="text-[11px] leading-snug text-fg-muted">
                        3/4 QC {r.preview34Qc || "unchecked"}
                        {r.preview34Reason ? ` · ${r.preview34Reason}` : ""}
                      </p>
                      <Button
                        size="sm"
                        className="w-full"
                        disabled={busy || identifying || batching || r.preview34Qc !== "pass"}
                        onClick={() => void postPreview34(r, "promote")}
                      >
                        Use this tile
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="w-full"
                        disabled={busy || identifying || batching}
                        onClick={() => void postPreview34(r, "clear")}
                      >
                        Clear preview
                      </Button>
                    </>
                  ) : null}
                  {r.canRevertTile ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="w-full"
                      disabled={busy || identifying || batching}
                      onClick={() => void postPreview34(r, "revert")}
                    >
                      Revert to previous tile
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="secondary"
                    className="w-full"
                    disabled={busy || identifying || batching}
                    onClick={() => void identifyRow(r)}
                  >
                    {identifying && identifyId === r.id ? <Loader2 className="animate-spin" /> : null}
                    {r.picks ? "Re-identify photos" : "Identify photos"}
                  </Button>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        ["front", "Front 3/4"],
                        ["rear", "Rear 3/4"],
                        ["interior", "Seats"],
                      ] as const
                    ).map(([slot, label]) => {
                      const pick = slot === "interior" ? r.picks?.seats : r.picks?.[slot];
                      const shown = u[slot] || pick?.url;
                      const review = Boolean(pick && pick.source === "auto" && pick.band !== "accept");
                      return (
                        <div key={slot} className="space-y-1">
                          <button
                            type="button"
                            className="relative flex aspect-square w-full cursor-pointer flex-col items-center justify-center overflow-hidden rounded-md border border-dashed border-border bg-canvas text-[9px] text-fg-subtle"
                            onClick={() => setPicking({ id: r.id, slot })}
                          >
                            {shown ? (
                              <img src={shown} alt="" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover" />
                            ) : (
                              <>
                                <Upload className="mb-0.5 size-3" />
                                {label}
                              </>
                            )}
                          </button>
                          <p className="text-[9px] leading-tight text-fg-subtle">
                            {label}
                            {pick
                              ? review
                                ? ` · needs review · ${reviewReason(pick as SlotPick) || "needs review"}`
                                : ` · ${pick.source}`
                              : ""}
                          </p>
                          {slot === "rear" && r.picks ? (
                            <p className="text-[9px] text-fg-subtle">
                              {r.picks.spoiler === "raised" || r.picks.spoiler === "yes"
                                ? "Wing seen"
                                : r.picks.spoiler === "lip"
                                  ? "Lip seen"
                                  : r.picks.spoiler === "none" || r.picks.spoiler === "no"
                                    ? "No wing"
                                    : "Wing unclear"}
                            </p>
                          ) : null}
                          {review ? (
                            <button
                              type="button"
                              className="text-[9px] text-fg underline"
                              onClick={() =>
                                void postPick(r.id, { action: "confirm", slot: slot === "interior" ? "seats" : slot }).catch(
                                  (err) => toast.error(err instanceof Error ? err.message : "Could not confirm"),
                                )
                              }
                            >
                              Confirm
                            </button>
                          ) : null}
                          <label className="block cursor-pointer text-[9px] text-fg-subtle underline">
                            Upload
                            <input
                              type="file"
                              accept="image/*"
                              className="sr-only"
                              onChange={(e) => void onPick(r.id, slot, e.target.files?.[0])}
                            />
                          </label>
                        </div>
                      );
                    })}
                  </div>
                  {picking?.id === r.id ? (
                    <div className="grid max-h-40 grid-cols-4 gap-1 overflow-auto">
                      {r.gallery.map((url) => (
                        <button
                          key={url}
                          type="button"
                          className="aspect-square overflow-hidden rounded border border-border"
                          onClick={() => {
                            const slot = picking.slot === "interior" ? "seats" : picking.slot;
                            void postPick(r.id, { action: "assign", slot, photoUrl: url })
                              .then(() => setPicking(null))
                              .catch((err) => toast.error(err instanceof Error ? err.message : "Could not assign photo"));
                          }}
                        >
                          <img src={url} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {u.front && u.rear ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="w-full"
                      disabled={busy || batching}
                      onClick={() =>
                        void postRerender(r, {
                          front: u.front,
                          rear: u.rear,
                          interior: u.interior,
                        })
                      }
                    >
                      {busy ? <Loader2 className="animate-spin" /> : <Upload />}
                      Render from uploads
                    </Button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {rows && filtered.length === 0 && (
        <p className="py-12 text-center text-sm text-fg-subtle">No matching cars</p>
      )}
    </div>
  );
}
