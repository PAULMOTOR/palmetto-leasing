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
import { loadPhotoCandidatesWithStats } from "./photo-candidates.ts";
import { classifyGalleryThumbs } from "./photo-classify.ts";

export async function ensureTilePicks(opts: {
  photos: string[];
  stored?: string;
  apiKey?: string;
  force?: boolean;
}): Promise<{ picks: TilePicks; classified: boolean; error?: string; inputTokens?: number }> {
  const loaded = await loadPhotoCandidatesWithStats(opts.photos);
  const candidates = loaded.candidates;
  const fingerprint = galleryFingerprint(candidates.map((c) => c.url));
  const stored = parseTilePicks(opts.stored);
  if (!opts.force && storedPicksReusable(stored, fingerprint)) {
    logIdentify({
      candidateCount: candidates.length,
      downloadFailures: loaded.downloadFailures,
      shrinkFailures: loaded.shrinkFailures,
      visionStatus: "cached",
      best: null,
    });
    return {
      picks: { ...stored!, pickRev: TILE_PICK_REV, needs: needsLabel(stored!.front, stored!.rear) },
      classified: false,
    };
  }
  if (!opts.apiKey) {
    logIdentify({
      candidateCount: candidates.length,
      downloadFailures: loaded.downloadFailures,
      shrinkFailures: loaded.shrinkFailures,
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
      candidateCount: 0,
      downloadFailures: loaded.downloadFailures,
      shrinkFailures: loaded.shrinkFailures,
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
      candidateCount: candidates.length,
      downloadFailures: loaded.downloadFailures,
      shrinkFailures: loaded.shrinkFailures,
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
  const galleryKeys = new Set(
    candidates.map((c) => imageIdentityKey(c.url)).concat(opts.photos.map((url) => imageIdentityKey(url))),
  );
  const merged = keepAdminSlots(picked, stored, galleryKeys);
  logIdentify({
    candidateCount: candidates.length,
    downloadFailures: loaded.downloadFailures,
    shrinkFailures: loaded.shrinkFailures,
    visionStatus: "ok",
    best: bestRoleScores(classified.scores),
  });
  return { picks: merged, classified: true, inputTokens: classified.inputTokens };
}

function logIdentify(info: {
  candidateCount: number;
  downloadFailures: number;
  shrinkFailures: number;
  visionStatus: string;
  best: { front: number; rear: number; seats: number } | null;
}) {
  console.info("[tile-identify]", {
    candidateCount: info.candidateCount,
    downloadFailures: info.downloadFailures,
    shrinkFailures: info.shrinkFailures,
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
