/**
 * Reuse stored photo picks until the gallery changes or an admin overrides a slot.
 * A forced Identify ignores cached, failed, and pre-rev fingerprints.
 */
import {
  TILE_PICK_REV,
  bestRoleScores,
  galleryFingerprint,
  needsLabel,
  parseTilePicks,
  pickSlots,
  storedPicksReusable,
  type SlotPick,
  type TilePicks,
} from "./photo-pick.ts";
import { imageIdentityKey } from "../leasing/gallery.ts";
import { loadPhotoCandidatesWithStats, type DownloadFailure } from "./photo-candidates.ts";
import { classifyGalleryThumbs } from "./photo-classify.ts";

export type IdentifyVehicle = {
  id?: string;
  slug?: string;
  dealer?: string;
  listingUrl?: string;
};

export async function ensureTilePicks(opts: {
  photos: string[];
  stored?: string;
  apiKey?: string;
  force?: boolean;
  vehicle?: IdentifyVehicle;
}): Promise<{ picks: TilePicks; classified: boolean; error?: string; inputTokens?: number }> {
  let photos = opts.photos;
  let loaded = await loadPhotoCandidatesWithStats(photos, { referer: opts.vehicle?.listingUrl });
  if (!loaded.candidates.length && opts.vehicle?.listingUrl) {
    const { fetchListingGallery } = await import("../leasing/fetch-listing-gallery");
    const live = await fetchListingGallery(opts.vehicle.listingUrl, { limit: 24 });
    if (live.photos.length) {
      photos = live.photos;
      loaded = await loadPhotoCandidatesWithStats(photos, { referer: opts.vehicle.listingUrl });
    }
  }
  const candidates = loaded.candidates;
  const fingerprint = galleryFingerprint(photos);
  const stored = parseTilePicks(opts.stored);
  if (!opts.force && storedPicksReusable(stored, fingerprint)) {
    const scores = stored!.scores || [];
    logIdentify({
      vehicle: opts.vehicle,
      candidateCount: candidates.length,
      downloadFailures: loaded.downloadFailures,
      shrinkFailures: loaded.shrinkFailures,
      failures: loaded.failures,
      visionStatus: "cached",
      best: scores.length ? bestRoleScores(scores) : null,
    });
    return {
      picks: {
        ...stored!,
        pickRev: TILE_PICK_REV,
        scores,
        needs: needsLabel(stored!.front, stored!.rear),
      },
      classified: false,
    };
  }
  if (!opts.apiKey) {
    logIdentify({
      vehicle: opts.vehicle,
      candidateCount: candidates.length,
      downloadFailures: loaded.downloadFailures,
      shrinkFailures: loaded.shrinkFailures,
      failures: loaded.failures,
      visionStatus: "no-key",
      best: null,
    });
    return {
      picks: stored || { fingerprint, pickRev: TILE_PICK_REV, spoiler: "unclear", needs: "Needs Front 3/4 and Rear 3/4" },
      classified: false,
      error: "XAI_API_KEY not set",
    };
  }
  if (!candidates.length) {
    logIdentify({
      vehicle: opts.vehicle,
      candidateCount: 0,
      downloadFailures: loaded.downloadFailures,
      shrinkFailures: loaded.shrinkFailures,
      failures: loaded.failures,
      visionStatus: "no-candidates",
      best: null,
    });
    return {
      picks: keepAdminSlots(
        { fingerprint, pickRev: TILE_PICK_REV, spoiler: "unclear", needs: "Needs Front 3/4 and Rear 3/4" },
        stored,
        new Set(),
      ),
      classified: false,
      error: "No listing photos to identify",
    };
  }
  const classified = await classifyGalleryThumbs({
    thumbs: candidates.map((c) => c.thumb),
    apiKey: opts.apiKey,
  });
  if (!classified.ok) {
    logIdentify({
      vehicle: opts.vehicle,
      candidateCount: candidates.length,
      downloadFailures: loaded.downloadFailures,
      shrinkFailures: loaded.shrinkFailures,
      failures: loaded.failures,
      visionStatus: classified.error,
      best: null,
    });
    return {
      picks: stored || { fingerprint, pickRev: TILE_PICK_REV, spoiler: "unclear", needs: "Needs Front 3/4 and Rear 3/4" },
      classified: false,
      error: classified.error,
    };
  }
  const picked = pickSlots(
    candidates.map((c) => ({ url: c.url, bytes: c.bytes, index: c.index })),
    classified.scores,
  );
  picked.fingerprint = fingerprint;
  const galleryKeys = new Set(
    candidates.map((c) => imageIdentityKey(c.url)).concat(opts.photos.map((url) => imageIdentityKey(url))),
  );
  const merged = { ...keepAdminSlots(picked, stored, galleryKeys), scores: classified.scores };
  logIdentify({
    vehicle: opts.vehicle,
    candidateCount: candidates.length,
    downloadFailures: loaded.downloadFailures,
    shrinkFailures: loaded.shrinkFailures,
    failures: loaded.failures,
    visionStatus: "ok",
    best: bestRoleScores(classified.scores),
  });
  return { picks: merged, classified: true, inputTokens: classified.inputTokens };
}

function logIdentify(info: {
  vehicle?: IdentifyVehicle;
  candidateCount: number;
  downloadFailures: number;
  shrinkFailures: number;
  failures: DownloadFailure[];
  visionStatus: string;
  best: { front: number; rear: number; seats: number } | null;
}) {
  console.info("[tile-identify]", {
    vehicleId: info.vehicle?.id || "",
    slug: info.vehicle?.slug || "",
    dealer: info.vehicle?.dealer || "",
    candidateCount: info.candidateCount,
    downloadFailures: info.downloadFailures,
    shrinkFailures: info.shrinkFailures,
    downloadReasons: info.failures.slice(0, 12).map((f) => ({
      url: f.url.slice(0, 180),
      status: f.status,
      reason: f.reason,
    })),
    visionStatus: info.visionStatus,
    bestFront: info.best?.front ?? null,
    bestRear: info.best?.rear ?? null,
    bestSeats: info.best?.seats ?? null,
  });
}

/** Admin and confirmed slots stay. Auto slots refresh. Fingerprint age does not drop a manual pick. */
export function keepAdminSlots(next: TilePicks, stored: TilePicks | null, galleryKeys: Set<string>): TilePicks {
  if (!stored) return { ...next, pickRev: TILE_PICK_REV };
  const front = keepSlot(next.front, stored.front, galleryKeys);
  const rear = keepSlot(next.rear, stored.rear, galleryKeys);
  const seats = keepSlot(next.seats, stored.seats, galleryKeys);
  return {
    fingerprint: next.fingerprint,
    pickRev: TILE_PICK_REV,
    spoiler: rear?.spoiler || next.spoiler,
    front,
    rear,
    seats,
    needs: needsLabel(front, rear),
  };
}

function keepSlot(auto: SlotPick | undefined, prev: SlotPick | undefined, galleryKeys: Set<string>): SlotPick | undefined {
  if (!prev || (prev.source !== "admin" && prev.source !== "confirmed")) return auto;
  if (galleryKeys.size && !galleryKeys.has(prev.key) && !galleryKeys.has(imageIdentityKey(prev.url))) return auto;
  return prev;
}
