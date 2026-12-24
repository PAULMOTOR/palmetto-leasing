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
import {
  candidateUrls,
  galleryImageUrl,
  loadPhotoCandidatesWithStats,
  xaiImageFetchFailed,
  type DownloadFailure,
} from "./photo-candidates.ts";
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
  let urls = candidateUrls(photos);
  const storedEarly = parseTilePicks(opts.stored);
  const rearReady = Boolean(storedEarly?.rear && storedEarly.pickRev === TILE_PICK_REV);
  // The render batch uses the gallery already stored on the car. Dealer-page fetches
  // happen ahead of time in the crawler and sweep, with an 8s cap.
  if (!urls.length && opts.vehicle?.listingUrl) {
    const { fetchListingGallery } = await import("../leasing/fetch-listing-gallery");
    const live = await Promise.race([
      fetchListingGallery(opts.vehicle.listingUrl, { limit: 40 }),
      new Promise<{ photos: string[] }>((resolve) => setTimeout(() => resolve({ photos: [] }), 8_000)),
    ]);
    if (live.photos.length) {
      photos = live.photos;
      urls = candidateUrls(photos);
    }
  }
  const fingerprint = galleryFingerprint(photos);
  const stored = parseTilePicks(opts.stored);
  if (!opts.force && storedPicksReusable(stored, fingerprint) && rearReady) {
    const scores = stored!.scores || [];
    logIdentify({
      vehicle: opts.vehicle,
      candidateCount: urls.length,
      downloadFailures: 0,
      shrinkFailures: 0,
      failures: [],
      visionStatus: "cached",
      imagePath: "cached",
      best: scores.length ? bestRoleScores(scores) : null,
    });
    return {
      picks: {
        ...stored!,
        pickRev: TILE_PICK_REV,
        scores,
        topSurface: stored!.topSurface,
        needs: needsLabel(stored!.front, stored!.rear),
      },
      classified: false,
    };
  }
  if (!opts.apiKey) {
    logIdentify({
      vehicle: opts.vehicle,
      candidateCount: urls.length,
      downloadFailures: 0,
      shrinkFailures: 0,
      failures: [],
      visionStatus: "no-key",
      imagePath: "remote-url",
      best: null,
    });
    return {
      picks: stored || { fingerprint, pickRev: TILE_PICK_REV, spoiler: "unclear", needs: "Needs Front 3/4" },
      classified: false,
      error: "XAI_API_KEY not set",
    };
  }
  if (!urls.length) {
    logIdentify({
      vehicle: opts.vehicle,
      candidateCount: 0,
      downloadFailures: 0,
      shrinkFailures: 0,
      failures: [],
      visionStatus: "no-candidates",
      imagePath: "remote-url",
      best: null,
    });
    return {
      picks: keepAdminSlots(
        { fingerprint, pickRev: TILE_PICK_REV, spoiler: "unclear", needs: "Needs Front 3/4" },
        stored,
        new Set(),
      ),
      classified: false,
      error: "No listing photos to identify",
    };
  }
  let imagePath = "remote-url";
  let downloadFailures = 0;
  let shrinkFailures = 0;
  let failures: DownloadFailure[] = [];
  let pickRows = urls.map((url, index) => ({ url, bytes: 0, index }));
  let classified = await classifyGalleryThumbs({
    thumbs: urls.map((url) => galleryImageUrl(url, "identify")),
    apiKey: opts.apiKey,
  });
  if (!classified.ok && xaiImageFetchFailed(classified.error)) {
    imagePath = "download-fallback";
    const loaded = await loadPhotoCandidatesWithStats(photos, { referer: opts.vehicle?.listingUrl });
    downloadFailures = loaded.downloadFailures;
    shrinkFailures = loaded.shrinkFailures;
    failures = loaded.failures;
    if (loaded.candidates.length) {
      pickRows = loaded.candidates.map((c) => ({ url: c.url, bytes: c.bytes, index: c.index }));
      classified = await classifyGalleryThumbs({
        thumbs: loaded.candidates.map((c) => c.thumb),
        apiKey: opts.apiKey,
      });
    }
  }
  if (!classified.ok) {
    logIdentify({
      vehicle: opts.vehicle,
      candidateCount: pickRows.length,
      downloadFailures,
      shrinkFailures,
      failures,
      visionStatus: classified.error,
      imagePath,
      best: null,
    });
    return {
      picks: stored || { fingerprint, pickRev: TILE_PICK_REV, spoiler: "unclear", needs: "Needs Front 3/4" },
      classified: false,
      error: classified.error,
    };
  }
  const picked = pickSlots(pickRows, classified.scores);
  picked.fingerprint = fingerprint;
  const galleryKeys = new Set(
    pickRows.map((c) => imageIdentityKey(c.url)).concat(opts.photos.map((url) => imageIdentityKey(url))),
  );
  const merged = {
    ...keepAdminSlots(picked, stored, galleryKeys),
    scores: classified.scores,
    topSurface: classified.topSurface,
  };
  logIdentify({
    vehicle: opts.vehicle,
    candidateCount: pickRows.length,
    downloadFailures,
    shrinkFailures,
    failures,
    visionStatus: "ok",
    imagePath,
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
  imagePath: string;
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
    imagePath: info.imagePath,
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
    side: next.side || stored.side,
    rearSource: next.rearSource || stored.rearSource,
    needs: needsLabel(front, rear),
    topSurface: next.topSurface || stored.topSurface,
  };
}

function keepSlot(auto: SlotPick | undefined, prev: SlotPick | undefined, galleryKeys: Set<string>): SlotPick | undefined {
  if (!prev || (prev.source !== "admin" && prev.source !== "confirmed")) return auto;
  if (galleryKeys.size && !galleryKeys.has(prev.key) && !galleryKeys.has(imageIdentityKey(prev.url))) return auto;
  return prev;
}
