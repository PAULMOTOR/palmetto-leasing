/**
 * Reuse stored photo picks until the gallery changes or an admin overrides a slot.
 */
import {
  bestRoleScores,
  galleryFingerprint,
  needsLabel,
  parseTilePicks,
  pickSlots,
  type SlotPick,
  type TilePicks,
} from "./photo-pick.ts";
import { loadPhotoCandidatesWithStats } from "./photo-candidates.ts";
import { classifyGalleryThumbs } from "./photo-classify.ts";

export async function ensureTilePicks(opts: {
  photos: string[];
  stored?: string;
  apiKey?: string;
}): Promise<{ picks: TilePicks; classified: boolean; error?: string; inputTokens?: number }> {
  const loaded = await loadPhotoCandidatesWithStats(opts.photos);
  const candidates = loaded.candidates;
  const fingerprint = galleryFingerprint(candidates.map((c) => c.url));
  const stored = parseTilePicks(opts.stored);
  if (stored && stored.fingerprint === fingerprint && (stored.front || stored.rear || stored.seats)) {
    logIdentify({
      candidateCount: candidates.length,
      downloadFailures: loaded.downloadFailures,
      shrinkFailures: loaded.shrinkFailures,
      visionStatus: "cached",
      best: null,
    });
    return { picks: { ...stored, needs: needsLabel(stored.front, stored.rear) }, classified: false };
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
      picks: stored || { fingerprint, spoiler: "unclear", needs: "Needs Front 3/4 and Rear 3/4" },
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
      picks: { fingerprint, spoiler: "unclear", needs: "Needs Front 3/4 and Rear 3/4" },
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
      picks: { fingerprint, spoiler: "unclear", needs: "Needs Front 3/4 and Rear 3/4" },
      classified: false,
      error: classified.error,
    };
  }
  const picked = pickSlots(
    candidates.map((c) => ({ url: c.url, bytes: c.bytes, index: c.index })),
    classified.scores,
  );
  const merged = keepAdminSlots(picked, stored, fingerprint);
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

function keepAdminSlots(next: TilePicks, stored: TilePicks | null, fingerprint: string): TilePicks {
  if (!stored || stored.fingerprint !== fingerprint) return next;
  const front = keepSlot(next.front, stored.front);
  const rear = keepSlot(next.rear, stored.rear);
  const seats = keepSlot(next.seats, stored.seats);
  return {
    fingerprint,
    spoiler: rear?.spoiler || next.spoiler,
    front,
    rear,
    seats,
    needs: needsLabel(front, rear),
  };
}

function keepSlot(auto: SlotPick | undefined, prev: SlotPick | undefined): SlotPick | undefined {
  if (prev && (prev.source === "admin" || prev.source === "confirmed")) return prev;
  return auto;
}
